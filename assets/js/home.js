(async () => {
  const [game, lineups, patch] = await Promise.all([loadGame(), loadData('lineups'), loadData('patch')]);

  const latest = document.getElementById('latest');
  const recent = [...lineups].sort((a, b) => (b.added || '').localeCompare(a.added || '')).slice(0, 6);
  latest.innerHTML = recent.length
    ? recent.map((l) => lineupRow(l, game, patch)).join('')
    : '<div class="empty"><strong>First lineups drop soon</strong>We test every lineup before it goes up, so they are arriving in batches. Check back on Friday.</div>';

  if (patch && patch.patch) {
    const changes = patch.changes || [];
    const isNew = store.get('seenPatch', '') !== patch.patch;
    document.getElementById('patch-label').textContent = isNew ? 'New patch notes' : 'Patch notes';
    document.getElementById('patch-title').textContent = `Patch ${patch.patch}`;
    const agents = [...new Set(changes.filter((c) => c.type === 'agent').map((c) => c.name))];
    document.getElementById('patch-faces').innerHTML = agents.slice(0, 6).map((name) => {
      const a = findAgent(game, name);
      const list = changes.filter((c) => c.type === 'agent' && c.name === name);
      const up = list.some((c) => c.dir === 1), down = list.some((c) => c.dir === -1);
      const cls = up && !down ? 'up' : down && !up ? 'down' : 'mixed';
      return a ? `<span class="pf ${cls}"><img src="${a.icon}" alt="${esc(name)}" title="${esc(name)}"></span>` : '';
    }).join('');
    const count = (type) => new Set(changes.filter((c) => c.type === type).flatMap((c) => type === 'map' ? c.name.split(',').map((m) => m.trim()) : [c.name])).size;
    const bits = [['agent', 'agent'], ['weapon', 'weapon'], ['map', 'map']].map(([t, w]) => {
      const n = count(t);
      return n ? `${n} ${w}${n === 1 ? '' : 's'}` : '';
    }).filter(Boolean);
    document.getElementById('patch-line').textContent = bits.length ? bits.join(', ') + ' changed.' : 'See what changed.';
  }

  const quiz = store.get('quiz', {});
  const line = document.getElementById('quiz-line');
  if (quiz.last === todayKey()) line.textContent = `Done for today: ${quiz.lastScore} points. ${quiz.streak > 1 ? quiz.streak + ' day streak.' : ''}`;
  else if (quiz.streak) line.textContent = `Keep your ${quiz.streak} day streak going.`;
})();
