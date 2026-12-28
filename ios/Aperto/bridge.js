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
