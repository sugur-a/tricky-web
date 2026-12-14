const COUNT = 10;
const LIMIT = 20;
const FAST = 4;

let game, patch, questions, q = 0, score = 0, right = 0, picked = null, started = 0, timer = null;
const box = document.getElementById('quiz');

function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function buildQuestions() {
  const rand = seededRandom('quiz-' + todayKey());
  const pool = (patch.pool || []).map((n) => findMap(game, n)).filter(Boolean);
  const maps = pool.length ? pool : game.maps;
  const used = new Set();
  const out = [];
  while (out.length < COUNT) {
    const map = maps[Math.floor(rand() * maps.length)];
    const spot = map.callouts[Math.floor(rand() * map.callouts.length)];
    if (used.has(map.name + spot[0])) continue;
    used.add(map.name + spot[0]);
    const others = map.callouts.filter((c) => c[0] !== spot[0]);
    const opts = [spot[0]];
    while (opts.length < 4) {
      const c = others[Math.floor(rand() * others.length)][0];
      if (!opts.includes(c)) opts.push(c);
    }
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }
    out.push({ map, answer: spot[0], x: spot[1], y: spot[2], opts });
  }
  return out;
}

function points(secs) {
  const speed = secs <= FAST ? 10 : Math.max(0, Math.round(10 * (LIMIT - secs) / (LIMIT - FAST)));
  return 10 + speed;
}

function showQuestion() {
  const item = questions[q];
  picked = null;
  box.innerHTML = `
    <div class="q-map"><img src="${item.map.minimap}" alt="${esc(item.map.name)} minimap"><span class="q-dot" style="left:${item.x * 100}%;top:${item.y * 100}%"></span></div>
    <div class="q-side">
      <div class="q-progress">${questions.map((_, i) => `<span class="${i < q ? 'done' : i === q ? 'now' : ''}"></span>`).join('')}</div>
      <div class="q-line"><span class="label">Question ${q + 1} of ${COUNT} · ${esc(item.map.name)}</span><span class="label" id="pts">${score} pts</span></div>
      <h2>What's this spot called?</h2>
      <div class="timer"><span id="bar"></span></div>
      <div class="options">${item.opts.map((o) => `<button type="button" class="option" data-opt="${esc(o)}">${esc(o)}</button>`).join('')}</div>
      <p class="feedback" id="feedback"></p>
      <button type="button" class="btn" id="next" hidden>${q === COUNT - 1 ? 'See my score' : 'Next spot'}</button>
    </div>`;
  started = performance.now();
  const bar = document.getElementById('bar');
  clearInterval(timer);
  timer = setInterval(() => {
    const secs = (performance.now() - started) / 1000;
    bar.style.transform = `scaleX(${Math.max(0, 1 - secs / LIMIT)})`;
    if (secs >= LIMIT) answer(null);
  }, 100);
}

function answer(choice) {
  if (picked !== null) return;
  clearInterval(timer);
  picked = choice || '';
  const item = questions[q];
  const secs = (performance.now() - started) / 1000;
  const ok = choice === item.answer;
  let gained = 0;
  if (ok) {
    gained = points(secs);
    score += gained;
    right++;
  }
  box.querySelectorAll('.option').forEach((b) => {
    b.disabled = true;
    if (b.dataset.opt === item.answer) b.classList.add('right');
    else if (b.dataset.opt === choice) b.classList.add('wrong');
    else b.classList.add('faded');
  });
  box.querySelector('.q-dot').classList.add(ok ? 'right' : 'wrong');
  document.getElementById('pts').textContent = score + ' pts';
  document.getElementById('feedback').textContent = ok
    ? `Right. +${gained}${gained > 10 ? ' with speed bonus' : ''}.`
    : choice ? `Not quite. It's ${item.answer}.` : `Time's up. It's ${item.answer}.`;
  const next = document.getElementById('next');
  next.hidden = false;
  next.focus();
}

function finish(saved) {
  const data = store.get('quiz', {});
  let bonus = 0;
  if (!saved) {
    const streak = data.last === yesterdayKey() ? (data.streak || 0) + 1 : data.last === todayKey() ? data.streak || 1 : 1;
    bonus = Math.min(20, streak * 2);
    score += bonus;
    Object.assign(data, { last: todayKey(), lastScore: score, lastRight: right, lastBonus: bonus, streak, best: Math.max(data.best || 0, score) });
    store.set('quiz', data);
  } else {
    score = data.lastScore;
    right = data.lastRight || 0;
    bonus = data.lastBonus || 0;
  }
  const verdicts = ['Rough one. Practice helps you learn the spots.', 'Getting there.', 'Not bad at all.', 'Solid. You know your maps.', 'Nearly perfect.', 'Perfect. Callout machine.'];
  const v = verdicts[Math.min(5, Math.floor(right / 2))];
  document.getElementById('streak').textContent = data.streak ? `${data.streak} day streak` : '';
  box.innerHTML = `
    <div class="result">
      <span class="label">${saved ? "Today's quiz done" : 'Your score'}</span>
      <span class="big">${score}</span>
      <p>${v}</p>
      <div class="rows">
        <div><span>Right answers</span><span class="mono">${right} / ${COUNT}</span></div>
        <div><span>Streak bonus</span><span class="mono">+${bonus}</span></div>
        <div><span>Day streak</span><span class="mono">${data.streak || 1}</span></div>
        <div><span>Your best</span><span class="mono">${data.best || score}</span></div>
      </div>
      <div class="buttons"><a class="btn" href="/practice/">Keep going in practice</a><a class="btn ghost" href="/">Back home</a></div>
    </div>
    <div class="q-side">
      <h2>Come back tomorrow</h2>
      <p class="note">A new set of 10 spots unlocks every day at midnight. Play every day to build your streak. Each day adds 2 bonus points, up to 20.</p>
      <p class="note">Weekly leaderboards arrive when you can sign in with your Riot account.</p>
    </div>`;
}

(async () => {
  [game, patch] = await Promise.all([loadGame(), loadData('patch')]);
  const data = store.get('quiz', {});
  if (data.streak && (data.last === todayKey() || data.last === yesterdayKey())) document.getElementById('streak').textContent = `${data.streak} day streak`;
  if (data.last === todayKey()) {
    finish(true);
    return;
  }
  questions = buildQuestions();
  showQuestion();
  box.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-opt]');
    if (opt) answer(opt.dataset.opt);
    if (e.target.closest('#next')) {
      q++;
      if (q < COUNT) showQuestion();
      else finish(false);
    }
  });
})();
