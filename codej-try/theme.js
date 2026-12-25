// Mode clair ou sombre de Codej Try. Chargé dans <head> : le bon mode est là dès le premier affichage.
(function () {
  'use strict';
  const CLE = 'codej-theme-v1', R = document.documentElement;
  try { if (localStorage.getItem(CLE) === 'sombre') R.dataset.theme = 'sombre'; } catch (e) { /* stockage bloqué */ }
  document.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('theme');
    const dire = () => { b.title = R.dataset.theme ? 'Passer en mode clair' : 'Passer en mode sombre'; b.setAttribute('aria-label', b.title); };
    b.onclick = () => {
      if (R.dataset.theme) delete R.dataset.theme; else R.dataset.theme = 'sombre';
      try { localStorage.setItem(CLE, R.dataset.theme || 'clair'); } catch (e) { /* stockage bloqué */ }
      dire();
    };
    dire();
  });
})();
