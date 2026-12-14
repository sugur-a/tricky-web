// Rough size of a minimap edge in metres, used for the "~14m away" hint.
const MAP_METRES = 120;
const TYPES = ['All', 'Lineup', 'Setup', 'One-way', 'Spot'];
const SIDES = ['Both', 'Attack', 'Defense'];

const params = new URLSearchParams(location.search);
const state = {
  map: params.get('map') || 'Haven',
  agent: params.get('agent') || '',
  type: 'All',
  side: 'Both',
  q: '',
  pin: null,
  active: null
};

let game, lineups, patch;

function saveUrl() {
  const p = new URLSearchParams();
  p.set('map', state.map);
  if (state.agent) p.set('agent', state.agent);
  history.replaceState(null, '', '?' + p.toString());
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  return lineups.filter((l) => {
    if (l.map !== state.map) return false;
    if (state.agent && l.agent !== state.agent) return false;
    if (state.type !== 'All' && l.type !== state.type) return false;
    if (state.side !== 'Both' && l.side !== state.side) return false;
    if (q) {
      const hay = [l.title, l.agent, l.ability, l.type, l.map, ...(l.tags || [])].join(' ').toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

function distance(l) {
  if (!state.pin) return 0;
  return Math.hypot(l.land[0] - state.pin[0], l.land[1] - state.pin[1]);
}

function renderMaps() {
  document.getElementById('maps').innerHTML = game.maps.map((m) =>
    `<button type="button" class="map-chip" data-map="${esc(m.name)}" aria-pressed="${m.name === state.map}"><img src="${m.splash}" alt=""><span>${esc(m.name)}</span></button>`
  ).join('');
}

function renderAgents() {
  const counts = {};
  lineups.filter((l) => l.map === state.map).forEach((l) => { counts[l.agent] = (counts[l.agent] || 0) + 1; });
  document.getElementById('agents').innerHTML =
    `<button type="button" class="agent-btn all" data-agent="" aria-pressed="${!state.agent}">All</button>` +
    game.agents.map((a) =>
      `<button type="button" class="agent-btn" data-agent="${esc(a.name)}" aria-pressed="${a.name === state.agent}" title="${esc(a.name)}${counts[a.name] ? ' · ' + counts[a.name] : ''}"><img src="${a.icon}" alt="${esc(a.name)}"></button>`
    ).join('');
}

function renderSegs() {
  document.getElementById('types').innerHTML = TYPES.map((t) => `<button type="button" data-type="${t}" aria-pressed="${t === state.type}">${t}</button>`).join('');
  document.getElementById('sides').innerHTML = SIDES.map((s) => `<button type="button" data-side="${s}" aria-pressed="${s === state.side}">${s}</button>`).join('');
}

function renderBoard(list) {
  const map = findMap(game, state.map);
  const img = document.getElementById('mm-img');
  if (img.getAttribute('src') !== map.minimap) img.src = map.minimap;
  img.alt = `${map.name} minimap`;

  document.getElementById('callouts').innerHTML = map.callouts.map(([name, x, y]) =>
    `<span class="mm-callout" style="left:${x * 100}%;top:${y * 100}%">${esc(name)}</span>`
  ).join('');

  document.getElementById('dots').innerHTML = list.map((l) =>
    `<button type="button" class="mm-dot${state.active && state.active !== l.id ? ' dim' : ''}${state.active === l.id ? ' on' : ''}" data-id="${esc(l.id)}" style="left:${l.land[0] * 100}%;top:${l.land[1] * 100}%" aria-label="${esc(l.title)}"></button>`
  ).join('');

  const pin = document.getElementById('pin');
  pin.hidden = !state.pin;
  if (state.pin) {
    pin.style.left = state.pin[0] * 100 + '%';
    pin.style.top = state.pin[1] * 100 + '%';
  }
  document.getElementById('clear-pin').hidden = !state.pin;
}

function renderResults(list) {
  const box = document.getElementById('results');
  document.getElementById('results-title').textContent = state.pin ? 'Closest to your pin' : 'All lineups';
  document.getElementById('results-count').textContent = list.length ? list.length + ' found' : '';

  if (!lineups.length) {
    box.innerHTML = '<div class="empty"><strong>First lineups drop soon</strong>We test every lineup before it goes up. The first batch lands on a Friday.</div>';
    return;
  }
  if (!list.length) {
    box.innerHTML = `<div class="empty"><strong>Nothing here yet</strong>No ${state.agent ? esc(state.agent) + ' ' : ''}lineups on ${esc(state.map)} match that. Try another agent or clear the filters.</div>`;
    return;
  }
  const sorted = state.pin ? [...list].sort((a, b) => distance(a) - distance(b)) : list;
  box.innerHTML = sorted.map((l) => {
    let row = lineupRow(l, game, patch);
    if (state.pin) row = row.replace('</a>', `<span class="dist">~${Math.round(distance(l) * MAP_METRES)}m</span></a>`);
    if (state.active === l.id) row = row.replace('class="lu-row"', 'class="lu-row on"');
    return row;
  }).join('');
}

function render() {
  const list = filtered();
  renderBoard(list);
  renderResults(list);
}

function bind() {
  document.getElementById('maps').addEventListener('click', (e) => {
    const b = e.target.closest('[data-map]');
    if (!b) return;
    state.map = b.dataset.map;
    state.pin = null;
    state.active = null;
    renderMaps();
    renderAgents();
    saveUrl();
    render();
  });
  document.getElementById('agents').addEventListener('click', (e) => {
    const b = e.target.closest('[data-agent]');
    if (!b) return;
    state.agent = b.dataset.agent;
    state.active = null;
    renderAgents();
    saveUrl();
    render();
  });
  document.getElementById('types').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    state.type = b.dataset.type;
    renderSegs();
    render();
  });
  document.getElementById('sides').addEventListener('click', (e) => {
    const b = e.target.closest('[data-side]');
    if (!b) return;
    state.side = b.dataset.side;
    renderSegs();
    render();
  });
  document.getElementById('minimap').addEventListener('click', (e) => {
    const dot = e.target.closest('.mm-dot');
    if (dot) {
      state.active = state.active === dot.dataset.id ? null : dot.dataset.id;
      render();
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    state.pin = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    state.active = null;
    render();
  });
  document.getElementById('clear-pin').addEventListener('click', () => {
    state.pin = null;
    render();
  });
  document.getElementById('show-callouts').addEventListener('change', (e) => {
    document.getElementById('callouts').hidden = !e.target.checked;
  });
  document.getElementById('q').addEventListener('input', (e) => {
    state.q = e.target.value;
    render();
  });
}

(async () => {
  [game, lineups, patch] = await Promise.all([loadGame(), loadData('lineups'), loadData('patch')]);
  if (!findMap(game, state.map)) state.map = 'Haven';
  if (state.agent && !findAgent(game, state.agent)) state.agent = '';
  renderMaps();
  renderAgents();
  renderSegs();
  bind();
  render();
})();
