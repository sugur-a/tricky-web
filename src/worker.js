import { EmailMessage } from 'cloudflare:email';
import { RIOT_LIST, latestPatch, parsePatch } from './riot.js';

// Server side of tricky.gg. Static pages come from ASSETS; this handles
// the admin login, saving lineups and patch notes, lineup reports and uploaded media.

const SESSION_DAYS = 30;
const CHANGE_TYPES = ['agent', 'weapon', 'map', 'other'];
const MAP_STATUS = ['fixes', 'rework', 'in', 'out'];
const MAX_UPLOAD = 24 * 1024 * 1024;
const MEDIA_TYPES = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg'
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
  });
}

function fail(message, status = 400) {
  return json({ error: message }, status);
}

const enc = new TextEncoder();

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function cookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  const hit = raw.split(/;\s*/).find((c) => c.startsWith(name + '='));
  return hit ? hit.slice(name.length + 1) : '';
}

async function isAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const value = cookie(request, 'tricky_admin');
  const [exp, sig] = value.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return sameText(sig, await hmac(env.ADMIN_PASSWORD, 'admin:' + exp));
}

async function readStored(env, key, fallbackPath, request) {
  const stored = await env.STORE.get(key, 'json');
  if (stored) return stored;
  const res = await env.ASSETS.fetch(new Request(new URL(fallbackPath, request.url)));
  return res.ok ? res.json() : null;
}

function cleanLineup(input) {
  const text = (v, max = 200) => String(v || '').trim().slice(0, max);
  const point = (p) => (Array.isArray(p) && p.length === 2 ? p.map((n) => Math.min(1, Math.max(0, Number(n) || 0))) : null);
  const l = {
    id: text(input.id, 80).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''),
    agent: text(input.agent, 40),
    ability: text(input.ability, 60),
    type: ['Lineup', 'Setup', 'One-way', 'Spot'].includes(input.type) ? input.type : 'Lineup',
    map: text(input.map, 40),
    side: input.side === 'Defense' ? 'Defense' : 'Attack',
    title: text(input.title, 90),
    stand: point(input.stand),
    land: point(input.land),
    steps: [0, 1, 2].map((i) => text((input.steps || [])[i], 160)),
    throw: text(input.throw, 40),
    charge: text(input.charge, 40),
    clip: text(input.clip, 300),
    images: {
      stand: text((input.images || {}).stand, 300),
      aim: text((input.images || {}).aim, 300),
      land: text((input.images || {}).land, 300)
    },
    tags: Array.isArray(input.tags) ? input.tags.map((t) => text(t, 30)).filter(Boolean).slice(0, 10) : [],
    by: text(input.by, 40),
    added: text(input.added, 10)
  };
  if (!l.agent || !l.map || !l.title) return { error: 'Agent, map and a name are needed.' };
  if (!l.stand || !l.land) return { error: 'Click the map for where you stand and where it lands.' };
  if (!l.id) l.id = `${l.agent}-${l.map}-${l.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(l.added)) l.added = new Date().toISOString().slice(0, 10);
  return { lineup: l };
}

function cleanPatch(input) {
  const text = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
  const p = {
    patch: text(input.patch, 12),
    date: /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : new Date().toISOString().slice(0, 10),
    riot: /^https:\/\//.test(input.riot || '') ? text(input.riot, 300) : '',
    pool: Array.isArray(input.pool) ? input.pool.map((m) => text(m, 40)).filter(Boolean).slice(0, 20) : [],
    changes: (Array.isArray(input.changes) ? input.changes : []).slice(0, 150).map((c) => ({
      type: CHANGE_TYPES.includes(c.type) ? c.type : 'other',
      name: text(c.name, 120),
      ability: text(c.ability, 60),
      change: text(c.change, 200),
      before: text(c.before, 30),
      after: text(c.after, 30),
      dir: [1, -1].includes(Number(c.dir)) ? Number(c.dir) : 0,
      status: MAP_STATUS.includes(c.status) ? c.status : '',
      breaks: !!c.breaks
    })).filter((c) => c.name || c.change)
  };
  if (!p.patch) return { error: 'Add the patch number.' };
  return { patch: p };
}

// Looks at Riot's patch notes list. If there's a patch we haven't published or drafted, make a draft.
async function checkRiot(env, force = false) {
  const headers = { 'user-agent': 'Mozilla/5.0 (compatible; tricky.gg patch notes)', accept: 'text/html' };
  const list = await fetch(RIOT_LIST, { headers });
  if (!list.ok) return { status: 'riot-down', message: `Riot's site answered ${list.status}.` };
  const latest = latestPatch(await list.text());
  if (!latest) return { status: 'not-found', message: "Couldn't find any patch notes on Riot's site." };

  const current = (await env.STORE.get('patch', 'json')) || (await (await env.ASSETS.fetch('https://tricky.gg/data/patch.json')).json().catch(() => null));
  const draft = await env.STORE.get('patchDraft', 'json');
  const skipped = await env.STORE.get('patchSkip');
  if (!force) {
    if (current && current.patch === latest.version) return { status: 'up-to-date', message: `Patch ${latest.version} is already published.` };
    if (draft && draft.patch === latest.version) return { status: 'drafted', message: `There's already a draft for ${latest.version}.`, draft };
    if (skipped === latest.version) return { status: 'skipped', message: `You dismissed the ${latest.version} draft.` };
  }

  const page = await fetch(latest.url, { headers });
  if (!page.ok) return { status: 'riot-down', message: `Riot's ${latest.version} page answered ${page.status}.` };
  const game = await (await env.ASSETS.fetch('https://tricky.gg/data/game.json')).json();
  const parsed = parsePatch(await page.text(), game, (current && current.pool) || []);
  const next = { ...parsed, patch: parsed.patch || latest.version, riot: latest.url, found: new Date().toISOString() };
  await env.STORE.put('patchDraft', JSON.stringify(next));
  const isNew = !draft || draft.patch !== next.patch;
  if (isNew) await emailDraft(env, next).catch(() => {});
  return { status: 'new-draft', message: `Made a draft for ${next.patch} with ${next.changes.length} changes.`, draft: next };
}

// Only works once Email Routing is on for tricky.gg and the MAIL binding is added in wrangler.jsonc.
async function emailDraft(env, draft) {
  if (!env.MAIL || !env.MAIL_TO) return;
  const from = env.MAIL_FROM || 'patches@tricky.gg';
  const counts = ['agent', 'weapon', 'map', 'other'].map((t) => [t, draft.changes.filter((c) => c.type === t).length]).filter(([, n]) => n);
  const body = [
    `Riot put out patch ${draft.patch} and there's a draft waiting for you.`,
    '',
    counts.map(([t, n]) => `${n} ${t} change${n === 1 ? '' : 's'}`).join(', ') || 'No changes picked up, have a look.',
    '',
    'Check it, fix anything that looks off, then publish:',
    'https://tricky.gg/admin/',
    '',
    `Riot's notes: ${draft.riot}`
  ].join('\r\n');
  const raw = [
    `From: Tricky <${from}>`,
    `To: ${env.MAIL_TO}`,
    `Subject: Patch ${draft.patch} draft is ready`,
    `Message-ID: <${crypto.randomUUID()}@tricky.gg>`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    body
  ].join('\r\n');
  await env.MAIL.send(new EmailMessage(from, env.MAIL_TO, raw));
}

async function getLineups(env, request) {
  return (await readStored(env, 'lineups', '/data/lineups.json', request)) || [];
}

async function api(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/lineups' && method === 'GET') {
    const list = await getLineups(env, request);
    if (await isAdmin(request, env)) return json(list);
    return json(list.filter((l) => !l.hidden), 200, { 'cache-control': 'public, max-age=30' });
  }
  if (path === '/api/patch' && method === 'GET') {
    return json(await readStored(env, 'patch', '/data/patch.json', request), 200, { 'cache-control': 'public, max-age=30' });
  }
  if (path === '/api/meta' && method === 'GET') {
    // Old app versions still ask for this.
    return json(await readStored(env, 'meta', '/data/meta.json', request), 200, { 'cache-control': 'public, max-age=30' });
  }

  // "Didn't work for me" from players. One per person per lineup.
  const report = path.match(/^\/api\/report\/([a-z0-9-]+)$/);
  if (report && method === 'POST') {
    const id = report[1];
    const list = await getLineups(env, request);
    if (!list.some((l) => l.id === id)) return fail('Not found.', 404);
    const ip = request.headers.get('cf-connecting-ip') || 'x';
    const seen = 'rep:' + id + ':' + (await hmac('report', ip)).slice(0, 16);
    if (await env.STORE.get(seen)) return json({ ok: true });
    await env.STORE.put(seen, '1', { expirationTtl: 60 * 86400 });
    const reports = (await env.STORE.get('reports', 'json')) || {};
    reports[id] = (reports[id] || 0) + 1;
    await env.STORE.put('reports', JSON.stringify(reports));
    return json({ ok: true });
  }

  if (path === '/api/login' && method === 'POST') {
    if (!env.ADMIN_PASSWORD) return fail('No admin password has been set yet.', 503);
    const ip = request.headers.get('cf-connecting-ip') || 'x';
    const tries = Number(await env.STORE.get('tries:' + ip)) || 0;
    if (tries >= 10) return fail('Too many tries. Wait 15 minutes.', 429);
    const body = await request.json().catch(() => ({}));
    const given = String(body.password || '');
    const ok = sameText(await hmac('pw', given), await hmac('pw', env.ADMIN_PASSWORD));
    if (!ok) {
      await env.STORE.put('tries:' + ip, String(tries + 1), { expirationTtl: 900 });
      return fail('Wrong password.', 401);
    }
    const exp = Date.now() + SESSION_DAYS * 86400000;
    const value = `${exp}.${await hmac(env.ADMIN_PASSWORD, 'admin:' + exp)}`;
    return json({ ok: true }, 200, { 'set-cookie': `tricky_admin=${value}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Strict` });
  }
  if (path === '/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'set-cookie': 'tricky_admin=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict' });
  }
  if (path === '/api/me') {
    return json({ admin: await isAdmin(request, env), ready: !!env.ADMIN_PASSWORD });
  }

  if (!(await isAdmin(request, env))) return fail('Log in first.', 401);

  if (path === '/api/lineups' && method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!body) return fail('That save was empty.');
    const { lineup, error } = cleanLineup(body);
    if (error) return fail(error);
    const list = (await readStored(env, 'lineups', '/data/lineups.json', request)) || [];
    const at = list.findIndex((x) => x.id === (body.originalId || lineup.id));
    if (at === -1 && list.some((x) => x.id === lineup.id)) return fail('Another lineup already uses that link name.');
    if (at === -1) list.push(lineup);
    else {
      // Keep the patch check state when a lineup is edited.
      if (list[at].checked) lineup.checked = list[at].checked;
      if (list[at].hidden) lineup.hidden = list[at].hidden;
      if (body.hidden === false) delete lineup.hidden;
      if (body.hidden === true) lineup.hidden = true;
      list[at] = lineup;
    }
    await env.STORE.put('lineups', JSON.stringify(list));
    return json({ ok: true, lineup });
  }

  const del = path.match(/^\/api\/lineups\/([a-z0-9-]+)$/);
  if (del && method === 'DELETE') {
    const list = (await readStored(env, 'lineups', '/data/lineups.json', request)) || [];
    await env.STORE.put('lineups', JSON.stringify(list.filter((x) => x.id !== del[1])));
    return json({ ok: true });
  }

  if (path === '/api/patch' && method === 'PUT') {
    const body = await request.json().catch(() => null);
    if (!body) return fail('That save was empty.');
    const { patch, error } = cleanPatch(body);
    if (error) return fail(error);
    await env.STORE.put('patch', JSON.stringify(patch));
    const draft = await env.STORE.get('patchDraft', 'json');
    if (draft && draft.patch === patch.patch) await env.STORE.delete('patchDraft');
    return json({ ok: true, patch });
  }

  if (path === '/api/patch/draft' && method === 'GET') {
    return json(await env.STORE.get('patchDraft', 'json'));
  }
  if (path === '/api/patch/draft' && method === 'DELETE') {
    const draft = await env.STORE.get('patchDraft', 'json');
    if (draft) await env.STORE.put('patchSkip', draft.patch);
    await env.STORE.delete('patchDraft');
    return json({ ok: true });
  }
  if (path === '/api/patch/check' && method === 'POST') {
    return json(await checkRiot(env, true));
  }

  if (path === '/api/reports' && method === 'GET') {
    return json((await env.STORE.get('reports', 'json')) || {});
  }

  // After testing a lineup in-game: still works, or broken (hidden from everyone).
  const check = path.match(/^\/api\/lineups\/([a-z0-9-]+)\/check$/);
  if (check && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const list = await getLineups(env, request);
    const l = list.find((x) => x.id === check[1]);
    if (!l) return fail('Not found.', 404);
    const patch = await readStored(env, 'patch', '/data/patch.json', request);
    if (body.works) {
      l.checked = (patch && patch.patch) || '';
      delete l.hidden;
    } else {
      l.hidden = true;
    }
    await env.STORE.put('lineups', JSON.stringify(list));
    const reports = (await env.STORE.get('reports', 'json')) || {};
    if (reports[l.id]) {
      delete reports[l.id];
      await env.STORE.put('reports', JSON.stringify(reports));
    }
    return json({ ok: true, lineup: l });
  }

  if (path === '/api/meta' && method === 'PUT') {
    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.tiers)) return fail('That tier list looks broken.');
    await env.STORE.put('meta', JSON.stringify(body));
    return json({ ok: true });
  }

  if (path === '/api/media' && method === 'POST') {
    const type = (request.headers.get('content-type') || '').split(';')[0];
    const ext = MEDIA_TYPES[type];
    if (!ext) return fail('Use an MP4 or WebM clip, or a PNG, JPG or WebP picture.');
    const size = Number(request.headers.get('content-length')) || 0;
    if (size > MAX_UPLOAD) return fail('That file is over 24 MB. Trim the clip or lower the quality.');
    const data = await request.arrayBuffer();
    if (data.byteLength > MAX_UPLOAD) return fail('That file is over 24 MB. Trim the clip or lower the quality.');
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    await env.STORE.put('media:' + id, data, { metadata: { type } });
    return json({ ok: true, url: `/media/${id}.${ext}` });
  }

  return fail('Not found.', 404);
}

async function media(request, env, url, ctx) {
  const m = url.pathname.match(/^\/media\/([a-f0-9]{16})\.\w+$/);
  if (!m) return new Response('Not found', { status: 404 });
  const cache = caches.default;
  const key = new Request(url.origin + url.pathname);
  let full = await cache.match(key);
  if (!full) {
    const { value, metadata } = await env.STORE.getWithMetadata('media:' + m[1], 'arrayBuffer');
    if (!value) return new Response('Not found', { status: 404 });
    full = new Response(value, {
      headers: { 'content-type': (metadata && metadata.type) || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable', 'accept-ranges': 'bytes' }
    });
    ctx.waitUntil(cache.put(key, full.clone()));
  }
  const range = (request.headers.get('range') || '').match(/^bytes=(\d*)-(\d*)$/);
  if (!range) return full;
  const buf = await full.arrayBuffer();
  const total = buf.byteLength;
  let start = range[1] === '' ? total - Number(range[2]) : Number(range[1]);
  let end = range[1] === '' || range[2] === '' ? total - 1 : Number(range[2]);
  start = Math.max(0, start);
  end = Math.min(total - 1, end);
  if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${total}` } });
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'content-type': full.headers.get('content-type'),
      'content-range': `bytes ${start}-${end}/${total}`,
      'accept-ranges': 'bytes',
      'cache-control': 'public, max-age=31536000, immutable'
    }
  });
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(checkRiot(env).catch(() => {}));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(request, env, url);
      } catch (e) {
        return fail('Something went wrong on our side.', 500);
      }
    }
    if (url.pathname.startsWith('/media/')) return media(request, env, url, ctx);
    if (url.pathname === '/meta' || url.pathname === '/meta/') return Response.redirect(url.origin + '/patch/', 301);
    return env.ASSETS.fetch(request);
  }
};
