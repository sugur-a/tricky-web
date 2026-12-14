const MAP_ICONS = {
  in: 'M12 5v14M5 12h14',
  out: 'M5 12h14',
  rework: 'M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4',
  fixes: 'M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8 7.2 20l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z'
};
const MAP_WORDS = { in: 'back in comp', out: 'out of comp', rework: 'reworked', fixes: 'small fixes' };
const GROUPS = [['agent', 'Agents'], ['weapon', 'Weapons'], ['map', 'Maps'], ['other', 'Everything else']];
const UP = 'M12 5l8 12H4z';
const DOWN = 'M12 19L4 7h16z';
let game, patch, lineups, only = null;

const svg = (d, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const mapNames = (c) => c.name.split(',').map((m) => m.trim()).filter(Boolean);

// One arrow per agent or weapon: up if it only got buffs, down if only nerfs.
function overall(list) {
  const ups = list.some((c) => c.dir === 1);
  const downs = list.some((c) => c.dir === -1);
  return ups && !downs ? 1 : downs && !ups ? -1 : 0;
}

function arrowBadge(dir) {
  if (dir === 1) return `<span class="badge up">${svg(UP)}</span>`;
  if (dir === -1) return `<span class="badge down">${svg(DOWN)}</span>`;
  return '<span class="badge mixed">±</span>';
}

function byName(type) {
  const out = new Map();
  patch.changes.filter((c) => c.type === type).forEach((c) => {
    const names = type === 'map' ? mapNames(c) : [c.name];
    names.forEach((n) => out.set(n, [...(out.get(n) || []), c]));
  });
  return out;
}

function pickAttrs(name) {
  return `data-only="${esc(name)}" aria-pressed="${only === name}"${only && only !== name ? ' data-dim' : ''}`;
}

function renderPicks() {
  const agents = byName('agent');
  document.getElementById('agents-box').hidden = !agents.size;
  document.getElementById('agents').innerHTML = [...agents].map(([name, list]) => {
    const a = findAgent(game, name);
    const dir = overall(list);
    return `<button type="button" class="pick" ${pickAttrs(name)} aria-label="${esc(name)}"><span class="face">${a ? `<img src="${a.icon}" alt="">` : ''}${arrowBadge(dir)}</span><span>${esc(name)}</span></button>`;
  }).join('');

  const weapons = byName('weapon');
  document.getElementById('weapons-box').hidden = !weapons.size;
  document.getElementById('weapons').innerHTML = [...weapons].map(([name, list]) =>
    `<button type="button" class="pick weapon" ${pickAttrs(name)}><strong>${esc(name)}</strong><span class="mono">${list.length} change${list.length === 1 ? '' : 's'}</span>${arrowBadge(overall(list))}</button>`
  ).join('');

  const maps = byName('map');
  document.getElementById('maps-box').hidden = !maps.size;
  document.getElementById('maps').innerHTML = [...maps].map(([name, list]) => {
    const m = findMap(game, name);
    const status = (list.find((c) => c.status) || {}).status || 'fixes';
    return `<button type="button" class="map-tile" ${pickAttrs(name)} aria-label="${esc(name)}, ${MAP_WORDS[status]}">${m ? `<img src="${m.splash}" alt="">` : ''}<span class="name">${esc(name)}</span><span class="mk ${status}">${svg(MAP_ICONS[status])}</span></button>`;
  }).join('');
}

function affected(c) {
  if (!c.breaks) return [];
  return lineups.filter((l) => {
    const f = patchFlag(patch, l);
    if (!f || f.kind !== 'check') return false;
    return c.type === 'map' ? mapNames(c).includes(l.map) : c.name === l.agent && (!c.ability || c.ability === l.ability);
  });
}

function lineHtml(c) {
  const dot = c.dir === 1 ? `<span class="dot up">${svg(UP)}</span>` : c.dir === -1 ? `<span class="dot down">${svg(DOWN)}</span>` : '<span class="dot none"></span>';
  const what = c.type === 'agent' && c.ability ? `${c.name} · ${c.ability}` : c.name;
  const nums = c.before || c.after
    ? `<span class="nums"><span class="before">${esc(c.before || '–')}</span>${svg('M5 12h14M13 6l6 6-6 6', 'to')}<span class="after ${c.dir === 1 ? 'up' : c.dir === -1 ? 'down' : ''}">${esc(c.after || '–')}</span></span>`
    : '';
  const hit = affected(c);
  const breaks = hit.length
    ? `<details class="breaks"><summary>${svg(ICONS.warn)}Might break ${hit.length} lineup${hit.length === 1 ? '' : 's'}</summary><div class="lu-list">${hit.map((l) => lineupRow(l, game, patch)).join('')}</div></details>`
    : '';
  return `<div class="line">${dot}<div class="body"><strong>${esc(what)}</strong>${c.change ? `<span class="change">${esc(c.change)}</span>` : ''}${nums}${breaks}</div></div>`;
}

function renderList() {
  const match = (c) => !only || c.name === only || (c.type === 'map' && mapNames(c).includes(only));
  const html = GROUPS.map(([type, title]) => {
    const list = patch.changes.filter((c) => c.type === type && match(c));
    return list.length ? `<div class="group"><span class="label">${title}</span>${list.map(lineHtml).join('')}</div>` : '';
  }).join('');
  document.getElementById('list').innerHTML = html || '<div class="empty"><strong>No changes added yet</strong>Check back soon.</div>';
  document.getElementById('list-title').textContent = only ? `${only} changes` : 'What changed';
  document.getElementById('show-all').hidden = !only;
}

function render() {
  renderPicks();
  renderList();
}

function prettyDate(iso) {
  const d = new Date(iso + 'T12:00:00');
  return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase();
}

(async () => {
  [game, patch, lineups] = await Promise.all([loadGame(), loadData('patch'), loadData('lineups')]);
  if (!patch || !patch.patch) {
    document.getElementById('list').innerHTML = '<div class="empty"><strong>Patch notes coming soon</strong>They go up after each patch.</div>';
    return;
  }
  patch.changes = patch.changes || [];
  document.getElementById('title').textContent = `Patch ${patch.patch}`;
  document.getElementById('sub').textContent = `OUT ${prettyDate(patch.date)} · JUST THE CHANGES · CLICK AN AGENT OR MAP TO FILTER`;
  document.title = `Valorant patch ${patch.patch}, just the changes · Tricky`;
  if (patch.riot) {
    const riot = document.getElementById('riot');
    riot.href = patch.riot;
    riot.hidden = false;
  }
  store.set('seenPatch', patch.patch);
  render();
  document.querySelector('.patch-picks').addEventListener('click', (e) => {
    const b = e.target.closest('[data-only]');
    if (!b) return;
    only = only === b.dataset.only ? null : b.dataset.only;
    render();
  });
  document.getElementById('show-all').addEventListener('click', () => { only = null; render(); });
})();
