/* Eseguito prima della pagina: sostituisce le funzioni del browser con quelle dell'iPhone (Bridge.swift) */
(() => {
  const send = message => window.webkit.messageHandlers.aperto.postMessage(message);
  const tell = message => { send(message).catch(() => {}); };

  window.apertoApp = { openSettings: () => tell({ type: 'settings' }), saveFavorites: places => tell({ type: 'favorites', places }) };
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    getCurrentPosition(ok, fail, options) {
      send({ type: 'location', precise: !!(options && options.enableHighAccuracy) }).then(coords => ok({ coords, timestamp: Date.now() }), e => { if (fail) fail({ code: String(e).includes('permesso negato') ? 1 : 2, message: String(e) }); });
    },
  } });
  Object.defineProperty(navigator, 'share', { configurable: true, value: ({ text, url }) => send({ type: 'share', text, url }) });

  document.addEventListener('DOMContentLoaded', () => {
    document.addEventListener('click', e => { if (e.target.closest('.fav-btn, #detail-fav, .tab')) tell({ type: 'tap' }); }, true);

    // la barra in basso è quella di iOS: si copia da quella della pagina, che resta nascosta e funziona come prima
    const page = document.documentElement, tabBar = document.querySelector('.tab-bar'), tabs = [...tabBar.querySelectorAll('.tab')];
    const covers = ['onboarding', 'filter-overlay'].map(id => document.getElementById(id));
    let sent = '';
    const copyTabs = () => {
      const state = {
        type: 'tabs', titles: tabs.map(b => b.querySelector('[data-t]').textContent), selected: tabs.findIndex(b => b.classList.contains('active')),
        badge: document.getElementById('fav-badge').textContent, hidden: covers.some(c => !c.classList.contains('hidden')),
        dark: page.dataset.theme === 'dark', color: getComputedStyle(page).getPropertyValue('--brand').trim(),
      };
      if (state.titles.some(x => !x) || JSON.stringify(state) === sent) return;
      sent = JSON.stringify(state);
      send(state).then(height => { page.style.setProperty('--tab-h', `${height}px`); page.classList.add('native-tabs'); }, () => {});
    };
    const tabWatcher = new MutationObserver(copyTabs);
    tabWatcher.observe(tabBar, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    tabWatcher.observe(page, { attributes: true, attributeFilter: ['data-theme', 'data-color', 'lang'] });
    covers.forEach(c => tabWatcher.observe(c, { attributes: true, attributeFilter: ['class'] }));
    copyTabs();

    // ora e batteria in bianco quando sotto c'è il colore pieno o il tema scuro
    const root = document.documentElement, onboarding = document.getElementById('onboarding');
    const near = document.getElementById('screen-vicino'), bar = document.getElementById('cat-bar');
    let last = null;
    const update = () => {
      const light = root.dataset.theme === 'dark' || !onboarding.classList.contains('hidden')
        || (near.classList.contains('active') && !bar.classList.contains('stuck'));
      if (light !== last) { last = light; tell({ type: 'statusBar', light }); }
    };
    const observer = new MutationObserver(update);
    [root, onboarding, near, bar].forEach(el => observer.observe(el, { attributes: true, attributeFilter: ['class', 'data-theme'] }));
    update();
  });
})();
