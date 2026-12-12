function clipHtml(clip) {
  if (!clip) return '<div class="none">Clip coming soon</div>';
  const yt = clip.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/);
  if (yt) return `<iframe src="https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&mute=1&loop=1&playlist=${yt[1]}&rel=0&playsinline=1&modestbranding=1" title="Lineup clip" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
  return `<video src="${esc(clip)}" autoplay muted loop playsinline controls></video>`;
}

function stepHtml(title, text, img) {
  return `<div class="step">${img ? `<div class="shot"><img src="${esc(img)}" alt="${esc(title)}" loading="lazy"></div>` : ''}<strong>${title}</strong><p>${esc(text || '')}</p></div>`;
}

(async () => {
  const [game, lineups] = await Promise.all([loadGame(), loadData('lineups')]);
  const id = new URLSearchParams(location.search).get('id');
  const l = lineups.find((x) => x.id === id);
  const box = document.getElementById('lineup');

  if (!l) {
    box.innerHTML = '<div class="empty"><strong>We couldn\'t find that lineup</strong>The link might be old, or it was taken down after a patch broke it.<br><br><a class="btn" href="/lineups/">Browse lineups</a></div>';
    return;
  }

  document.title = `${l.title} · ${l.agent} on ${l.map} · Tricky`;
  const agent = findAgent(game, l.agent);
  const map = findMap(game, l.map);
  const ability = agent && agent.abilities.find((a) => a.name === l.ability);
  const steps = l.steps || [];
  const shots = l.images || {};
  const [sx, sy] = l.stand.map((v) => v * 100);
  const [lx, ly] = l.land.map((v) => v * 100);

  box.innerHTML = `
    <div class="ld-head">
      <img class="agent-face" src="${agent ? agent.icon : ''}" alt="${esc(l.agent)}">
      <div>
        <h1>${esc(l.title)}</h1>
        <div class="lu-meta">${ability ? `<img src="${ability.icon}" alt="">` : ''}${esc(l.agent)} · ${esc(l.ability)} · ${esc(l.type)} · ${esc(l.side)} · ${esc(l.map)}</div>
      </div>
      <div class="actions"><button type="button" class="pill" id="copy">Copy link</button></div>
    </div>
    <div class="ld-grid">
      <div>
        <div class="clip">${clipHtml(l.clip)}</div>
        <div class="steps">
          ${stepHtml('1 · Stand here', steps[0], shots.stand)}
          ${stepHtml('2 · Aim here', steps[1], shots.aim)}
          ${stepHtml('3 · Where it lands', steps[2], shots.land)}
        </div>
      </div>
      <div class="ld-side">
        <div class="ld-map">
          <img src="${map.minimap}" alt="${esc(map.name)} minimap">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <line x1="${sx}" y1="${sy}" x2="${lx}" y2="${ly}" stroke="#F2F3F5" stroke-width="0.5" stroke-dasharray="1.5 1.5"/>
            <circle cx="${sx}" cy="${sy}" r="2" fill="#0B0C0E" stroke="#F2F3F5" stroke-width="0.7"/>
            <circle cx="${lx}" cy="${ly}" r="2.2" fill="#52D88A" stroke="#0B0C0E" stroke-width="0.6"/>
          </svg>
        </div>
        <div class="facts">
          <div class="fact"><span>Throw</span><strong>${esc(l.throw || 'Throw')}</strong></div>
          <div class="fact"><span>Charge</span><strong>${esc(l.charge || '–')}</strong></div>
        </div>
        ${l.by ? `<p class="credit">Submitted by <strong>${esc(l.by)}</strong>${l.added ? ' · ' + esc(l.added) : ''}</p>` : ''}
      </div>
    </div>`;

  document.getElementById('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast('Link copied');
    } catch (e) {
      toast('Couldn\'t copy, use the address bar');
    }
  });
})();
