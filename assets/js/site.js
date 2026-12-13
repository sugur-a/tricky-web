const ICONS = {
  home: 'M4 11l8-7 8 7v9h-5v-6h-6v6H4z',
  lineups: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  meta: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  quiz: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17v.5',
  practice: 'M4 6h16v12H4zM8 10h8M8 14h5',
  crosshairs: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 2v5M12 17v5M2 12h5M17 12h5',
  pro: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z',
  more: 'M5 12h.01M12 12h.01M19 12h.01'
};

const NAV = [
  ['home', 'Home', '/'],
  ['lineups', 'Lineups', '/lineups/'],
  ['meta', 'Meta', '/meta/'],
  ['quiz', 'Quiz', '/quiz/'],
  ['practice', 'Practice', '/practice/'],
  ['crosshairs', 'Crosshairs', '/crosshairs/'],
  ['pro', 'Pro', '/pro/']
];

const TABS = [['home', 'Home', '/'], ['lineups', 'Lineups', '/lineups/'], ['meta', 'Meta', '/meta/'], ['quiz', 'Quiz', '/quiz/'], ['more', 'More', '/more/']];

const LOGO = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 10 L88 32 L88 68 L50 90 L12 68 L12 32 Z" fill="#52D88A"/><path d="M32 32 L68 32 M50 32 L50 72" fill="none" stroke="#0B0C0E" stroke-width="11" stroke-linecap="square"/></svg>';

const DISCLAIMER = "Tricky isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function buildShell() {
  const page = document.body.dataset.page;
  const main = document.querySelector('main');
  const shell = document.createElement('div');
  shell.className = 'shell';

  const side = document.createElement('aside');
  side.className = 'side';
  side.innerHTML = `
    <a class="logo" href="/">${LOGO}tricky</a>
    <nav class="nav" aria-label="Main">
      ${NAV.map(([key, label, href]) => `<a href="${href}"${key === page ? ' aria-current="page"' : ''}>${icon(key)}<span>${label}</span>${key === 'crosshairs' ? '<span class="tag">WEB</span>' : ''}</a>`).join('')}
    </nav>
    <div class="side-foot">
      <a class="side-card" href="/sign-in/">Sign in with Riot<span>Coming soon</span></a>
    </div>`;

  const top = document.createElement('header');
  top.className = 'topbar';
  top.innerHTML = `<a class="logo" href="/">${LOGO}tricky</a><a class="pill" href="/sign-in/">Sign in</a>`;

  const tabs = document.createElement('nav');
  tabs.className = 'tabbar';
  tabs.setAttribute('aria-label', 'Main');
  const morePages = ['practice', 'crosshairs', 'pro', 'more', 'legal', 'signin'];
  tabs.innerHTML = TABS.map(([key, label, href]) => {
    const on = key === page || (key === 'more' && morePages.includes(page));
    return `<a href="${href}"${on ? ' aria-current="page"' : ''}>${icon(key)}${label}</a>`;
  }).join('');

  main.classList.add('main');
  main.insertAdjacentHTML('beforeend', `<footer class="footer"><a href="/legal/">Privacy and terms</a><a href="/legal/#terms">Terms of use</a><a href="mailto:s.ugur.a776@gmail.com">Contact</a><a href="#" id="privacy-choices">Privacy choices</a><p>${DISCLAIMER}</p></footer>`);
  main.parentNode.insertBefore(shell, main);
  shell.append(side, main);
  document.body.prepend(top);
  document.body.append(tabs);
  document.getElementById('privacy-choices').addEventListener('click', (e) => {
    e.preventDefault();
    window.googlefc = window.googlefc || {};
    window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];
    window.googlefc.callbackQueue.push(() => window.googlefc.showRevocationMessage && window.googlefc.showRevocationMessage());
  });
}

let gameCache = null;
async function loadGame() {
  if (!gameCache) gameCache = fetch('/data/game.json').then((r) => r.json());
  return gameCache;
}

async function loadData(name) {
  const r = await fetch(`/api/${name}`);
  return r.json();
}

function toast(text) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 1800);
}

const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('tricky.' + key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem('tricky.' + key, JSON.stringify(value)); } catch (e) { /* storage full or blocked */ }
  }
};

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function seededRandom(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

function findAgent(game, name) {
  return game.agents.find((a) => a.name === name);
}

function findMap(game, name) {
  return game.maps.find((m) => m.name === name);
}

function lineupRow(l, game) {
  const agent = findAgent(game, l.agent);
  const ability = agent && agent.abilities.find((a) => a.name === l.ability);
  return `<a class="lu-row" href="/lineup/?id=${encodeURIComponent(l.id)}">
    <img class="agent-face" src="${agent ? agent.icon : ''}" alt="">
    <span class="lu-text"><span class="lu-title">${esc(l.title)}</span><span class="lu-meta">${ability ? `<img src="${ability.icon}" alt="">` : ''}${esc(l.type)} · ${esc(l.side)} · ${esc(l.map)}</span></span>
  </a>`;
}

buildShell();
