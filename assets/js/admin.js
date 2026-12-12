const root = document.getElementById('admin');
const TYPES = ['Lineup', 'Setup', 'One-way', 'Spot'];
const THROWS = ['Throw', 'Jump throw', 'Run throw', 'Walk throw', 'Crouch throw', 'Run jump throw', 'Place'];
const TIER_KEYS = ['S', 'A', 'B', 'C', 'D', 'F'];
let game, lineups = [], meta, view = 'lineups', mapFilter = '', draft = null, placing = 'stand', busy = false;

async function call(path, options = {}) {
  const res = await fetch(path, { credentials: 'same-origin', ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function upload(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media');
    xhr.setRequestHeader('content-type', file.type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch (e) { /* not json */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data.url);
      else reject(new Error(data.error || 'Upload failed.'));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection.'));
    xhr.send(file);
  });
}

function options(list, current, blank) {
  return (blank !== undefined ? `<option value="">${blank}</option>` : '') +
    list.map((v) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(v)}</option>`).join('');
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

/* ---------- login ---------- */

function showLogin(ready) {
  root.innerHTML = ready
    ? `<form class="login" id="login">
        <span class="label">Admin</span>
        <h1>Log in</h1>
        <label class="field">Password<input type="password" id="pw" autocomplete="current-password" required></label>
        <p class="err" id="err"></p>
        <button class="btn green" type="submit">Log in</button>
      </form>`
    : `<div class="login"><span class="label">Admin</span><h1>Almost there</h1><p class="muted">Add an <strong>ADMIN_PASSWORD</strong> secret to the tricky-web Worker in Cloudflare (Settings › Variables and Secrets), then reload this page.</p></div>`;
  const form = document.getElementById('login');
  if (!form) return;
  document.getElementById('pw').focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await call('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: document.getElementById('pw').value }) });
      start();
    } catch (err) {
      document.getElementById('err').textContent = err.message;
    }
  });
}

/* ---------- shell ---------- */

function frame(inner) {
  root.innerHTML = `
    <div class="admin-top">
      <h1>Admin</h1>
      <div class="right">
        <div class="seg" role="group"><button type="button" data-view="lineups" aria-pressed="${view === 'lineups'}">Lineups</button><button type="button" data-view="tiers" aria-pressed="${view === 'tiers'}">Tier list</button></div>
        <button type="button" class="pill" id="logout">Log out</button>
      </div>
    </div>
    ${inner}`;
}

/* ---------- lineup list ---------- */

function showList() {
  draft = null;
  const list = lineups.filter((l) => !mapFilter || l.map === mapFilter).sort((a, b) => (b.added || '').localeCompare(a.added || ''));
  frame(`
    <div class="admin-bar">
      <button type="button" class="btn green" id="new">New lineup</button>
      <select id="map-filter">${options(game.maps.map((m) => m.name), mapFilter, 'All maps')}</select>
      <span class="label">${list.length} lineup${list.length === 1 ? '' : 's'}</span>
    </div>
    <div class="admin-list">
      ${list.length ? list.map((l) => {
        const a = findAgent(game, l.agent);
        return `<div class="admin-row">
          <img class="agent-face" src="${a ? a.icon : ''}" alt="">
          <span class="lu-text"><span class="lu-title">${esc(l.title)}</span><span class="lu-meta">${esc(l.agent)} · ${esc(l.ability)} · ${esc(l.type)} · ${esc(l.side)} · ${esc(l.map)} · ${esc(l.added || '')}${l.clip ? '' : ' · no clip'}</span></span>
          <span class="acts"><a class="pill" href="/lineup/?id=${encodeURIComponent(l.id)}" target="_blank">View</a><button type="button" class="pill" data-edit="${esc(l.id)}">Edit</button></span>
        </div>`;
      }).join('') : '<div class="empty"><strong>No lineups yet</strong>Click "New lineup" to add your first one.</div>'}
    </div>`);
}

/* ---------- lineup editor ---------- */

function blankLineup() {
  return { id: '', agent: '', ability: '', type: 'Lineup', map: mapFilter || 'Haven', side: 'Attack', title: '', stand: null, land: null, steps: ['', '', ''], throw: 'Throw', charge: '', clip: '', images: { stand: '', aim: '', land: '' }, by: 'sugura', added: todayKey() };
}

function mapSvg() {
  const p = (pt, fill) => pt ? `<circle cx="${pt[0] * 100}" cy="${pt[1] * 100}" r="2.1" fill="${fill}" stroke="#0B0C0E" stroke-width="0.6"/>` : '';
  const line = draft.stand && draft.land ? `<line x1="${draft.stand[0] * 100}" y1="${draft.stand[1] * 100}" x2="${draft.land[0] * 100}" y2="${draft.land[1] * 100}" stroke="#F2F3F5" stroke-width="0.5" stroke-dasharray="1.5 1.5"/>` : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${line}${p(draft.stand, '#F2F3F5')}${p(draft.land, '#52D88A')}</svg>`;
}

function slotHtml(key, label) {
  const url = draft.images[key];
  return `<div class="slot"><span>${label}</span><label class="pic">${url ? `<img src="${esc(url)}" alt="">` : 'Drop, paste or click'}<input type="file" accept="image/png,image/jpeg,image/webp" data-shot="${key}" hidden></label>${url ? `<button type="button" class="x" data-clear-shot="${key}">Remove</button>` : ''}</div>`;
}

function showEditor() {
  const agent = findAgent(game, draft.agent);
  const map = findMap(game, draft.map) || game.maps[0];
  const abilities = agent ? agent.abilities.map((a) => a.name) : [];
  const isVideoFile = draft.clip && draft.clip.startsWith('/media/');
  frame(`
    <div class="admin-bar"><button type="button" class="pill" id="back">‹ All lineups</button><span class="label">${draft.originalId ? 'Editing' : 'New lineup'}</span></div>
    <div class="editor">
      <form class="ed-form" id="ed">
        <div class="two">
          <label class="field">Agent<select data-k="agent">${options(game.agents.map((a) => a.name), draft.agent, 'Pick an agent')}</select></label>
          <label class="field">Ability<select data-k="ability"${agent ? '' : ' disabled'}>${options(abilities, draft.ability, agent ? 'Pick an ability' : 'Pick an agent first')}</select></label>
        </div>
        <div class="three">
          <label class="field">Map<select data-k="map">${options(game.maps.map((m) => m.name), draft.map)}</select></label>
          <label class="field">Type<select data-k="type">${options(TYPES, draft.type)}</select></label>
          <label class="field">Side<select data-k="side">${options(['Attack', 'Defense'], draft.side)}</select></label>
        </div>
        <label class="field">Name<input data-k="title" maxlength="90" placeholder="e.g. From A Long to A Site" value="${esc(draft.title)}"></label>
        <label class="field">Where to stand<textarea data-step="0" maxlength="160" placeholder="e.g. Back corner of A Long, against the box">${esc(draft.steps[0])}</textarea></label>
        <label class="field">Where to aim<textarea data-step="1" maxlength="160" placeholder="e.g. Top of the antenna">${esc(draft.steps[1])}</textarea></label>
        <label class="field">Where it lands<textarea data-step="2" maxlength="160" placeholder="e.g. Default plant, behind the box">${esc(draft.steps[2])}</textarea></label>
        <div class="two">
          <label class="field">Throw<select data-k="throw">${options(THROWS, draft.throw)}</select></label>
          <label class="field">Charge (optional)<input data-k="charge" maxlength="40" placeholder="e.g. 2 bars · 1 bounce" value="${esc(draft.charge)}"></label>
        </div>
        <div class="clip-box">
          <span class="label">Clip</span>
          ${isVideoFile ? `<video src="${esc(draft.clip)}" muted loop autoplay playsinline controls></video>` : ''}
          <div class="two">
            <label class="btn ghost">Upload or drop a clip<input type="file" accept="video/mp4,video/webm" id="clip-file" hidden></label>
            <label class="field" style="margin:0"><input data-k="clip" placeholder="or paste a YouTube link" value="${isVideoFile ? '' : esc(draft.clip)}"></label>
          </div>
          <div class="progress" id="clip-progress" hidden><span></span></div>
          <span class="ed-hint" id="clip-note"></span>
          ${draft.clip ? '<button type="button" class="x" id="clear-clip" style="align-self:flex-start;background:none;border:0;color:var(--orange);cursor:pointer;padding:0;font-size:12px">Remove clip</button>' : ''}
        </div>
        <div class="uploads">${slotHtml('stand', 'Where to stand')}${slotHtml('aim', 'Where to aim')}${slotHtml('land', 'Where it lands')}</div>
        <div class="three">
          <label class="field">Submitted by<input data-k="by" maxlength="40" value="${esc(draft.by)}"></label>
          <label class="field">Date added<input type="date" data-k="added" value="${esc(draft.added)}"></label>
          <label class="field">Link name<input data-k="id" maxlength="80" placeholder="made from the name" value="${esc(draft.id)}"></label>
        </div>
        <p class="err" id="err"></p>
        <div class="save-bar">
          <button type="submit" class="btn green" id="save">Save and publish</button>
          <button type="button" class="btn ghost" id="cancel">Cancel</button>
          <span class="spacer"></span>
          ${draft.originalId ? '<button type="button" class="btn danger" id="delete">Delete</button>' : ''}
        </div>
      </form>
      <div class="ed-side">
        <div class="seg" role="group"><button type="button" data-place="stand" aria-pressed="${placing === 'stand'}">Place: stand</button><button type="button" data-place="land" aria-pressed="${placing === 'land'}">Place: lands</button></div>
        <div class="ed-map" id="ed-map"><img src="${map.minimap}" alt="">${mapSvg()}</div>
        <p class="ed-hint">${!draft.stand ? 'Click where you stand (white dot).' : !draft.land ? 'Now click where it lands (green dot).' : 'Both set. Pick a dot above and click again to move it.'}</p>
      </div>
    </div>`);
}

function readForm() {
  const form = document.getElementById('ed');
  if (!form) return;
  form.querySelectorAll('[data-k]').forEach((el) => {
    if (el.dataset.k === 'clip' && draft.clip.startsWith('/media/') && !el.value) return;
    draft[el.dataset.k] = el.value;
  });
  form.querySelectorAll('[data-step]').forEach((el) => { draft.steps[+el.dataset.step] = el.value; });
}

async function saveDraft() {
  readForm();
  const err = document.getElementById('err');
  if (!draft.id) draft.id = slug(`${draft.agent} ${draft.map} ${draft.title}`);
  busy = true;
  document.getElementById('save').disabled = true;
  try {
    const { lineup } = await call('/api/lineups', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft) });
    const at = lineups.findIndex((x) => x.id === (draft.originalId || lineup.id));
    if (at === -1) lineups.push(lineup); else lineups[at] = lineup;
    toast('Saved. It\'s live.');
    showList();
  } catch (e) {
    err.textContent = e.message;
    document.getElementById('save').disabled = false;
  }
  busy = false;
}

/* ---------- tier list ---------- */

function showTiers() {
  const mapNames = game.maps.map((m) => m.name);
  frame(`
    <div class="three">
      <label class="field">Patch<input data-m="patch" placeholder="e.g. 12.01" value="${esc(meta.patch || '')}"></label>
      <label class="field">Updated<input type="date" data-m="updated" value="${esc(meta.updated || '')}"></label>
      <div class="field">New patch?<button type="button" class="btn ghost" id="roll" style="height:42px">Copy tiers into "last patch"</button></div>
    </div>
    <label class="field" style="margin-top:12px">Your take on the patch (one or two lines)<textarea data-m="take" maxlength="300">${esc(meta.take || '')}</textarea></label>
    <div class="section"><h2>Maps in rotation (used by the daily quiz)</h2><div class="chips" id="pool">${mapNames.map((n) => `<button type="button" class="pill" data-pool="${esc(n)}" aria-pressed="${(meta.pool || []).includes(n)}">${esc(n)}</button>`).join('')}</div></div>
    <div class="section"><h2>Patch changes</h2><div id="changes">${(meta.changes || []).map((c, i) => `
      <div class="change-line" data-i="${i}"><input data-k="group" placeholder="Agent, weapon or map" value="${esc(c.group)}"><select data-k="tag">${options(['Buff', 'Nerf', 'Change'], c.tag)}</select><input data-k="text" placeholder="What changed" value="${esc(c.text)}"><button type="button" data-rm="${i}" aria-label="Remove">×</button></div>`).join('')}</div>
      <button type="button" class="pill" id="add-change">Add a change</button></div>
    <div class="section"><h2>Agents</h2>
      <div class="tier-table">
        <div class="tier-line tier-head"><span></span><span>Agent</span><span>Now</span><span>Last</span><span class="maps">Best maps</span><span class="why">Why</span></div>
        ${meta.tiers.map((t, i) => {
          const a = findAgent(game, t.agent);
          return `<div class="tier-line" data-t="${i}">
            <img src="${a ? a.icon : ''}" alt=""><span>${esc(t.agent)}</span>
            <select data-k="tier">${options(TIER_KEYS, t.tier)}</select>
            <select data-k="last">${options(TIER_KEYS, t.last, '–')}</select>
            <span class="maps">${mapNames.map((n) => `<button type="button" data-map="${esc(n)}" aria-pressed="${(t.maps || []).includes(n)}">${esc(n)}</button>`).join('')}</span>
            <input class="why" data-k="why" maxlength="200" placeholder="Why they're here" value="${esc(t.why || '')}">
          </div>`;
        }).join('')}
      </div>
    </div>
    <div class="sticky-save"><button type="button" class="btn green" id="save-meta">Save and publish</button><span class="err" id="err"></span></div>`);
}

function readTiers() {
  document.querySelectorAll('[data-m]').forEach((el) => { meta[el.dataset.m] = el.value; });
  meta.changes = [...document.querySelectorAll('.change-line')].map((row) => ({
    group: row.querySelector('[data-k="group"]').value.trim(),
    tag: row.querySelector('[data-k="tag"]').value,
    text: row.querySelector('[data-k="text"]').value.trim()
  }));
  document.querySelectorAll('[data-t]').forEach((row) => {
    const t = meta.tiers[+row.dataset.t];
    t.tier = row.querySelector('[data-k="tier"]').value;
    t.last = row.querySelector('[data-k="last"]').value;
    t.why = row.querySelector('[data-k="why"]').value.trim();
  });
}

/* ---------- events ---------- */

root.addEventListener('click', async (e) => {
  const t = e.target;
  const viewBtn = t.closest('[data-view]');
  if (viewBtn) {
    if (view === 'tiers') readTiers();
    view = viewBtn.dataset.view;
    view === 'lineups' ? showList() : showTiers();
    return;
  }
  if (t.closest('#logout')) {
    await call('/api/logout', { method: 'POST' }).catch(() => {});
    showLogin(true);
    return;
  }

  // list
  if (t.closest('#new')) { draft = blankLineup(); placing = 'stand'; showEditor(); return; }
  const edit = t.closest('[data-edit]');
  if (edit) {
    const l = lineups.find((x) => x.id === edit.dataset.edit);
    draft = JSON.parse(JSON.stringify({ ...blankLineup(), ...l, originalId: l.id }));
    draft.images = { stand: '', aim: '', land: '', ...(l.images || {}) };
    placing = 'stand';
    showEditor();
    return;
  }

  // editor
  if (t.closest('#back') || t.closest('#cancel')) { showList(); return; }
  const place = t.closest('[data-place]');
  if (place) { readForm(); placing = place.dataset.place; showEditor(); return; }
  if (t.closest('#ed-map')) {
    readForm();
    const r = t.closest('#ed-map').getBoundingClientRect();
    const pt = [+((e.clientX - r.left) / r.width).toFixed(3), +((e.clientY - r.top) / r.height).toFixed(3)];
    draft[placing] = pt;
    if (placing === 'stand' && !draft.land) placing = 'land';
    showEditor();
    return;
  }
  const clearShot = t.closest('[data-clear-shot]');
  if (clearShot) { readForm(); draft.images[clearShot.dataset.clearShot] = ''; showEditor(); return; }
  if (t.closest('#clear-clip')) { readForm(); draft.clip = ''; showEditor(); return; }
  if (t.closest('#delete')) {
    if (!confirm(`Delete "${draft.title}"? This can't be undone.`)) return;
    try {
      await call('/api/lineups/' + encodeURIComponent(draft.originalId), { method: 'DELETE' });
      lineups = lineups.filter((x) => x.id !== draft.originalId);
      toast('Deleted');
      showList();
    } catch (err) {
      document.getElementById('err').textContent = err.message;
    }
    return;
  }

  // tiers
  const pool = t.closest('[data-pool]');
  if (pool) {
    const n = pool.dataset.pool;
    meta.pool = (meta.pool || []).includes(n) ? meta.pool.filter((x) => x !== n) : [...(meta.pool || []), n];
    pool.setAttribute('aria-pressed', String(meta.pool.includes(n)));
    return;
  }
  const mapBtn = t.closest('.tier-line [data-map]');
  if (mapBtn) {
    const tier = meta.tiers[+mapBtn.closest('[data-t]').dataset.t];
    const n = mapBtn.dataset.map;
    tier.maps = (tier.maps || []).includes(n) ? tier.maps.filter((x) => x !== n) : [...(tier.maps || []), n].slice(-3);
    readTiers();
    showTiers();
    return;
  }
  if (t.closest('#add-change')) { readTiers(); meta.changes.push({ group: '', tag: 'Buff', text: '' }); showTiers(); return; }
  const rm = t.closest('[data-rm]');
  if (rm) { readTiers(); meta.changes.splice(+rm.dataset.rm, 1); showTiers(); return; }
  if (t.closest('#roll')) {
    if (!confirm('Copy every agent\'s current tier into "last patch"? Do this when a new patch starts, before you move anyone.')) return;
    readTiers();
    meta.tiers.forEach((x) => { x.last = x.tier; });
    showTiers();
    return;
  }
  if (t.closest('#save-meta')) {
    readTiers();
    meta.changes = meta.changes.filter((c) => c.group || c.text);
    const order = (x) => TIER_KEYS.indexOf(x.tier);
    meta.tiers.sort((a, b) => order(a) - order(b) || a.agent.localeCompare(b.agent));
    try {
      await call('/api/meta', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(meta) });
      toast('Tier list saved. It\'s live.');
      showTiers();
    } catch (err) {
      document.getElementById('err').textContent = err.message;
    }
  }
});

root.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'map-filter') { mapFilter = t.value; showList(); return; }
  if (!draft) return;
  if (t.dataset.k === 'agent') { readForm(); draft.ability = ''; showEditor(); return; }
  if (t.dataset.k === 'map') { readForm(); showEditor(); return; }
  if (t.id === 'clip-file' && t.files[0]) { addClip(t.files[0]); return; }
  if (t.dataset.shot && t.files[0]) addShot(t.dataset.shot, t.files[0]);
});

const SHRINK_OVER = 20 * 1024 * 1024;
const UPLOAD_LIMIT = 24 * 1024 * 1024;

function pickRecorderType() {
  const types = ['video/mp4;codecs=avc1.4d002a', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
}

// Re-records the clip at a sensible size by playing it into a canvas.
// Runs in real time, so a 13 second clip takes about 13 seconds.
function shrinkClip(file, onProgress, bitrateFor) {
  return new Promise((resolve, reject) => {
    const type = pickRecorderType();
    if (!type) return reject(new Error("This browser can't shrink clips. Try Chrome or Edge, or export a smaller clip from Medal."));
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.src = URL.createObjectURL(file);
    video.onerror = () => reject(new Error("Couldn't read that video."));
    video.onloadedmetadata = () => {
      const scale = Math.min(1, 1080 / video.videoHeight);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((video.videoWidth * scale) / 2) * 2;
      canvas.height = Math.round((video.videoHeight * scale) / 2) * 2;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrateFor(video.duration) });
      const chunks = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        URL.revokeObjectURL(video.src);
        const base = type.split(';')[0];
        resolve(new File(chunks, 'clip.' + (base === 'video/mp4' ? 'mp4' : 'webm'), { type: base }));
      };
      let running = true;
      const draw = () => {
        if (!running) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        onProgress(video.currentTime / video.duration);
        if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(draw);
        else requestAnimationFrame(draw);
      };
      video.onended = () => {
        running = false;
        setTimeout(() => recorder.stop(), 150);
      };
      recorder.start(1000);
      video.play().then(draw).catch(() => reject(new Error("Couldn't play that video to shrink it.")));
    };
  });
}

async function addClip(file) {
  if (!file.type.startsWith('video/')) return;
  readForm();
  const bar = document.getElementById('clip-progress');
  const note = document.getElementById('clip-note');
  bar.hidden = false;
  try {
    if (file.size > SHRINK_OVER || !['video/mp4', 'video/webm'].includes(file.type)) {
      // Aim for about 21 MB so there's room under the 24 MB limit, capped at 16 Mbps.
      let squeeze = 1;
      const original = file;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const label = attempt === 1 ? 'Shrinking clip' : 'Still too big, trying again';
        file = await shrinkClip(original, (p) => {
          bar.firstElementChild.style.width = p * 100 + '%';
          note.textContent = `${label}… ${Math.round(p * 100)}%. Keep this tab open.`;
        }, (secs) => Math.min(16000000, Math.floor(((21 * 1048576 * 8) / Math.max(secs, 1)) * squeeze)));
        if (file.size <= UPLOAD_LIMIT) break;
        squeeze *= 0.75;
      }
      if (file.size > UPLOAD_LIMIT) throw new Error('That clip is too long to fit. Trim it to about 15 seconds, or use an Unlisted YouTube link.');
    }
    note.textContent = `Uploading ${(file.size / 1048576).toFixed(1)} MB…`;
    bar.firstElementChild.style.width = '0';
    draft.clip = await upload(file, (p) => { bar.firstElementChild.style.width = p * 100 + '%'; });
    showEditor();
  } catch (err) {
    bar.hidden = true;
    note.textContent = '';
    document.getElementById('err').textContent = err.message;
  }
}

async function addShot(key, file) {
  if (!file.type.startsWith('image/')) return;
  readForm();
  key = key || ['stand', 'aim', 'land'].find((k) => !draft.images[k]);
  if (!key) {
    document.getElementById('err').textContent = 'All 3 screenshot boxes are full. Remove one first, or drop onto the box you want to replace.';
    return;
  }
  const pic = document.querySelector(`[data-shot="${key}"]`).closest('.pic');
  pic.firstChild.textContent = 'Uploading…';
  try {
    draft.images[key] = await upload(file);
    showEditor();
  } catch (err) {
    document.getElementById('err').textContent = err.message;
  }
}

function dropFiles(files, target) {
  const list = [...files];
  const slot = target && target.closest('.slot');
  const shotKey = slot ? slot.querySelector('[data-shot]').dataset.shot : '';
  const video = list.find((f) => f.type.startsWith('video/'));
  if (video) addClip(video);
  list.filter((f) => f.type.startsWith('image/')).slice(0, 3).reduce((chain, f, i) => chain.then(() => addShot(i === 0 ? shotKey : '', f)), Promise.resolve());
}

root.addEventListener('dragover', (e) => {
  if (!draft || !e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  document.querySelectorAll('.drop-on').forEach((el) => el.classList.remove('drop-on'));
  const zone = e.target.closest('.pic') || e.target.closest('.clip-box') || document.getElementById('ed');
  if (zone) zone.classList.add('drop-on');
});

root.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget || !root.contains(e.relatedTarget)) document.querySelectorAll('.drop-on').forEach((el) => el.classList.remove('drop-on'));
});

root.addEventListener('drop', (e) => {
  if (!draft) return;
  e.preventDefault();
  document.querySelectorAll('.drop-on').forEach((el) => el.classList.remove('drop-on'));
  dropFiles(e.dataTransfer.files, e.target);
});

document.addEventListener('paste', (e) => {
  if (!draft || !e.clipboardData) return;
  const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
  if (!files.length) return;
  e.preventDefault();
  dropFiles(files, null);
});

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

root.addEventListener('submit', (e) => {
  if (e.target.id === 'ed') {
    e.preventDefault();
    if (!busy) saveDraft();
  }
});

window.addEventListener('beforeunload', (e) => {
  if (draft) e.preventDefault();
});

async function start() {
  const me = await call('/api/me').catch(() => ({}));
  if (!me.admin) {
    showLogin(me.ready);
    return;
  }
  [game, lineups, meta] = await Promise.all([loadGame(), loadData('lineups'), loadData('meta')]);
  view === 'lineups' ? showList() : showTiers();
}

start();
