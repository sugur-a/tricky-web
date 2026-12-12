const COLOURS = [['White', '#FFFFFF'], ['Green', '#00FF00'], ['Yellow green', '#7FFF00'], ['Green yellow', '#DFFF00'], ['Yellow', '#FFFF00'], ['Cyan', '#00FFFF'], ['Pink', '#FF00FF'], ['Red', '#FF0000']];
const PRESETS = [
  [{ c: 5, l: 4, o: 2, t: 2, d: false, ol: false }, 'Small cyan plus'],
  [{ c: 1, l: 0, o: 0, t: 3, d: true, ol: true }, 'Green dot'],
  [{ c: 4, l: 3, o: 1, t: 2, d: false, ol: false }, 'Tight yellow'],
  [{ c: 0, l: 6, o: 3, t: 2, d: false, ol: true }, 'White long lines'],
  [{ c: 6, l: 3, o: 2, t: 2, d: true, ol: false }, 'Pink dot and plus']
];
const BGS = ['Haven', 'Lotus', 'Abyss', 'Summit'];

let cur = { ...PRESETS[0][0] };
let game;

function toCode(x) {
  return `0;P;c;${x.c};h;${x.ol ? 1 : 0};${x.d ? 'd;1;' : ''}0t;${x.t};0l;${x.l};0o;${x.o};0a;1;0f;0;1b;0`;
}

function parse(str) {
  if (!/(^|;)P;/.test(str)) return null;
  const num = (re, def) => {
    const m = str.match(re);
    return m ? parseInt(m[1], 10) : def;
  };
  return {
    c: Math.min(7, num(/(?:^|;)c;(\d+)/, 0)),
    l: Math.min(20, num(/0l;(\d+)/, 4)),
    o: Math.min(20, num(/0o;(\d+)/, 2)),
    t: Math.max(1, Math.min(10, num(/0t;(\d+)/, 2))),
    d: /(?:^|;)d;1/.test(str),
    ol: !/(?:^|;)h;0/.test(str)
  };
}

function draw(canvas, x, scale) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const cx = Math.round(w / 2), cy = Math.round(h / 2);
  const t = x.t * scale, L = x.l * scale, g = x.o * scale;
  const rects = [];
  if (L > 0) {
    rects.push([cx - t / 2, cy - g - L, t, L], [cx - t / 2, cy + g, t, L], [cx - g - L, cy - t / 2, L, t], [cx + g, cy - t / 2, L, t]);
  }
  if (x.d) rects.push([cx - t / 2, cy - t / 2, t, t]);
  if (x.ol) {
    ctx.fillStyle = '#000';
    const o = Math.max(1, scale * 0.6);
    rects.forEach(([a, b, c, d]) => ctx.fillRect(a - o, b - o, c + o * 2, d + o * 2));
  }
  ctx.fillStyle = COLOURS[x.c][1];
  rects.forEach(([a, b, c, d]) => ctx.fillRect(a, b, c, d));
}

function syncControls() {
  ['l', 'o', 't'].forEach((k) => {
    document.getElementById(k).value = cur[k];
    document.getElementById(k + '-out').textContent = cur[k];
  });
  document.getElementById('d').checked = cur.d;
  document.getElementById('ol').checked = cur.ol;
  document.getElementById('colours').innerHTML = COLOURS.map(([name, hex], i) =>
    `<button type="button" class="swatch" data-c="${i}" aria-label="${name}" aria-pressed="${i === cur.c}" style="background:${hex}"></button>`).join('');
}

function render() {
  draw(document.getElementById('canvas'), cur, 2.2);
  document.getElementById('code').textContent = toCode(cur);
}

function thumb(x, label, i, kind) {
  return `<button type="button" class="xh-item" data-${kind}="${i}"><canvas width="160" height="80" data-draw="${encodeURIComponent(JSON.stringify(x))}"></canvas>${esc(label)}</button>`;
}

function drawThumbs(root) {
  root.querySelectorAll('canvas[data-draw]').forEach((c) => draw(c, JSON.parse(decodeURIComponent(c.dataset.draw)), 1.4));
}

function renderLists() {
  const presets = document.getElementById('presets');
  presets.innerHTML = PRESETS.map(([x, label], i) => thumb(x, label, i, 'preset')).join('');
  drawThumbs(presets);
  const saved = store.get('crosshairs', []);
  const box = document.getElementById('saved');
  box.innerHTML = saved.length ? saved.map((code, i) => thumb(parse(code), code.slice(0, 22) + '…', i, 'saved')).join('') : '<p class="xh-empty">Save a crosshair to keep it here.</p>';
  drawThumbs(box);
}

function setBg(name) {
  const m = findMap(game, name);
  document.getElementById('bg').src = '/assets/img/maps/' + m.slug + '-splash.webp';
  document.getElementById('bgs').innerHTML = BGS.map((n) => `<button type="button" class="pill" data-bg="${n}" aria-pressed="${n === name}">${n}</button>`).join('');
}

(async () => {
  game = await loadGame();
  setBg('Haven');
  syncControls();
  render();
  renderLists();

  document.getElementById('bgs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bg]');
    if (b) setBg(b.dataset.bg);
  });
  document.getElementById('colours').addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    cur.c = +b.dataset.c;
    syncControls();
    render();
  });
  ['l', 'o', 't'].forEach((k) => document.getElementById(k).addEventListener('input', (e) => {
    cur[k] = +e.target.value;
    document.getElementById(k + '-out').textContent = cur[k];
    render();
  }));
  ['d', 'ol'].forEach((k) => document.getElementById(k).addEventListener('change', (e) => {
    cur[k] = e.target.checked;
    render();
  }));
  document.getElementById('paste').addEventListener('input', (e) => {
    const note = document.getElementById('paste-note');
    const v = e.target.value.trim();
    if (!v) {
      note.textContent = 'Paste a code from a friend, a video or Valorant itself.';
      note.classList.remove('bad');
      return;
    }
    const x = parse(v);
    if (!x) {
      note.textContent = "That doesn't look like a crosshair code.";
      note.classList.add('bad');
      return;
    }
    cur = x;
    note.textContent = 'Loaded. Save it to keep it.';
    note.classList.remove('bad');
    syncControls();
    render();
  });
  document.getElementById('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(toCode(cur));
      toast('Code copied');
    } catch (e) {
      toast("Couldn't copy, select the code instead");
    }
  });
  document.getElementById('save').addEventListener('click', () => {
    const saved = store.get('crosshairs', []);
    const code = toCode(cur);
    if (!saved.includes(code)) saved.unshift(code);
    store.set('crosshairs', saved.slice(0, 24));
    renderLists();
    toast('Saved');
  });
  document.querySelector('.xh-lists').addEventListener('click', (e) => {
    const p = e.target.closest('[data-preset]');
    const s = e.target.closest('[data-saved]');
    if (p) cur = { ...PRESETS[+p.dataset.preset][0] };
    else if (s) cur = parse(store.get('crosshairs', [])[+s.dataset.saved]);
    else return;
    syncControls();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
