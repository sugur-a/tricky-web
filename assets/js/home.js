const TIER_COLOURS = { S: '#52D88A', A: '#8EDB6F', B: '#F2C14E', C: '#F0A35E', D: '#E07B5A', F: '#C95A5A' };

(async () => {
  const [game, lineups, meta] = await Promise.all([loadGame(), loadData('lineups'), loadData('meta')]);

  const latest = document.getElementById('latest');
  const recent = [...lineups].sort((a, b) => (b.added || '').localeCompare(a.added || '')).slice(0, 6);
  latest.innerHTML = recent.length
    ? recent.map((l) => lineupRow(l, game)).join('')
    : '<div class="empty"><strong>First lineups drop soon</strong>We test every lineup before it goes up, so they are arriving in batches. Check back on Friday.</div>';

  const top = document.getElementById('meta-top');
  top.innerHTML = ['S', 'A'].map((t) => {
    const faces = meta.tiers.filter((x) => x.tier === t).map((x) => {
      const a = findAgent(game, x.agent);
      return a ? `<img src="${a.icon}" alt="${esc(a.name)}" title="${esc(a.name)}">` : '';
    }).join('');
    return `<div class="meta-row"><span class="tier" style="background:${TIER_COLOURS[t]}">${t}</span><span class="faces">${faces}</span></div>`;
  }).join('');

  const quiz = store.get('quiz', {});
  const line = document.getElementById('quiz-line');
  if (quiz.last === todayKey()) line.textContent = `Done for today: ${quiz.lastScore} points. ${quiz.streak > 1 ? quiz.streak + ' day streak.' : ''}`;
  else if (quiz.streak) line.textContent = `Keep your ${quiz.streak} day streak going.`;
})();
