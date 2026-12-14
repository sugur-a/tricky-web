// Reads Riot's patch notes page and turns it into a draft for the admin page.
// Plain rules, no AI. It will miss or mangle some lines, so a draft is always checked before it goes live.

export const RIOT_LIST = 'https://playvalorant.com/en-us/news/game-updates/';
const WEAPONS = ['Classic', 'Shorty', 'Frenzy', 'Ghost', 'Sheriff', 'Stinger', 'Spectre', 'Bucky', 'Judge', 'Bulldog', 'Guardian', 'Phantom', 'Vandal', 'Marshal', 'Outlaw', 'Operator', 'Ares', 'Odin', 'Warden', 'Knife', 'Melee'];

// Stats where a smaller number helps the player.
const LOWER_IS_BETTER = /cooldown|cost|price|credit|delay|wind ?up|equip time|reload|recovery|spread|recoil|error|deploy|cast time|reclaim|charge time|fuel drain|time to|unequip/i;
// Changes that can move where a thrown or fired ability lands.
const CAN_BREAK = /projectile|speed|velocity|bounce|radius|range|travel|trajectory|gravity|arc\b|size|area|distance|throw|clip|geometry|collision|height|hitbox|wall|foliage|structure/i;
const NOT_BREAK = /movement speed|fire rate|wall penetration|equip speed|reload speed|run speed|walk speed/i;
const WORD_LEVELS = ['none', 'low', 'medium', 'high'];

const decode = (t) => t
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&rsquo;|&lsquo;/g, '’').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
const clean = (t) => decode(t).replace(/\s+/g, ' ').trim();
const lower = (t) => t.toLowerCase();

export function latestPatch(listHtml) {
  for (const m of listHtml.matchAll(/\/en-us\/news\/game-updates\/valorant-patch-notes-(\d+)(?:-(\d+))?([a-z]?)\b/g)) {
    let major = m[1], minor = m[2];
    if (minor === undefined) {
      if (m[1].length !== 4) continue;
      major = m[1].slice(0, 2);
      minor = m[1].slice(2);
    }
    const version = `${+major}.${minor.padStart(2, '0')}${m[3]}`;
    // Riot lists the newest first, so the first one on the page is the latest.
    return { version, url: `https://playvalorant.com${m[0]}/` };
  }
  return null;
}

// Flatten the article into headings and list items, in order.
function tokens(html) {
  const start = html.indexOf('data-testid="rich-text-html"');
  let end = html.indexOf('Related Articles', start);
  if (end === -1) end = html.length;
  const body = html.slice(start === -1 ? 0 : start, end);
  const out = [];
  let buf = '', cur = null, depth = 0;
  const flush = () => {
    const text = clean(buf);
    if (text && cur) out.push({ tag: cur, depth, text });
    buf = '';
  };
  for (const m of body.matchAll(/<(\/?)([a-z0-9]+)\b[^>]*>|([^<]+)/gi)) {
    if (m[3] !== undefined) { buf += m[3]; continue; }
    const close = m[1] === '/', tag = m[2].toLowerCase();
    if (tag === 'ul' || tag === 'ol') { flush(); depth += close ? -1 : 1; continue; }
    if (/^(h[1-4]|li|p)$/.test(tag)) {
      flush();
      cur = close ? (tag === 'li' ? 'li' : cur) : tag;
      continue;
    }
    if (tag === 'br') buf += ' ';
  }
  flush();
  return out;
}

function sectionOf(text) {
  const t = text.toUpperCase();
  if (/CONSOLE/.test(t) && !/PC/.test(t)) return 'skip';
  if (/AGENT/.test(t)) return 'agent';
  if (/WEAPON/.test(t)) return 'weapon';
  if (/\bMAPS?\b/.test(t)) return 'map';
  if (/BUG FIX/.test(t)) return 'bugs';
  if (/COMPETITIVE|GAMEPLAY|GENERAL|SYSTEM|ECONOMY|RANKED|PREMIER/.test(t)) return 'other';
  return 'skip';
}

const isSectionHeading = (t) => /UPDATES|FIXES|ISSUES|ONLY|PLATFORMS|CHANGES/.test(t) && t === t.toUpperCase();

function firstSentence(t, max = 140) {
  let s = t.split(/(?<=[.!?])\s+(?=[A-Z])/)[0].replace(/[.!]$/, '');
  if (s.length > max) s = s.slice(0, max).replace(/\s+\S*$/, '') + '...';
  return s;
}

// "Cooldown after being destroyed decreased from 60s >>> 45s" -> parts
function numbers(text) {
  const val = String.raw`(-?\d*\.?\d+\s*(?:%|ms|s\b|m\b|seconds?|credits?|hp)?|[A-Z][a-z]+)`;
  let m = text.match(new RegExp(String.raw`^(.*?)\bfrom\s+${val}\s*(?:>>>|>>|→|->|=>|\bto\b)\s*${val}`, 'i'));
  if (!m) m = text.match(new RegExp(String.raw`^(.*?)${val}\s*(?:>>>|>>|→|->|=>)\s*${val}`, 'i'));
  if (!m) return null;
  let label = m[1]
    .replace(/^(levels?\s[\d and]+:\s*)/i, (x) => x)
    .replace(/\b(increased|decreased|reduced|raised|lowered|changed|adjusted|updated|smoothed|tuned)\b/gi, '')
    .replace(/\bfrom\b\s*$/i, '')
    .replace(/[\s:,-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const tail = text.slice(m.index + m[0].length).trim();
  if (/^rounds per second/i.test(tail)) label += ' (rounds a second)';
  if (!label) return null;
  return { label: label.charAt(0).toUpperCase() + label.slice(1), before: m[2].trim(), after: m[3].trim() };
}

function direction(label, before, after, text) {
  const num = (v) => {
    const n = parseFloat(v);
    if (!isNaN(n)) return n;
    const w = WORD_LEVELS.indexOf(lower(v));
    return w === -1 ? NaN : w;
  };
  let up = null;
  const a = num(before), b = num(after);
  if (!isNaN(a) && !isNaN(b) && a !== b) up = b > a;
  else if (/\bincreas|\braised|\bmore\b|\badded\b/i.test(text)) up = true;
  else if (/\bdecreas|\breduc|\blowered|\bless\b|\bremoved\b/i.test(text)) up = false;
  if (up === null) return 0;
  return LOWER_IS_BETTER.test(label) ? (up ? -1 : 1) : (up ? 1 : -1);
}

const looksLikeChange = (t) => /\b(increas|decreas|reduc|now\b|no longer|added|removed|adjust|changed|moved|raised|lowered|can now|will now)/i.test(t);

export function parsePatch(html, game, currentPool = []) {
  const title = (html.match(/<h1[^>]*data-testid="title"[^>]*>([^<]+)</) || html.match(/<title>([^<]+)</) || [])[1] || '';
  const version = (clean(title).match(/(\d+\.\d+[a-z]?)/) || [])[1] || '';
  const date = ((html.match(/<time[^>]*dateTime="(\d{4}-\d{2}-\d{2})/i) || [])[1]) || new Date().toISOString().slice(0, 10);

  const agents = game.agents;
  const mapList = game.maps.map((m) => m.name);
  const findAgent = (t) => agents.find((a) => t === a.name || t.startsWith(a.name + ' ') || t.startsWith(a.name + ':') || lower(t) === lower(a.name));
  const findMap = (t) => mapList.filter((m) => new RegExp(`\\b${m}\\b`, 'i').test(t));

  const changes = [];
  const pool = new Set(currentPool);
  const mapNotes = new Map();
  let section = 'skip', sectionName = 'General', subject = null, ability = '', bugSub = '';

  for (const tk of tokens(html)) {
    const t = tk.text;
    if (/^h[1-4]$/.test(tk.tag) && isSectionHeading(t)) {
      section = sectionOf(t);
      sectionName = /COMPETITIVE|RANKED/.test(t.toUpperCase()) ? 'Ranked' : /PREMIER/.test(t.toUpperCase()) ? 'Premier' : 'General';
      subject = null; ability = ''; bugSub = '';
      continue;
    }
    if (section === 'skip' || /^https?:\/\//.test(t) || /^(before|after)\b.*:/i.test(t)) continue;

    if (section === 'agent' || section === 'weapon') {
      if (tk.tag === 'p' && t.length > 80) continue; // explanations
      const a = section === 'agent' ? findAgent(t) : null;
      const w = section === 'weapon' ? WEAPONS.find((x) => t === x || t.startsWith(x + ' ') && t.split(' ').length <= 3) : null;
      if (a && (t === a.name || !numbers(t))) { subject = { type: 'agent', name: a.name, agent: a }; ability = ''; if (t === a.name || t.length > 60) continue; }
      if (w) { subject = { type: 'weapon', name: w }; ability = ''; continue; }
      const isAbility = subject && subject.agent && subject.agent.abilities.some((x) => lower(t).startsWith(lower(x.name)));
      if (!a && !isAbility && t.split(' ').length <= 5 && !numbers(t) && !looksLikeChange(t)) { subject = null; ability = ''; continue; } // a heading like "Updated Buffs"
      if (subject && subject.agent) {
        const ab = subject.agent.abilities.find((x) => lower(t) === lower(x.name) || lower(t).startsWith(lower(x.name) + ' ') && t.length < 40);
        if (ab) { ability = ab.name; continue; }
      }
      if (!subject) continue;
      const n = numbers(t);
      if (n) {
        const breaks = subject.type === 'agent' && CAN_BREAK.test(n.label) && !NOT_BREAK.test(n.label);
        changes.push({ type: subject.type, name: subject.name, ability, change: n.label, before: n.before, after: n.after, dir: direction(n.label, n.before, n.after, t), status: '', breaks });
      } else if (looksLikeChange(t) && t.length < 160 && !/^(we|our|this|these|that|it)\b/i.test(t) && !/fixed|description|tooltip|voice|VO\b|VFX|audio|sound|icon|timer bar|buy menu/i.test(t)) {
        const label = firstSentence(t);
        changes.push({ type: subject.type, name: subject.name, ability, change: label, before: '', after: '', dir: direction(label, '', '', t), status: '', breaks: subject.type === 'agent' && CAN_BREAK.test(t) && !NOT_BREAK.test(t) });
      }
      continue;
    }

    if (section === 'map') {
      const maps = findMap(t);
      // "BIND and CORRODE are IN the COMPETITIVE queue" / "ASCENT and SPLIT are OUT"
      if (maps.length && /\b(IN|OUT)\b|join|leav|rotat|return|pool/.test(t) && !/^\s*\w+ map update/i.test(t)) {
        const out = /\bOUT\b|leav|rotat\w* out|remov/i.test(t) && !/\bIN\b/.test(t);
        maps.forEach((m) => {
          if (out) pool.delete(m); else pool.add(m);
          changes.push({ type: 'map', name: m, ability: '', change: out ? 'Out of the comp map pool' : 'Back in the comp map pool', before: '', after: '', dir: 0, status: out ? 'out' : 'in', breaks: false });
        });
        continue;
      }
      if (maps.length === 1 && t.split(' ').length <= 4) { subject = maps[0]; continue; }
      if (subject && looksLikeChange(t) && t.length < 260) {
        const list = mapNotes.get(subject) || [];
        list.push(firstSentence(t));
        mapNotes.set(subject, list);
      }
      continue;
    }

    if (section === 'bugs') {
      if (t.split(' ').length <= 3 && !/fixed/i.test(t)) {
        if (/^maps?$/i.test(t) || /^agents?$/i.test(t) || /^gameplay|^weapons?$/i.test(t)) { bugSub = lower(t); subject = null; continue; }
        const maps = findMap(t);
        if (bugSub.startsWith('map') && maps.length === 1) { subject = maps[0]; continue; }
      }
      if (bugSub.startsWith('map') && subject && CAN_BREAK.test(t) && !mapNotes.has(subject) && !changes.some((c) => c.type === 'map' && c.name === subject)) {
        changes.push({ type: 'map', name: subject, ability: '', change: firstSentence(t.replace(/^(fixed|resolved)\s+(an issue where\s+)?/i, '').replace(/^./, (c) => c.toUpperCase())), before: '', after: '', dir: 0, status: 'fixes', breaks: true });
      }
      continue;
    }

    if (section === 'other') {
      if (/^h[1-4]$/.test(tk.tag) || (t.split(' ').length <= 4 && !/[.:]$/.test(t) && !looksLikeChange(t))) {
        subject = /^\d/.test(t) ? '-' : t.replace(/\b\w/g, (c) => c.toUpperCase());
        continue;
      }
      if (subject === '-') continue; // stats lists like "54,000+ Botters"
      const colon = t.match(/^([A-Za-z][^:]{2,40}):\s+(.{10,})$/);
      if (colon && tk.depth <= 2) {
        subject = colon[1].trim();
        if (changes.some((c) => c.type === 'other' && c.name === subject)) continue;
        changes.push({ type: 'other', name: colon[1].trim(), ability: '', change: firstSentence(colon[2]), before: '', after: '', dir: 0, status: '', breaks: false });
        continue;
      }
      if (tk.tag !== 'li' || tk.depth > 2) continue;
      const name = subject || sectionName;
      if (changes.some((c) => c.type === 'other' && c.name === name)) continue; // first line per topic is enough
      changes.push({ type: 'other', name, ability: '', change: firstSentence(t), before: '', after: '', dir: 0, status: '', breaks: false });
    }
  }

  for (const [m, notes] of mapNotes) {
    const more = notes.length - 1;
    changes.push({ type: 'map', name: m, ability: '', change: notes[0] + (more > 0 ? ` (and ${more} more change${more === 1 ? '' : 's'})` : ''), before: '', after: '', dir: 0, status: notes.length > 2 ? 'rework' : 'fixes', breaks: true });
  }

  // Map pool lines can come with a separate layout update for the same map; keep both but don't repeat pool lines.
  const seen = new Set();
  const unique = changes.filter((c) => {
    const k = [c.type, c.name, c.ability, c.change, c.before, c.after].join('|');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return { patch: version, date, pool: [...pool], changes: unique.slice(0, 150) };
}
