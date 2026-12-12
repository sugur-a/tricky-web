function showTab(name) {
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
  document.getElementById('privacy').hidden = name !== 'privacy';
  document.getElementById('terms').hidden = name !== 'terms';
}

document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  showTab(b.dataset.tab);
  history.replaceState(null, '', '#' + b.dataset.tab);
}));
showTab(location.hash === '#terms' ? 'terms' : 'privacy');
window.addEventListener('hashchange', () => showTab(location.hash === '#terms' ? 'terms' : 'privacy'));
