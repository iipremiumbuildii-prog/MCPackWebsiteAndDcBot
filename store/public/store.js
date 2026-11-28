(() => {
  'use strict';
  const modal = document.getElementById('modal');
  const card = document.getElementById('modal-card');
  const account = document.getElementById('account');
  const toastEl = document.getElementById('toast');

  let me = null;       // latest /api/me response
  let busy = false;

  // Tiny DOM builder. Everything goes in via textContent, so a typed name can never inject HTML.
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  async function api(url, body) {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, data });
    return data;
  }

  const safe = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
    get pending() { try { return sessionStorage.getItem('sg_pending'); } catch { return null; } },
    set pending(v) { try { v ? sessionStorage.setItem('sg_pending', v) : sessionStorage.removeItem('sg_pending'); } catch { /* ignore */ } },
  };

  let toastTimer;
  function toast(msg, ms = 4500) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
  }

  /* -------------------------------- modal --------------------------------- */
  function openModal(...nodes) {
    card.replaceChildren(h('button', { class: 'mclose', 'aria-label': 'Close', onclick: closeModal }, '×'), ...nodes);
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    modal.hidden = true; card.replaceChildren(); document.body.style.overflow = '';
  }
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

  const logout = async () => { safe.pending = null; try { await api('/auth/logout', {}); } catch { /* ignore */ } location.href = '/'; };
  async function clearRecipient() {
    try { await api('/api/recipient/clear', {}); } catch { /* ignore */ }
    await load(true);
  }

  /* ------------------------------ skin render ----------------------------- */
  // Draws the front of the character straight from the skin texture (no third-party renderer).
  async function drawSkin(canvas, url, slim) {
    const img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
    const k = img.width / 64;               // handles 64x64, 128x128, ...
    const modern = img.height >= img.width; // legacy 64x32 skins have no separate left limbs
    const S = 8, aw = slim ? 3 : 4;
    canvas.width = 16 * S; canvas.height = 32 * S;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const part = (sx, sy, w, hh, dx, dy) => ctx.drawImage(img, sx * k, sy * k, w * k, hh * k, dx * S, dy * S, w * S, hh * S);
    part(8, 8, 8, 8, 4, 0);                                   // head
    part(20, 20, 8, 12, 4, 8);                                // body
    part(44, 20, aw, 12, 4 - aw, 8);                          // right arm
    part(4, 20, 4, 12, 4, 20);                                // right leg
    part(modern ? 36 : 44, modern ? 52 : 20, aw, 12, 12, 8);  // left arm
    part(modern ? 20 : 4, modern ? 52 : 20, 4, 12, 8, 20);    // left leg
    part(40, 8, 8, 8, 4, 0);                                  // hat
    if (modern) {
      part(20, 36, 8, 12, 4, 8); part(44, 36, aw, 12, 4 - aw, 8); part(4, 36, 4, 12, 4, 20);
      part(52, 52, aw, 12, 12, 8); part(4, 52, 4, 12, 8, 20);
    }
  }

  /* --------------------------------- views -------------------------------- */
  // The popup shown as soon as someone visits: Minecraft username + Discord username.
  function viewEntry() {
    const dc = h('input', { class: 'nameinput', id: 'f-dc', type: 'text', maxlength: '64', value: safe.get('sg_dc'),
      placeholder: 'e.g. yourname', autocomplete: 'off', spellcheck: 'false' });
    const msg = h('p', { class: 'formerr', role: 'alert' });
    const tsBox = h('div', { class: 'tsbox' });
    const tsP = window.SGTurnstile ? window.SGTurnstile.mount(tsBox) : Promise.resolve({ enabled: false, token: () => '', reset() {} });

    const go = async () => {
      const discord = dc.value.trim();
      if (!discord) { msg.textContent = 'Enter your Discord username.'; return; }
      const ts = await tsP;
      if (ts.enabled && !ts.token()) { msg.textContent = 'Please wait for the verification box to finish, then try again.'; return; }
      goBtn.disabled = true; msg.textContent = '';
      try {
        await api('/api/verify', { discord, turnstile: ts.token() });
        safe.set('sg_dc', discord);
        await load(true);
      } catch (err) {
        msg.replaceChildren(err.message, err.data?.inviteUrl
          ? h('span', {}, ' ', h('a', { href: err.data.inviteUrl, target: '_blank', rel: 'noopener' }, 'Join the server')) : null);
        goBtn.disabled = false;
        ts.reset();
      }
    };
    const goBtn = h('button', { class: 'btn shop', onclick: go }, 'Continue');
    for (const input of [dc]) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });

    openModal(
      h('h2', {}, 'Welcome to Premium Skygen'),
      h('p', {}, 'Enter your Discord username so we can find your linked Minecraft account.'),
      h('label', { class: 'lbl', for: 'f-dc' }, 'Discord username'), dc,
      h('div', { class: 'note' },
        h('b', {}, 'Important: '),
        'your Discord must be connected to your Minecraft account. On Discord, type ', h('b', {}, '/connect'),
        ' in the bot-commands channel, then type ', h('b', {}, '/link CODE'), ' in Minecraft.'),
      tsBox,
      msg,
      h('div', { class: 'actions' }, goBtn),
      h('p', {}, h('button', { class: 'btn link', onclick: closeModal }, 'Maybe later')),
    );
    dc.focus();
  }

  function viewConfirm() {
    const canvas = h('canvas', { class: 'skin', width: 128, height: 256, 'aria-label': `Skin of ${me.minecraft.gamertag}` });
    const confirmBtn = h('button', { class: 'btn shop', onclick: async (e) => {
      e.target.disabled = true;
      try {
        await api('/api/confirm', { uuid: me.minecraft.uuid });
        await load(false);
        const ref = safe.pending;
        if (me.stage === 'shop' && ref) startCheckout(ref);
        else { closeModal(); toast('Verified! Pick something from the shop.'); }
      } catch (err) { toast(err.message); e.target.disabled = false; }
    } }, 'Confirm & Continue');

    openModal(
      h('h2', {}, 'Is this your character?'),
      me.skin ? canvas : h('p', {}, 'No skin preview yet. Check that the name below is yours.'),
      h('div', { class: 'gamertag' }, me.minecraft.gamertag),
      h('p', {}, `Linked to Discord user ${me.discord.name}`),
      h('div', { class: 'actions' }, confirmBtn, h('button', { class: 'btn ghost', onclick: clearRecipient }, 'Not me')),
    );
    confirmBtn.focus();
    if (me.skin) {
      drawSkin(canvas, me.skin.url, me.skin.slim).catch(() => canvas.replaceWith(h('p', {}, 'Could not load the skin preview.')));
    }
  }

  const VIEWS = { entry: viewEntry, confirm: viewConfirm };

  /* ----------------------------- state + account --------------------------- */
  function renderAccount() {
    if (!me || me.stage !== 'shop') {
      account.replaceChildren(h('button', { class: 'btn link', onclick: () => (VIEWS[me?.stage] || viewEntry)() }, 'Enter your details'));
      return;
    }
    account.replaceChildren(
      h('span', {}, `Buying for ${me.minecraft.gamertag}`),
      h('button', { class: 'btn link', onclick: clearRecipient }, 'Change'),
      h('button', { class: 'btn link', onclick: logout }, 'Log out'),
    );
  }

  async function load(showModal) {
    try { me = await api('/api/me'); }
    catch (err) {
      console.error('/api/me failed', err);
      toast(err.status === 503 ? 'The store is not configured yet (a setting or secret is missing). Check the Worker logs.'
        : err.status ? `The shop server answered with an error (${err.status}). Check the Worker logs.`
        : 'Could not reach the shop server. Check your connection and try again.', 8000);
      return null;
    }
    renderAccount();
    document.dispatchEvent(new CustomEvent('sg:me'));
    if (me.stage === 'shop') closeModal();
    else if (showModal) (VIEWS[me.stage] || viewEntry)();
    return me;
  }

  /* -------------------------------- checkout ------------------------------- */
  async function startCheckout(ref) {
    if (busy) return;
    busy = true;
    try {
      let code = ''; try { code = sessionStorage.getItem('sg_code') || ''; } catch (e) { /* ignore */ }
      const { url } = await api('/api/checkout', { packageId: ref, code });
      safe.pending = null;
      location.href = url; // Stripe-hosted Checkout
    } catch (err) {
      busy = false;
      toast(err.message);
      if (err.data && err.data.codeProblem) { try { sessionStorage.removeItem('sg_code'); } catch (e) { /* ignore */ } }
      if (err.status === 401 || err.status === 403) load(true);
    }
  }

  async function buy(ref) {
    safe.pending = ref;                        // resumes automatically after the popup steps
    if (!me || me.stage !== 'shop') await load(false);
    if (!me) return;
    if (me.stage === 'shop') startCheckout(ref);
    else (VIEWS[me.stage] || viewEntry)();
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-buy]');
    if (b) buy(b.getAttribute('data-buy'));
  });

  /* --------------------- keep displayed prices = charged prices ------------ */
  function renderTestPanel(pkgs) {
    try {
      const tests = pkgs.filter((p) => String(p.id).indexOf('test-') === 0);
      const old = document.getElementById('test-panel');
      if (old) old.remove();
      if (!tests.length) return;
      const box = document.createElement('div');
      box.id = 'test-panel';
      Object.assign(box.style, { background: '#222', border: '2px solid #e8a317', padding: '10px', maxWidth: '360px', marginTop: '12px' });
      const h = document.createElement('div');
      h.textContent = 'Test packages (free, testers only)';
      h.style.marginBottom = '6px';
      const head = document.createElement('div');
      head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.style.cssText = 'min-width:28px;cursor:pointer';
      const items = [];
      let collapsed = false;
      try { collapsed = localStorage.getItem('sg_testpanel_min') === '1'; } catch (e) { /* ignore */ }
      const paint = () => {
        items.forEach((x) => { x.style.display = collapsed ? 'none' : 'block'; });
        h.style.marginBottom = collapsed ? '0' : '6px';
        toggle.textContent = collapsed ? '+' : '-';
        toggle.title = collapsed ? 'Show test packages' : 'Hide test packages';
        toggle.setAttribute('aria-label', toggle.title);
      };
      toggle.addEventListener('click', () => {
        collapsed = !collapsed;
        try { if (collapsed) localStorage.setItem('sg_testpanel_min', '1'); else localStorage.removeItem('sg_testpanel_min'); } catch (e) { /* ignore */ }
        paint();
      });
      head.appendChild(h);
      head.appendChild(toggle);
      box.appendChild(head);
      tests.forEach((p) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = p.name;
        b.setAttribute('data-buy', p.id);
        b.style.display = 'block';
        b.style.width = '100%';
        b.style.marginBottom = '4px';
        box.appendChild(b);
        items.push(b);
      });
      paint();
      const host = document.getElementById('testerPkgs');
      if (host) host.appendChild(box);
    } catch (e) { /* ignore */ }
  }
  async function syncPrices() {
    try {
      const pkgs = await api('/api/packages');
      renderTestPanel(pkgs);
      for (const p of pkgs) {
        const txt = new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency.toUpperCase() }).format(p.priceCents / 100);
        document.querySelectorAll(`[data-price-ref="${CSS.escape(p.id)}"]`).forEach((el) => { el.textContent = txt; });
      }
    } catch { /* offline preview: keep the prices written in site.js */ }
  }

  /* ------------------------- post-checkout status -------------------------- */
  async function pollOrder() {
    const labels = {
      pending: 'Waiting for payment confirmation…',
      paid: 'Payment received! Your Discord role is applied; join the server to get the in-game perks.',
      manual: 'Payment received! Open a ticket on Discord with your tag text and colour so staff can finish it.',
      delivering: 'Delivering to your character…',
      delivered: 'Delivered! Check your inventory in-game.',
    };
    for (let i = 0; i < 40; i++) {
      try {
        const [latest] = await api('/api/orders/mine');
        if (latest) {
          toast(`${latest.packageName}: ${labels[latest.status] || latest.status}`, 0);
          if (['delivered', 'manual', 'failed', 'expired'].includes(latest.status)) return;
        }
      } catch { /* transient: keep polling */ }
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  // Lets site.js (the My orders tab) read the state and open the popup.
  window.SG = { enter: () => (VIEWS[me?.stage] || viewEntry)(), get me() { return me; } };

  /* ---------------------------------- boot --------------------------------- */
  (async () => {
    const params = new URLSearchParams(location.search);
    const checkout = params.get('checkout');
    if (checkout) history.replaceState(null, '', location.pathname + location.hash);

    syncPrices();
    await load(false);
    if (!me) return;

    if (checkout === 'success') { pollOrder(); return; }
    if (checkout === 'cancel') toast('Checkout cancelled. You were not charged.');

    // As soon as someone visits and isn't verified yet, show the popup.
    if (me.stage !== 'shop') (VIEWS[me.stage] || viewEntry)();
  })();
})();
