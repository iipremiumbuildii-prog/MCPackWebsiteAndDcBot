/* Cloudflare Turnstile helper. Does nothing (and shows nothing) until the Worker has TURNSTILE_SITEKEY +
   TURNSTILE_SECRET set; then SGTurnstile.mount(box) draws the verification box and returns its token. */
(() => {
  'use strict';
  let cfg = null, scriptP = null;

  function config() {
    if (!cfg) cfg = fetch('/api/config', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({}));
    return cfg;
  }
  function loadScript() {
    if (window.turnstile) return Promise.resolve();
    if (!scriptP) {
      scriptP = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.async = true; s.defer = true;
        s.onload = resolve; s.onerror = () => reject(new Error('turnstile script blocked'));
        document.head.appendChild(s);
      });
    }
    return scriptP;
  }

  const off = { enabled: false, token: () => '', reset() {} };

  window.SGTurnstile = {
    // -> { enabled, token(), reset() }
    async mount(box) {
      try {
        const c = await config();
        if (!c.turnstileSiteKey || !box) return off;
        await loadScript();
        let token = '';
        const id = window.turnstile.render(box, {
          sitekey: c.turnstileSiteKey,
          callback: (t) => { token = t; },
          'expired-callback': () => { token = ''; },
          'error-callback': () => { token = ''; },
        });
        return { enabled: true, token: () => token, reset() { token = ''; try { window.turnstile.reset(id); } catch (e) { /* ignore */ } } };
      } catch (e) { return off; }
    },
  };
})();
