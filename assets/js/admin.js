const root = document.getElementById('admin');
const TYPES = ['Lineup', 'Setup', 'One-way', 'Spot'];
const THROWS = ['Throw', 'Jump throw', 'Run throw', 'Walk throw', 'Crouch throw', 'Run jump throw', 'Place'];
const CHANGE_TYPES = [['agent', 'Agent'], ['weapon', 'Weapon'], ['map', 'Map'], ['other', 'Other']];
const MAP_STATUS = [['fixes', 'Small fixes'], ['rework', 'Reworked'], ['in', 'Back in comp'], ['out', 'Out of comp']];
const WEAPONS = ['Classic', 'Shorty', 'Frenzy', 'Ghost', 'Sheriff', 'Stinger', 'Spectre', 'Bucky', 'Judge', 'Bulldog', 'Guardian', 'Phantom', 'Vandal', 'Marshal', 'Outlaw', 'Operator', 'Ares', 'Odin', 'Warden'];
const REPORTS_TO_CHECK = 3;
let game, lineups = [], patch, reports = {}, patchDraft = null, draftLoaded = false, view = 'lineups', mapFilter = '', draft = null, placing = 'stand', busy = false;

async function call(path, options = {}) {
  const res = await fetch(path, { credentials: 'same-origin', ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function upload(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media');
    xhr.setRequestHeader('content-type', file.type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch (e) { /* not json */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data.url);
      else reject(new Error(data.error || 'Upload failed.'));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection.'));
    xhr.send(file);
  });
}

function options(list, current, blank) {
  return (blank !== undefined ? `<option value="">${blank}</option>` : '') +
    list.map((v) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(v)}</option>`).join('');
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

/* ---------- login ---------- */

function showLogin(ready) {
  root.innerHTML = ready
    ? `<form class="login" id="login">
        <span class="label">Admin</span>
        <h1>Log in</h1>
        <label class="field">Password<input type="password" id="pw" autocomplete="current-password" required></label>
        <p class="err" id="err"></p>
        <button class="btn green" type="submit">Log in</button>
      </form>`
    : `<div class="login"><span class="label">Admin</span><h1>Almost there</h1><p class="muted">Add an <strong>ADMIN_PASSWORD</strong> secret to the tricky-web Worker in Cloudflare (Settings › Variables and Secrets), then reload this page.</p></div>`;
  const form = document.getElementById('login');
  if (!form) return;
  document.getElementById('pw').focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await call('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: document.getElementById('pw').value }) });
      start();
    } catch (err) {
      document.getElementById('err').textContent = err.message;
    }
  });
}

/* ---------- shell ---------- */

function frame(inner) {
  root.innerHTML = `
    <div class="admin-top">
      <h1>Admin</h1>
      <div class="right">
        <div class="seg" role="group"><button type="button" data-view="lineups" aria-pressed="${view === 'lineups'}">Lineups</button><button type="button" data-view="patch" aria-pressed="${view === 'patch'}">Patch notes</button><button type="button" data-view="check" aria-pressed="${view === 'check'}">To check${toCheck().length ? ` <span class="count">${toCheck().length}</span>` : ''}</button></div>
        <button type="button" class="pill" id="logout">Log out</button>
      </div>
    </div>
    ${inner}`;
}

/* ---------- lineup list ---------- */

function showList() {
  draft = null;
  const list = lineups.filter((l) => !mapFilter || l.map === mapFilter).sort((a, b) => (b.added || '').localeCompare(a.added || ''));
  frame(`
    <div class="admin-bar">
      <button type="button" class="btn green" id="new">New lineup</button>
      <select id="map-filter">${options(game.maps.map((m) => m.name), mapFilter, 'All maps')}</select>
      <span class="label">${list.length} lineup${list.length === 1 ? '' : 's'}</span>
    </div>
    <div class="admin-list">
      ${list.length ? list.map((l) => {
        const a = findAgent(game, l.agent);
        return `<div class="admin-row">
          <img class="agent-face" src="${a ? a.icon : ''}" alt="">
          <span class="lu-text"><span class="lu-title">${esc(l.title)}</span><span class="lu-meta">${esc(l.agent)} · ${esc(l.ability)} · ${esc(l.type)} · ${esc(l.side)} · ${esc(l.map)} · ${esc(l.added || '')}${l.clip ? '' : ' · no clip'}${l.hidden ? '<span class="flag-tag out">Hidden</span>' : flagTag(patchFlag(patch, l), patch)}</span></span>
          <span class="acts"><a class="pill" href="/lineup/?id=${encodeURIComponent(l.id)}" target="_blank">View</a><button type="button" class="pill" data-edit="${esc(l.id)}">Edit</button></span>
        </div>`;
      }).join('') : '<div class="empty"><strong>No lineups yet</strong>Click "New lineup" to add your first one.</div>'}
    </div>`);
}

/* ---------- lineup editor ---------- */

function blankLineup() {
  return { id: '', agent: '', ability: '', type: 'Lineup', map: mapFilter || 'Haven', side: 'Attack', title: '', stand: null, land: null, steps: ['', '', ''], throw: 'Throw', charge: '', clip: '', images: { stand: '', aim: '', land: '' }, by: 'sugura', added: todayKey() };
}

function mapSvg() {
  const p = (pt, fill) => pt ? `<circle cx="${pt[0] * 100}" cy="${pt[1] * 100}" r="2.1" fill="${fill}" stroke="#0B0C0E" stroke-width="0.6"/>` : '';
  const line = draft.stand && draft.land ? `<line x1="${draft.stand[0] * 100}" y1="${draft.stand[1] * 100}" x2="${draft.land[0] * 100}" y2="${draft.land[1] * 100}" stroke="#F2F3F5" stroke-width="0.5" stroke-dasharray="1.5 1.5"/>` : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${line}${p(draft.stand, '#F2F3F5')}${p(draft.land, '#52D88A')}</svg>`;
}

function slotHtml(key, label) {
  const url = draft.images[key];
  return `<div class="slot"><span>${label}</span><label class="pic">${url ? `<img src="${esc(url)}" alt="">` : 'Drop, paste or click'}<input type="file" accept="image/png,image/jpeg,image/webp" data-shot="${key}" hidden></label>${url ? `<button type="button" class="x" data-clear-shot="${key}">Remove</button>` : ''}</div>`;
}

function showEditor() {
  const agent = findAgent(game, draft.agent);
  const map = findMap(game, draft.map) || game.maps[0];
  const abilities = agent ? agent.abilities.map((a) => a.name) : [];
  const isVideoFile = draft.clip && draft.clip.startsWith('/media/');
  frame(`
    <div class="admin-bar"><button type="button" class="pill" id="back">‹ All lineups</button><span class="label">${draft.originalId ? 'Editing' : 'New lineup'}</span></div>
    <div class="editor">
      <form class="ed-form" id="ed">
        <div class="two">
          <label class="field">Agent<select data-k="agent">${options(game.agents.map((a) => a.name), draft.agent, 'Pick an agent')}</select></label>
          <label class="field">Ability<select data-k="ability"${agent ? '' : ' disabled'}>${options(abilities, draft.ability, agent ? 'Pick an ability' : 'Pick an agent first')}</select></label>
        </div>
        <div class="three">
          <label class="field">Map<select data-k="map">${options(game.maps.map((m) => m.name), draft.map)}</select></label>
          <label class="field">Type<select data-k="type">${options(TYPES, draft.type)}</select></label>
          <label class="field">Side<select data-k="side">${options(['Attack', 'Defense'], draft.side)}</select></label>
        </div>
        <label class="field">Name<input data-k="title" maxlength="90" placeholder="e.g. From A Long to A Site" value="${esc(draft.title)}"></label>
        <label class="field">Where to stand<textarea data-step="0" maxlength="160" placeholder="e.g. Back corner of A Long, against the box">${esc(draft.steps[0])}</textarea></label>
        <label class="field">Where to aim<textarea data-step="1" maxlength="160" placeholder="e.g. Top of the antenna">${esc(draft.steps[1])}</textarea></label>
        <label class="field">Where it lands<textarea data-step="2" maxlength="160" placeholder="e.g. Default plant, behind the box">${esc(draft.steps[2])}</textarea></label>
        <div class="two">
          <label class="field">Throw<select data-k="throw">${options(THROWS, draft.throw)}</select></label>
          <label class="field">Charge (optional)<input data-k="charge" maxlength="40" placeholder="e.g. 2 bars · 1 bounce" value="${esc(draft.charge)}"></label>
        </div>
        <div class="clip-box">
          <span class="label">Clip</span>
          ${isVideoFile ? `<video src="${esc(draft.clip)}" muted loop autoplay playsinline controls></video>` : ''}
          <div class="two">
            <label class="btn ghost">Upload or drop a clip<input type="file" accept="video/mp4,video/webm" id="clip-file" hidden></label>
            <label class="field" style="margin:0"><input data-k="clip" placeholder="or paste a YouTube link" value="${isVideoFile ? '' : esc(draft.clip)}"></label>
          </div>
          <div class="progress" id="clip-progress" hidden><span></span></div>
          <span class="ed-hint" id="clip-note"></span>
          ${draft.clip ? '<button type="button" class="x" id="clear-clip" style="align-self:flex-start;background:none;border:0;color:var(--orange);cursor:pointer;padding:0;font-size:12px">Remove clip</button>' : ''}
        </div>
        <div class="uploads">${slotHtml('stand', 'Where to stand')}${slotHtml('aim', 'Where to aim')}${slotHtml('land', 'Where it lands')}</div>
        <div class="three">
          <label class="field">Submitted by<input data-k="by" maxlength="40" value="${esc(draft.by)}"></label>
          <label class="field">Date added<input type="date" data-k="added" value="${esc(draft.added)}"></label>
          <label class="field">Link name<input data-k="id" maxlength="80" placeholder="made from the name" value="${esc(draft.id)}"></label>
        </div>
        ${draft.originalId ? `<label class="check-line"><input type="checkbox" data-hidden${draft.hidden ? ' checked' : ''}> Hidden from everyone (marked broken)</label>` : ''}
        <p class="err" id="err"></p>
        <div class="save-bar">
          <button type="submit" class="btn green" id="save">Save and publish</button>
          <button type="button" class="btn ghost" id="cancel">Cancel</button>
          <span class="spacer"></span>
          ${draft.originalId ? '<button type="button" class="btn danger" id="delete">Delete</button>' : ''}
        </div>
      </form>
      <div class="ed-side">
        <div class="seg" role="group"><button type="button" data-place="stand" aria-pressed="${placing === 'stand'}">Place: stand</button><button type="button" data-place="land" aria-pressed="${placing === 'land'}">Place: lands</button></div>
        <div class="ed-map" id="ed-map"><img src="${map.minimap}" alt="">${mapSvg()}</div>
        <p class="ed-hint">${!draft.stand ? 'Click where you stand (white dot).' : !draft.land ? 'Now click where it lands (green dot).' : 'Both set. Pick a dot above and click again to move it.'}</p>
      </div>
    </div>`);
}

function readForm() {
  const form = document.getElementById('ed');
  if (!form) return;
  form.querySelectorAll('[data-k]').forEach((el) => {
    if (el.dataset.k === 'clip' && draft.clip.startsWith('/media/') && !el.value) return;
    draft[el.dataset.k] = el.value;
  });
  form.querySelectorAll('[data-step]').forEach((el) => { draft.steps[+el.dataset.step] = el.value; });
  const hid = form.querySelector('[data-hidden]');
  if (hid) draft.hidden = hid.checked;
}

async function saveDraft() {
  readForm();
  const err = document.getElementById('err');
  if (!draft.id) draft.id = slug(`${draft.agent} ${draft.map} ${draft.title}`);
  busy = true;
  document.getElementById('save').disabled = true;
  try {
    const { lineup } = await call('/api/lineups', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft) });
    const at = lineups.findIndex((x) => x.id === (draft.originalId || lineup.id));
    if (at === -1) lineups.push(lineup); else lineups[at] = lineup;
    toast('Saved. It\'s live.');
    showList();
  } catch (e) {
    err.textContent = e.message;
    document.getElementById('save').disabled = false;
  }
  busy = false;
}

/* ---------- patch notes ---------- */

function affectedBy(c) {
  if (!c.breaks) return [];
  const maps = c.name.split(',').map((m) => m.trim());
  return lineups.filter((l) => !l.hidden && l.checked !== patch.patch && !(l.added && patch.date && l.added >= patch.date) &&
    (c.type === 'map' ? maps.includes(l.map) : c.type === 'agent' && c.name === l.agent && (!c.ability || c.ability === l.ability)));
}

function changeRow(c, i) {
  const agent = c.type === 'agent' ? findAgent(game, c.name) : null;
  let name;
  if (c.type === 'agent') name = `<select data-c="name">${options(game.agents.map((a) => a.name), c.name, 'Agent')}</select>`;
  else if (c.type === 'weapon') name = `<input data-c="name" list="weapon-list" placeholder="Weapon" value="${esc(c.name)}">`;
  else if (c.type === 'map') name = `<input data-c="name" list="map-list" placeholder="Map (commas for more)" value="${esc(c.name)}">`;
  else name = `<input data-c="name" placeholder="e.g. Ranked, Assists" value="${esc(c.name)}">`;
  const second = c.type === 'agent'
    ? `<select data-c="ability"${agent ? '' : ' disabled'}>${options(agent ? agent.abilities.map((a) => a.name) : [], c.ability, 'Whole agent')}</select>`
    : c.type === 'map' ? `<select data-c="status">${MAP_STATUS.map(([v, t]) => `<option value="${v}"${(c.status || 'fixes') === v ? ' selected' : ''}>${t}</option>`).join('')}</select>` : '<span></span>';
  const hits = affectedBy(c).length;
  const canBreak = c.type === 'agent' || c.type === 'map';
  return `<div class="pc-row" data-i="${i}">
    <select data-c="type">${CHANGE_TYPES.map(([v, t]) => `<option value="${v}"${c.type === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
    ${name}${second}
    <input data-c="change" placeholder="What changed, in a few words" value="${esc(c.change)}">
    <input data-c="before" placeholder="Before" value="${esc(c.before)}">
    <input data-c="after" placeholder="After" value="${esc(c.after)}">
    <select data-c="dir"><option value="1"${c.dir === 1 ? ' selected' : ''}>▲ Buff</option><option value="-1"${c.dir === -1 ? ' selected' : ''}>▼ Nerf</option><option value="0"${!c.dir ? ' selected' : ''}>Neither</option></select>
    ${canBreak ? `<label class="breaks"><input type="checkbox" data-c="breaks"${c.breaks ? ' checked' : ''}><span>Could break lineups<em>${c.breaks ? (hits ? `Flags ${hits} lineup${hits === 1 ? '' : 's'}` : 'No lineups there yet') : 'Off'}</em></span></label>` : '<span></span>'}
    <button type="button" class="rm" data-rm="${i}" aria-label="Remove this change">×</button>
  </div>`;
}

function showPatch() {
  const mapNames = game.maps.map((m) => m.name);
  const banner = patchDraft && !draftLoaded
    ? `<div class="draft-banner"><div><strong>Patch ${esc(patchDraft.patch)} draft from Riot is ready</strong><span>${patchDraft.changes.length} changes picked up from <a href="${esc(patchDraft.riot)}" target="_blank" rel="noopener">Riot's notes</a>. Load it, check every line, then Save and publish.</span></div><button type="button" class="btn green" id="load-draft">Load draft</button><button type="button" class="pill" id="dismiss-draft">Dismiss</button></div>`
    : draftLoaded
      ? `<div class="draft-banner loaded"><div><strong>Draft loaded, nothing is live yet</strong><span>Check every line against <a href="${esc(patch.riot)}" target="_blank" rel="noopener">Riot's notes</a>. Delete the boring ones, fix buff or nerf, check the "Could break lineups" ticks. Then Save and publish.</span></div></div>`
      : '';
  frame(`
    ${banner}
    <div class="check-riot"><button type="button" class="pill" id="check-riot">Check Riot for a new patch</button><span class="muted" id="riot-line">This also runs by itself every 3 hours.</span></div>
    <datalist id="weapon-list">${WEAPONS.map((w) => `<option value="${w}">`).join('')}</datalist>
    <datalist id="map-list">${mapNames.map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
    <div class="patch-top">
      <label class="field">Patch<input data-p="patch" placeholder="e.g. 13.12" value="${esc(patch.patch || '')}"></label>
      <label class="field">Came out<input type="date" data-p="date" value="${esc(patch.date || '')}"></label>
      <label class="field">Riot's notes link<input data-p="riot" placeholder="https://playvalorant.com/..." value="${esc(patch.riot || '')}"></label>
      <div class="field">New patch?<button type="button" class="btn ghost" id="new-patch" style="height:42px">Start a new patch</button></div>
    </div>
    <div class="section"><h2>Maps in comp (used by the daily quiz)</h2><div class="chips" id="pool">${mapNames.map((n) => `<button type="button" class="pill" data-pool="${esc(n)}" aria-pressed="${(patch.pool || []).includes(n)}">${esc(n)}</button>`).join('')}</div></div>
    <div class="section">
      <h2>Changes</h2>
      <p class="ed-hint" style="margin-bottom:12px">Keep it short. Tick "Could break lineups" for anything that moves where stuff lands, like projectile speed, bounces, walls or a map rework. Cooldowns, cost and damage don't.</p>
      <div id="changes">${(patch.changes || []).map(changeRow).join('') || '<p class="muted" style="font-size:13px;margin-bottom:10px">No changes yet.</p>'}</div>
      <div class="add-row">${CHANGE_TYPES.map(([v, t]) => `<button type="button" class="pill" data-add="${v}">+ ${t}</button>`).join('')}</div>
    </div>
    <div class="sticky-save"><button type="button" class="btn green" id="save-patch">Save and publish</button><a class="pill" href="/patch/" target="_blank">View page</a><span class="err" id="err"></span></div>`);
}

function readPatch() {
  document.querySelectorAll('[data-p]').forEach((el) => { patch[el.dataset.p] = el.value.trim(); });
  patch.changes = [...document.querySelectorAll('.pc-row')].map((row) => {
    const get = (k) => row.querySelector(`[data-c="${k}"]`);
    const val = (k) => (get(k) ? get(k).value.trim() : '');
    const type = val('type');
    return {
      type,
      name: val('name'),
      ability: type === 'agent' ? val('ability') : '',
      change: val('change'),
      before: val('before'),
      after: val('after'),
      dir: Number(val('dir')) || 0,
      status: type === 'map' ? val('status') || 'fixes' : '',
      breaks: get('breaks') ? get('breaks').checked : false
    };
  });
}

/* ---------- to check ---------- */

function toCheck() {
  if (!patch) return [];
  return lineups.filter((l) => !l.hidden && ((patchFlag(patch, l) || {}).kind === 'check' || (reports[l.id] || 0) >= REPORTS_TO_CHECK));
}

function showCheck() {
  const list = toCheck();
  const hidden = lineups.filter((l) => l.hidden);
  frame(`
    <p class="ed-hint" style="margin-bottom:16px">Test these in-game. Until you mark them, players see "Check after patch ${esc(patch.patch || '')}" on them.</p>
    <div class="check-grid">
      ${list.length ? list.map((l) => {
        const a = findAgent(game, l.agent);
        const f = patchFlag(patch, l);
        const why = f && f.kind === 'check' ? f.why : '';
        const rep = reports[l.id] || 0;
        return `<div class="check-card">
          <div class="cc-head"><img class="agent-face" src="${a ? a.icon : ''}" alt=""><span class="lu-text"><span class="lu-title">${esc(l.title)}</span><span class="lu-meta">${esc(l.agent)} · ${esc(l.ability)} · ${esc(l.map)}</span></span><a class="pill" href="/lineup/?id=${encodeURIComponent(l.id)}" target="_blank">View</a></div>
          ${why ? `<span class="why">Patch ${esc(patch.patch)}: ${esc(why)}</span>` : ''}
          ${rep ? `<span class="why">${rep} player${rep === 1 ? '' : 's'} said it didn't work</span>` : ''}
          <div class="cc-btns"><button type="button" class="btn green" data-works="${esc(l.id)}">Still works</button><button type="button" class="btn ghost" data-broken="${esc(l.id)}">Broken, hide it</button></div>
        </div>`;
      }).join('') : '<div class="empty"><strong>Nothing to check</strong>All good. Lineups show up here when a patch change could break them, or when a few players say one didn\'t work.</div>'}
    </div>
    ${hidden.length ? `<div class="section"><h2>Hidden (marked broken)</h2><p class="ed-hint" style="margin-bottom:8px">Nobody else can see these. Re-record the clip, then untick "Hidden" in the editor to bring one back.</p>
      <div class="admin-list">${hidden.map((l) => `<div class="admin-row"><span class="lu-text"><span class="lu-title">${esc(l.title)}</span><span class="lu-meta">${esc(l.agent)} · ${esc(l.map)}</span></span><span class="acts"><button type="button" class="pill" data-edit="${esc(l.id)}">Edit</button></span></div>`).join('')}</div></div>` : ''}`);
}

async function markChecked(id, works) {
  try {
    const { lineup } = await call(`/api/lineups/${encodeURIComponent(id)}/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ works }) });
    lineups = lineups.map((x) => (x.id === id ? lineup : x));
    delete reports[id];
    toast(works ? 'Marked as working' : 'Hidden from everyone');
    showCheck();
  } catch (err) {
    toast(err.message);
  }
}

function render() {
  if (view === 'patch') showPatch();
  else if (view === 'check') showCheck();
  else showList();
}

/* ---------- events ---------- */

root.addEventListener('click', async (e) => {
  const t = e.target;
  const viewBtn = t.closest('[data-view]');
  if (viewBtn) {
    if (view === 'patch') readPatch();
    view = viewBtn.dataset.view;
    draft = null;
    render();
    return;
  }
  if (t.closest('#logout')) {
    await call('/api/logout', { method: 'POST' }).catch(() => {});
    showLogin(true);
    return;
  }

  // list
  if (t.closest('#new')) { draft = blankLineup(); placing = 'stand'; showEditor(); return; }
  const edit = t.closest('[data-edit]');
  if (edit) {
    const l = lineups.find((x) => x.id === edit.dataset.edit);
    view = 'lineups';
    draft = JSON.parse(JSON.stringify({ ...blankLineup(), ...l, originalId: l.id }));
    draft.images = { stand: '', aim: '', land: '', ...(l.images || {}) };
    placing = 'stand';
    showEditor();
    return;
  }

  // editor
  if (t.closest('#back') || t.closest('#cancel')) { showList(); return; }
  const place = t.closest('[data-place]');
  if (place) { readForm(); placing = place.dataset.place; showEditor(); return; }
  if (t.closest('#ed-map')) {
    readForm();
    const r = t.closest('#ed-map').getBoundingClientRect();
    const pt = [+((e.clientX - r.left) / r.width).toFixed(3), +((e.clientY - r.top) / r.height).toFixed(3)];
    draft[placing] = pt;
    if (placing === 'stand' && !draft.land) placing = 'land';
    showEditor();
    return;
  }
  const clearShot = t.closest('[data-clear-shot]');
  if (clearShot) { readForm(); draft.images[clearShot.dataset.clearShot] = ''; showEditor(); return; }
  if (t.closest('#clear-clip')) { readForm(); draft.clip = ''; showEditor(); return; }
  if (t.closest('#delete')) {
    if (!confirm(`Delete "${draft.title}"? This can't be undone.`)) return;
    try {
      await call('/api/lineups/' + encodeURIComponent(draft.originalId), { method: 'DELETE' });
      lineups = lineups.filter((x) => x.id !== draft.originalId);
      toast('Deleted');
      showList();
    } catch (err) {
      document.getElementById('err').textContent = err.message;
    }
    return;
  }

  // patch notes
  const pool = t.closest('[data-pool]');
  if (pool) {
    const n = pool.dataset.pool;
    patch.pool = (patch.pool || []).includes(n) ? patch.pool.filter((x) => x !== n) : [...(patch.pool || []), n];
    pool.setAttribute('aria-pressed', String(patch.pool.includes(n)));
    return;
  }
  const add = t.closest('[data-add]');
  if (add) {
    readPatch();
    const type = add.dataset.add;
    patch.changes.push({ type, name: '', ability: '', change: '', before: '', after: '', dir: type === 'map' || type === 'other' ? 0 : 1, status: type === 'map' ? 'fixes' : '', breaks: type === 'map' });
    showPatch();
    const rows = document.querySelectorAll('.pc-row');
    const last = rows[rows.length - 1];
    if (last) last.querySelector('[data-c="name"]').focus();
    return;
  }
  const rm = t.closest('[data-rm]');
  if (rm) { readPatch(); patch.changes.splice(+rm.dataset.rm, 1); showPatch(); return; }
  if (t.closest('#new-patch')) {
    if (!confirm('Start a new patch? This clears the changes list. The maps in comp stay.')) return;
    readPatch();
    patch = { patch: '', date: todayKey(), riot: '', pool: patch.pool || [], changes: [] };
    showPatch();
    return;
  }
  if (t.closest('#load-draft')) {
    patch = JSON.parse(JSON.stringify({ ...patchDraft, changes: patchDraft.changes || [] }));
    delete patch.found;
    draftLoaded = true;
    showPatch();
    return;
  }
  if (t.closest('#dismiss-draft')) {
    if (!confirm(`Dismiss the ${patchDraft.patch} draft? It won't come back unless you press "Check Riot".`)) return;
    await call('/api/patch/draft', { method: 'DELETE' }).catch(() => {});
    patchDraft = null;
    showPatch();
    return;
  }
  if (t.closest('#check-riot')) {
    readPatch();
    const btn = t.closest('#check-riot');
    btn.disabled = true;
    document.getElementById('riot-line').textContent = 'Checking Riot\'s site...';
    try {
      const res = await call('/api/patch/check', { method: 'POST' });
      if (res.draft) { patchDraft = res.draft; draftLoaded = false; }
      showPatch();
      document.getElementById('riot-line').textContent = res.message;
    } catch (err) {
      btn.disabled = false;
      document.getElementById('riot-line').textContent = err.message;
    }
    return;
  }
  if (t.closest('#save-patch')) {
    readPatch();
    try {
      const res = await call('/api/patch', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
      patch = res.patch;
      if (patchDraft && patchDraft.patch === patch.patch) patchDraft = null;
      draftLoaded = false;
      toast('Patch notes saved. They\'re live.');
      showPatch();
    } catch (err) {
      document.getElementById('err').textContent = err.message;
    }
    return;
  }

  // to check
  const works = t.closest('[data-works]');
  if (works) { markChecked(works.dataset.works, true); return; }
  const broken = t.closest('[data-broken]');
  if (broken) {
    if (!confirm('Hide this lineup from everyone until you fix it?')) return;
    markChecked(broken.dataset.broken, false);
  }
});

root.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'map-filter') { mapFilter = t.value; showList(); return; }
  if (view === 'patch' && t.dataset.c && ['type', 'name', 'ability', 'breaks', 'status'].includes(t.dataset.c)) {
    readPatch();
    const row = t.closest('.pc-row');
    if (t.dataset.c === 'type') {
      const c = patch.changes[+row.dataset.i];
      c.name = ''; c.ability = ''; c.status = c.type === 'map' ? 'fixes' : ''; c.breaks = c.type === 'map';
    }
    if (t.dataset.c === 'name') patch.changes[+row.dataset.i].ability = '';
    showPatch();
    return;
  }
  if (!draft) return;
  if (t.dataset.k === 'agent') { readForm(); draft.ability = ''; showEditor(); return; }
  if (t.dataset.k === 'map') { readForm(); showEditor(); return; }
  if (t.id === 'clip-file' && t.files[0]) { addClip(t.files[0]); return; }
  if (t.dataset.shot && t.files[0]) addShot(t.dataset.shot, t.files[0]);
});

const SHRINK_OVER = 20 * 1024 * 1024;
const UPLOAD_LIMIT = 24 * 1024 * 1024;

function pickRecorderType() {
  const types = ['video/mp4;codecs=avc1.4d002a', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
}

// Re-records the clip at a sensible size by playing it into a canvas.
// Runs in real time, so a 13 second clip takes about 13 seconds.
function shrinkClip(file, onProgress, bitrateFor) {
  return new Promise((resolve, reject) => {
    const type = pickRecorderType();
    if (!type) return reject(new Error("This browser can't shrink clips. Try Chrome or Edge, or export a smaller clip from Medal."));
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.src = URL.createObjectURL(file);
    video.onerror = () => reject(new Error("Couldn't read that video."));
    video.onloadedmetadata = () => {
      const scale = Math.min(1, 1080 / video.videoHeight);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((video.videoWidth * scale) / 2) * 2;
      canvas.height = Math.round((video.videoHeight * scale) / 2) * 2;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrateFor(video.duration) });
      const chunks = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        URL.revokeObjectURL(video.src);
        const base = type.split(';')[0];
        resolve(new File(chunks, 'clip.' + (base === 'video/mp4' ? 'mp4' : 'webm'), { type: base }));
      };
      let running = true;
      const draw = () => {
        if (!running) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        onProgress(video.currentTime / video.duration);
        if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(draw);
        else requestAnimationFrame(draw);
      };
      video.onended = () => {
        running = false;
        setTimeout(() => recorder.stop(), 150);
      };
      recorder.start(1000);
      video.play().then(draw).catch(() => reject(new Error("Couldn't play that video to shrink it.")));
    };
  });
}

async function addClip(file) {
  if (!file.type.startsWith('video/')) return;
  readForm();
  const bar = document.getElementById('clip-progress');
  const note = document.getElementById('clip-note');
  bar.hidden = false;
  try {
    if (file.size > SHRINK_OVER || !['video/mp4', 'video/webm'].includes(file.type)) {
      // Aim for about 21 MB so there's room under the 24 MB limit, capped at 16 Mbps.
      let squeeze = 1;
      const original = file;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const label = attempt === 1 ? 'Shrinking clip' : 'Still too big, trying again';
        file = await shrinkClip(original, (p) => {
          bar.firstElementChild.style.width = p * 100 + '%';
          note.textContent = `${label}… ${Math.round(p * 100)}%. Keep this tab open.`;
        }, (secs) => Math.min(16000000, Math.floor(((21 * 1048576 * 8) / Math.max(secs, 1)) * squeeze)));
        if (file.size <= UPLOAD_LIMIT) break;
        squeeze *= 0.75;
      }
      if (file.size > UPLOAD_LIMIT) throw new Error('That clip is too long to fit. Trim it to about 15 seconds, or use an Unlisted YouTube link.');
    }
    note.textContent = `Uploading ${(file.size / 1048576).toFixed(1)} MB…`;
    bar.firstElementChild.style.width = '0';
    draft.clip = await upload(file, (p) => { bar.firstElementChild.style.width = p * 100 + '%'; });
    showEditor();
  } catch (err) {
    bar.hidden = true;
    note.textContent = '';
    document.getElementById('err').textContent = err.message;
  }
}

async function addShot(key, file) {
  if (!file.type.startsWith('image/')) return;
  readForm();
  key = key || ['stand', 'aim', 'land'].find((k) => !draft.images[k]);
  if (!key) {
    document.getElementById('err').textContent = 'All 3 screenshot boxes are full. Remove one first, or drop onto the box you want to replace.';
    return;
  }
  const pic = document.querySelector(`[data-shot="${key}"]`).closest('.pic');
  pic.firstChild.textContent = 'Uploading…';
  try {
    draft.images[key] = await upload(file);
    showEditor();
  } catch (err) {
    document.getElementById('err').textContent = err.message;
  }
}

function dropFiles(files, target) {
  const list = [...files];
  const slot = target && target.closest('.slot');
  const shotKey = slot ? slot.querySelector('[data-shot]').dataset.shot : '';
  const video = list.find((f) => f.type.startsWith('video/'));
  if (video) addClip(video);
  list.filter((f) => f.type.startsWith('image/')).slice(0, 3).reduce((chain, f, i) => chain.then(() => addShot(i === 0 ? shotKey : '', f)), Promise.resolve());
}

root.addEventListener('dragover', (e) => {
  if (!draft || !e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  document.querySelectorAll('.drop-on').forEach((el) => el.classList.remove('drop-on'));
  const zone = e.target.closest('.pic') || e.target.closest('.clip-box') || document.getElementById('ed');
  if (zone) zone.classList.add('drop-on');
});

root.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget || !root.contains(e.relatedTarget)) document.querySelectorAll('.drop-on').forEach((el) => el.classList.remove('drop-on'));
});

root.addEventListener('drop', (e) => {
  if (!draft) return;
  e.preventDefault();
  document.querySelectorAll('.drop-on').forEach((el) => el.classList.remove('drop-on'));
  dropFiles(e.dataTransfer.files, e.target);
});

document.addEventListener('paste', (e) => {
  if (!draft || !e.clipboardData) return;
  const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
  if (!files.length) return;
  e.preventDefault();
  dropFiles(files, null);
});

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

root.addEventListener('submit', (e) => {
  if (e.target.id === 'ed') {
    e.preventDefault();
    if (!busy) saveDraft();
  }
});

window.addEventListener('beforeunload', (e) => {
  if (draft) e.preventDefault();
});

async function start() {
  const me = await call('/api/me').catch(() => ({}));
  if (!me.admin) {
    showLogin(me.ready);
    return;
  }
  [game, lineups, patch, reports, patchDraft] = await Promise.all([loadGame(), loadData('lineups'), loadData('patch'), loadData('reports'), loadData('patch/draft')]);
  patch = patch || { patch: '', date: todayKey(), riot: '', pool: [], changes: [] };
  patch.changes = patch.changes || [];
  render();
}

start();
