let game, lineups;
const state = { mode: 'cards', map: 'Haven', card: null, flipped: false, land: null, pick: null };
const box = document.getElementById('practice');

function knownFor(map) {
  return store.get('known.' + map, []);
}

function nextCard() {
  const map = findMap(game, state.map);
  const known = knownFor(map.name);
  const learning = store.get('learning.' + map.name, []);
  const unknown = map.callouts.filter((c) => !known.includes(c[0]));
  const pool = unknown.length ? unknown : map.callouts;
  const weighted = pool.flatMap((c) => (learning.includes(c[0]) ? [c, c, c] : [c])).filter((c) => !state.card || c[0] !== state.card[0]);
  state.card = weighted[Math.floor(Math.random() * weighted.length)] || pool[0];
  state.flipped = false;
}

function renderModes() {
  document.getElementById('modes').innerHTML = [['cards', 'Callout flashcards'], ['land', 'Where does it land?']]
    .map(([k, label]) => `<button type="button" data-mode="${k}" aria-pressed="${state.mode === k}">${label}</button>`).join('');
}

function renderMaps() {
  document.getElementById('maps').innerHTML = game.maps.map((m) => `<button type="button" class="pill" data-map="${esc(m.name)}" aria-pressed="${m.name === state.map}">${esc(m.name)}</button>`).join('');
}

function renderCards() {
  const map = findMap(game, state.map);
  const known = knownFor(map.name);
  const [name, x, y] = state.card;
  box.innerHTML = `
    <div class="q-map"><img src="${map.minimap}" alt="${esc(map.name)} minimap"><span class="q-dot" style="left:${x * 100}%;top:${y * 100}%"></span>${state.flipped ? `<span class="q-label" style="left:${x * 100}%;top:${y * 100}%">${esc(name)}</span>` : ''}</div>
    <div class="q-side">
      <button type="button" class="card-btn${state.flipped ? ' flipped' : ''}" id="flip">
        <span class="label">${state.flipped ? 'The answer' : 'Tap to see the answer'}</span>
        <strong>${state.flipped ? esc(name) : "What's this spot called?"}</strong>
      </button>
      ${state.flipped ? '<div class="pair"><button type="button" class="btn learning" id="again">Still learning</button><button type="button" class="btn green" id="knew">Knew it</button></div>' : ''}
      <div class="known"><span class="bar"><span style="width:${(known.length / map.callouts.length) * 100}%"></span></span><span class="label">${known.length} of ${map.callouts.length} known</span></div>
      <p class="note">Spots you mark "still learning" come back more often. ${known.length ? '<button type="button" class="pill" id="reset" style="height:28px;margin-left:6px">Start this map again</button>' : ''}</p>
    </div>`;
}

function newLand() {
  const list = lineups.filter((l) => l.map === state.map && l.type === 'Lineup');
  if (!list.length) {
    state.land = null;
    return;
  }
  const l = list[Math.floor(Math.random() * list.length)];
  const map = findMap(game, state.map);
  const decoys = map.callouts.map((c) => [c[1], c[2]]).filter((p) => Math.hypot(p[0] - l.land[0], p[1] - l.land[1]) > 0.1);
  const opts = [l.land];
  while (opts.length < 4 && decoys.length) opts.push(decoys.splice(Math.floor(Math.random() * decoys.length), 1)[0]);
  opts.sort(() => Math.random() - 0.5);
  state.land = { l, opts };
  state.pick = null;
}

function renderLand() {
  const map = findMap(game, state.map);
  if (!state.land) {
    box.innerHTML = `<div class="empty" style="grid-column:1/-1"><strong>No lineups on ${esc(map.name)} yet</strong>This mode uses real lineups, so it opens up as lineups get added. Try flashcards for now.</div>`;
    return;
  }
  const { l, opts } = state.land;
  const agent = findAgent(game, l.agent);
  const done = state.pick !== null;
  const correct = opts.findIndex((p) => p === l.land);
  box.innerHTML = `
    <div class="q-map"><img src="${map.minimap}" alt="">
      ${done ? `<svg viewBox="0 0 100 100"><line x1="${l.stand[0] * 100}" y1="${l.stand[1] * 100}" x2="${l.land[0] * 100}" y2="${l.land[1] * 100}" stroke="#52D88A" stroke-width="0.6" stroke-dasharray="1.5 1.5"/></svg>` : ''}
      <span class="stand-dot" style="left:${l.stand[0] * 100}%;top:${l.stand[1] * 100}%"></span>
      ${opts.map((p, i) => `<button type="button" class="land-opt${done && i === correct ? ' right' : ''}${done && i === state.pick && i !== correct ? ' wrong' : ''}" data-land="${i}" style="left:${p[0] * 100}%;top:${p[1] * 100}%">${'ABCD'[i]}</button>`).join('')}
    </div>
    <div class="q-side">
      <div class="card" style="display:flex;gap:12px;align-items:center"><img class="agent-face" src="${agent ? agent.icon : ''}" alt=""><div><strong>${esc(l.agent)} · ${esc(l.ability)}</strong><p class="note">Thrown from the white dot. ${esc(l.steps ? l.steps[0] : '')}</p></div></div>
      <h2>Where does it land?</h2>
      <p class="feedback">${done ? (state.pick === correct ? 'Right, nice.' : `Not quite, it lands on ${'ABCD'[correct]}.`) : 'Pick A, B, C or D on the map.'}</p>
      ${done ? `<a class="pill" href="/lineup/?id=${encodeURIComponent(l.id)}">Open this lineup</a><button type="button" class="btn" id="next-land">Next lineup</button>` : ''}
    </div>`;
}

function render() {
  renderModes();
  renderMaps();
  if (state.mode === 'cards') renderCards();
  else renderLand();
}

function mark(list, add) {
  const key = list + '.' + state.map;
  const cur = new Set(store.get(key, []));
  if (add) cur.add(state.card[0]); else cur.delete(state.card[0]);
  store.set(key, [...cur]);
}

(async () => {
  [game, lineups] = await Promise.all([loadGame(), loadData('lineups')]);
  nextCard();
  newLand();
  render();
  document.getElementById('modes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    state.mode = b.dataset.mode;
    render();
  });
  document.getElementById('maps').addEventListener('click', (e) => {
    const b = e.target.closest('[data-map]');
    if (!b) return;
    state.map = b.dataset.map;
    state.card = null;
    nextCard();
    newLand();
    render();
  });
  box.addEventListener('click', (e) => {
    if (e.target.closest('#flip')) { state.flipped = !state.flipped; render(); }
    if (e.target.closest('#knew')) { mark('known', true); mark('learning', false); nextCard(); render(); }
    if (e.target.closest('#again')) { mark('learning', true); mark('known', false); nextCard(); render(); }
    if (e.target.closest('#reset')) { store.set('known.' + state.map, []); store.set('learning.' + state.map, []); nextCard(); render(); }
    const lo = e.target.closest('[data-land]');
    if (lo && state.pick === null) { state.pick = +lo.dataset.land; render(); }
    if (e.target.closest('#next-land')) { newLand(); render(); }
  });
})();
