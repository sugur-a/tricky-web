const TIERS = ['S', 'A', 'B', 'C', 'D', 'F'];
const COLOURS = { S: '#52D88A', A: '#8EDB6F', B: '#F2C14E', C: '#F0A35E', D: '#E07B5A', F: '#C95A5A' };
let game, meta, selected;

function moveOf(x) {
  if (!x.last) return '';
  const d = TIERS.indexOf(x.last) - TIERS.indexOf(x.tier);
  if (d > 0) return '<span class="move up" aria-label="moved up">▲</span>';
  if (d < 0) return '<span class="move down" aria-label="moved down">▼</span>';
  return '';
}

function renderTiers() {
  document.getElementById('tiers').innerHTML = TIERS.map((t) => {
    const list = meta.tiers.filter((x) => x.tier === t);
    const tiles = list.map((x) => {
      const a = findAgent(game, x.agent);
      if (!a) return '';
      return `<button type="button" class="agent-tile" data-agent="${esc(a.name)}" aria-pressed="${a.name === selected}"><img src="${a.icon}" alt="">${moveOf(x)}<span>${esc(a.name)}</span></button>`;
    }).join('');
    return `<div class="tier-row"><span class="tier-badge" style="background:${COLOURS[t]}">${t}</span><div class="tier-agents">${tiles || '<span class="tier-empty">Nobody</span>'}</div></div>`;
  }).join('');
}

function renderPanel() {
  const x = meta.tiers.find((t) => t.agent === selected);
  const a = findAgent(game, selected);
  if (!x || !a) return;
  const was = x.last && x.last !== x.tier ? ` · was ${x.last}` : '';
  const maps = (x.maps || []).map((name) => {
    const m = findMap(game, name);
    return m ? `<a href="/lineups/?map=${encodeURIComponent(m.name)}&agent=${encodeURIComponent(a.name)}"><img src="${m.splash}" alt=""><span>${esc(m.name)}</span></a>` : '';
  }).join('');
  document.getElementById('panel').innerHTML = `
    <div class="panel-head"><img src="${a.icon}" alt=""><div><strong>${esc(a.name)}</strong><span>${esc(a.role)} · ${x.tier} tier${was}</span></div></div>
    ${x.why ? `<p class="why">${esc(x.why)}</p>` : ''}
    ${maps ? `<span class="label">Best maps right now</span><div class="best-maps">${maps}</div>` : ''}
    <a class="pill" href="/lineups/?agent=${encodeURIComponent(a.name)}">${esc(a.name)} lineups</a>`;
}

function renderChanges() {
  if (!meta.changes || !meta.changes.length) return;
  document.getElementById('changes').hidden = false;
  document.getElementById('change-list').innerHTML = meta.changes.map((c) =>
    `<div class="change"><span class="tag ${esc((c.tag || '').toLowerCase())}">${esc((c.tag || '').toUpperCase())}</span><p><strong>${esc(c.group)}</strong>${esc(c.text)}</p></div>`
  ).join('');
}

(async () => {
  [game, meta] = await Promise.all([loadGame(), loadData('meta')]);
  selected = (meta.tiers[0] || {}).agent;
  if (meta.patch) document.getElementById('patch-line').textContent = `Patch ${meta.patch}${meta.updated ? ' · updated ' + meta.updated : ''}. Arrows show changes since last patch.`;
  if (meta.take) {
    const take = document.getElementById('take');
    take.textContent = meta.take;
    take.hidden = false;
  }
  renderTiers();
  renderPanel();
  renderChanges();
  document.getElementById('tiers').addEventListener('click', (e) => {
    const b = e.target.closest('[data-agent]');
    if (!b) return;
    selected = b.dataset.agent;
    renderTiers();
    renderPanel();
    if (window.innerWidth < 1000) document.getElementById('panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
})();
