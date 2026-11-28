/* Premium Skygen: front-end enhancements (cart drawer, live widgets, sidebar, currency, carousel).
   Everything here is presentation only. It never changes /api calls: the cart's Checkout button simply
   triggers the same [data-buy] click that store.js already handles. */

/* ===== EDIT ME: optional settings for the new widgets ===== */
window.SG_UI = {
  /* Live player counter. Point at any URL that returns JSON like {"online":142,"max":500}.
     Leave "" to hide the counter (a Bedrock server joined via Xbox friends has no public address to query). */
  playersUrl: "",
  /* Recent purchases ticker. URL returning JSON like [{"player":"Steve","item":"Donator I"}, ...]. Leave "" to hide. */
  purchasesUrl: "",
  /* Creator codes / gift cards / promo codes. URL that accepts POST {"code":"..."} and answers {"message":"..."}.
     Leave "" and the box tells players to open a Discord ticket with their code. */
  redeemUrl: "/api/redeem",
  /* Showcase carousel: add real in-game screenshots (put the files in public/img/), e.g.
     [{src:"img/spawn.webp", title:"Spawn hub", caption:"Where every island starts"}, ...]
     Leave empty and the whole section stays hidden. WebP at about 1600x600 keeps it fast. */
  showcase: [],
  /* Display-only currency conversion (approximate, relative to 1 USD). The Stripe charge never changes. */
  rates: { EUR: 0.92, GBP: 0.78, CAD: 1.37, AUD: 1.52 },
  /* Fallback only; the real max comes from playersUrl. */
  maxPlayers: 0
};

(function () {
  "use strict";
  var UI = window.SG_UI || {};
  var $ = function (id) { return document.getElementById(id); };
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ------------------------------ sidebar ------------------------------ */
  var body = document.body, side = $("sideNav"), toggle = $("navToggle"), scrim = $("scrim"), collapseBtn = $("collapseBtn");
  var mobile = matchMedia("(max-width: 900px)");

  function setCollapsed(on, save) {
    body.classList.toggle("side-collapsed", on);
    if (collapseBtn) {
      collapseBtn.setAttribute("aria-pressed", on ? "true" : "false");
      collapseBtn.title = on ? "Expand menu" : "Collapse menu";
    }
    if (save) store.set("sg_side", on ? "1" : "0");
  }
  var saved = store.get("sg_side");
  setCollapsed(saved === null ? window.innerWidth < 1100 : saved === "1", false);
  if (collapseBtn) collapseBtn.addEventListener("click", function () { setCollapsed(!body.classList.contains("side-collapsed"), true); });

  function setNav(open) {
    body.classList.toggle("nav-open", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    scrim.hidden = !open;
    syncInert();
  }
  function syncInert() {
    if (!side) return;
    var hide = mobile.matches && !body.classList.contains("nav-open");
    if (hide) side.setAttribute("inert", ""); else side.removeAttribute("inert");
  }
  toggle.addEventListener("click", function () { setNav(!body.classList.contains("nav-open")); });
  scrim.addEventListener("click", function () { setNav(false); toggle.focus(); });
  side.addEventListener("click", function (e) { if (e.target.closest("a") && mobile.matches) setNav(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && body.classList.contains("nav-open")) { setNav(false); toggle.focus(); } });
  (mobile.addEventListener ? mobile.addEventListener.bind(mobile, "change") : mobile.addListener.bind(mobile))(function () { setNav(false); syncInert(); });
  syncInert();

  function getJSON(url) {
    return fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function fmt(n) { return new Intl.NumberFormat().format(n); }

  // Players
  (function players() {
    if (!UI.playersUrl) return;
    function pull() {
      getJSON(UI.playersUrl).then(function (d) {
        var on = Number(d.online), max = Number(d.max || UI.maxPlayers || 0);
        if (!isFinite(on)) throw 0;
        var t = fmt(on) + (max ? " / " + fmt(max) : "") + " Players Online";
        $("playersText").textContent = fmt(on) + (max ? " / " + fmt(max) : "") + " online";
        $("playersPill").hidden = false;
        $("wPlayersText").textContent = t;
        $("wPlayers").hidden = false;
        $("wPlayersBar").style.width = (max ? Math.min(100, on / max * 100) : 0) + "%";
      }).catch(function () { $("playersPill").hidden = true; $("wPlayers").hidden = true; });
    }
    pull(); setInterval(pull, 30000);
  })();

  // Discord (public invite endpoint returns approximate counts; hidden if unreachable)
  (function discord() {
    var link = (window.CONFIG && CONFIG.links && CONFIG.links.discord) || "";
    var m = link.match(/(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)/i);
    if (!m) return;
    var url = "https://discord.com/api/v10/invites/" + encodeURIComponent(m[1]) + "?with_counts=true";
    function pull() {
      fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
        var on = d.approximate_presence_count, all = d.approximate_member_count;
        if (typeof on !== "number") throw 0;
        $("discordText").textContent = fmt(on) + " online";
        $("discordPill").hidden = false;
        $("wDiscordText").textContent = fmt(on) + " online now";
        $("wDiscordSub").textContent = typeof all === "number" ? fmt(all) + " members. Click to join." : "Click to join.";
        $("wDiscord").hidden = false;
      }).catch(function () { $("discordPill").hidden = true; $("wDiscord").hidden = true; });
    }
    pull(); setInterval(pull, 60000);
  })();

  // Recent purchases ticker (text only; never innerHTML)
  (function ticker() {
    if (!UI.purchasesUrl) return;
    var box = $("tickerText"), rows = [], i = 0, timer = 0;
    function show() {
      if (!rows.length) return;
      var r = rows[i++ % rows.length];
      var p = el("p"); p.append(String(r.player || "Someone").slice(0, 32), " just purchased ");
      p.append(el("b", "", String(r.item || "a package").slice(0, 48)), "!");
      box.replaceChildren(p); requestAnimationFrame(function () { p.classList.add("on"); });
    }
    function pull() {
      getJSON(UI.purchasesUrl).then(function (d) {
        rows = (Array.isArray(d) ? d : d.items || []).slice(0, 20);
        $("wTicker").hidden = !rows.length;
        clearInterval(timer); show(); if (!reduce) timer = setInterval(show, 4500);
      }).catch(function () { $("wTicker").hidden = true; });
    }
    pull(); setInterval(pull, 60000);
  })();

  /* ------------------------------ showcase carousel ------------------------------ */
  (function carousel() {
    var track = $("scTrack"), dots = $("scDots"), root = $("showcase");
    if (!track) return;
    var slides = (UI.showcase || []).filter(function (s) { return s && s.src; }), idx = 0, timer = 0;
    if (!slides.length) { root.hidden = true; return; }   // no screenshots yet: hide the section
    slides.forEach(function (s, i) {
      var d = el("div", "sc-slide"); d.setAttribute("role", "group"); d.setAttribute("aria-roledescription", "slide");
      d.setAttribute("aria-label", (i + 1) + " of " + slides.length);
      { var im = new Image(); im.src = s.src; im.alt = s.title || ""; im.loading = i ? "lazy" : "eager"; im.decoding = "async"; d.appendChild(im); }
      
      var cap = el("div", "sc-cap"); cap.appendChild(el("h3", "", s.title || "")); if (s.caption) cap.appendChild(el("p", "", s.caption));
      d.appendChild(cap); track.appendChild(d);
      var b = el("button"); b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-label", "Slide " + (i + 1));
      b.addEventListener("click", function () { go(i); restart(); }); dots.appendChild(b);
    });
    function go(i) {
      idx = (i + slides.length) % slides.length;
      track.style.transform = "translateX(" + (-100 * idx) + "%)";
      [].forEach.call(dots.children, function (b, k) { b.setAttribute("aria-selected", k === idx ? "true" : "false"); });
      [].forEach.call(track.children, function (s, k) { k === idx ? s.removeAttribute("aria-hidden") : s.setAttribute("aria-hidden", "true"); });
    }
    function restart() { clearInterval(timer); if (!reduce && slides.length > 1) timer = setInterval(function () { go(idx + 1); }, 6500); }
    $("scPrev").addEventListener("click", function () { go(idx - 1); restart(); });
    $("scNext").addEventListener("click", function () { go(idx + 1); restart(); });
    root.addEventListener("mouseenter", function () { clearInterval(timer); });
    root.addEventListener("mouseleave", restart);
    root.addEventListener("keydown", function (e) { if (e.key === "ArrowLeft") { go(idx - 1); restart(); } if (e.key === "ArrowRight") { go(idx + 1); restart(); } });
    if (slides.length < 2) { $("scPrev").hidden = $("scNext").hidden = dots.hidden = true; }
    go(0); restart();
  })();

  /* ------------------------ prices, currency switcher ------------------------ */
  var prices = {};   // ref -> { cents, currency }
  function seedPrices() {
    var shop = (window.CONFIG && CONFIG.shop) || [];
    shop.forEach(function (g) { g.items.forEach(function (it) {
      var n = parseFloat(String(it.price).replace(/[^0-9.]/g, ""));
      if (isFinite(n)) prices[it.ref] = { cents: Math.round(n * 100), currency: "USD" };
    }); });
  }
  seedPrices();
  var native = "USD";
  var sel = $("currency"), cur = store.get("sg_cur") || "native";
  function fillSelect() {
    sel.replaceChildren();
    var o = el("option", "", native); o.value = "native"; sel.appendChild(o);
    Object.keys(UI.rates || {}).forEach(function (c) { if (c !== native) { var x = el("option", "", c); x.value = c; sel.appendChild(x); } });
    if (![].some.call(sel.options, function (x) { return x.value === cur; })) cur = "native";
    sel.value = cur;
  }
  function money(cents, currency) {
    try { return new Intl.NumberFormat(undefined, { style: "currency", currency: currency }).format(cents / 100); }
    catch (e) { return (cents / 100).toFixed(2) + " " + currency; }
  }
  function approx(ref) {
    var p = prices[ref]; if (!p || cur === "native") return "";
    var rate = (UI.rates || {})[cur]; if (!rate) return "";
    var base = p.currency === "USD" ? p.cents : p.cents / (((UI.rates || {})[p.currency]) || 1);
    return "≈ " + money(Math.round(base * rate), cur);
  }
  function paintApprox() {
    document.querySelectorAll(".item").forEach(function (card) {
      var ref = card.querySelector("[data-buy]"); if (!ref) return;
      var pr = card.querySelector(".price"), old = card.querySelector(".approx");
      var t = approx(ref.getAttribute("data-buy"));
      if (!t) { if (old) old.remove(); return; }
      if (!old) { old = el("div", "approx"); pr.after(old); }
      old.textContent = t;
    });
    renderCart();
  }
  sel.addEventListener("change", function () { cur = sel.value; store.set("sg_cur", cur); paintApprox(); });
  // read-only fetch of the same endpoint store.js already uses, so cart totals match what Stripe charges
  fetch("/api/packages", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : []; }).then(function (pk) {
    if (!Array.isArray(pk) || !pk.length) return;
    pk.forEach(function (p) { prices[p.id] = { cents: p.priceCents, currency: String(p.currency || "usd").toUpperCase() }; });
    native = pk[0].currency ? String(pk[0].currency).toUpperCase() : "USD";
    fillSelect(); paintApprox();
  }).catch(function () { /* offline preview: keep the prices in site.js */ });
  fillSelect();

  /* ------------------------------ rank tiers ------------------------------ */
  var TIERS = {
    "donator-1": ["bronze", "Bronze"], "donator-2": ["gold", "Gold"], "donator-3": ["cyan", "Elite"],
    "custom-tag": ["pink", "Custom"], "tag-change": ["pink", "Custom"],
    "class-hollowborn": ["purple", "Class"], "class-galeborn": ["purple", "Class"], "class-starwright": ["purple", "Class"]
  };
  document.querySelectorAll(".item").forEach(function (card) {
    var b = card.querySelector("[data-buy]"), t = b && TIERS[b.getAttribute("data-buy")];
    if (!t) return;
    card.classList.add("tier-" + t[0]);
    var tag = el("span", "badge-tier", t[1]); card.insertBefore(tag, card.firstChild);
  });

  /* -------------------------------- cart drawer -------------------------------- */
  var drawer = $("cartDrawer"), cartBody = $("cartBody"), cartScrim = $("cartScrim"), cartBtn = $("cartBtn"), payAll = $("cartPayAll"), opener = null;
  var cart = [];
  try { cart = JSON.parse(store.get("sg_cart") || "[]"); } catch (e) { cart = []; }
  function findItem(ref) {
    var shop = (window.CONFIG && CONFIG.shop) || [];
    for (var g = 0; g < shop.length; g++) for (var i = 0; i < shop[g].items.length; i++) if (shop[g].items[i].ref === ref) return shop[g].items[i];
    return null;
  }
  cart = cart.filter(function (r, i) { return typeof r === "string" && findItem(r) && cart.indexOf(r) === i; });
  function saveCart() { store.set("sg_cart", JSON.stringify(cart)); }

  function renderCart() {
    cartBody.replaceChildren();
    var total = 0, cc = native;
    if (!cart.length) cartBody.appendChild(el("p", "dempty", "Your cart is empty. Pick something from the store."));
    cart.forEach(function (ref) {
      var it = findItem(ref), p = prices[ref] || { cents: 0, currency: native };
      total += p.cents; cc = p.currency;
      var line = el("div", "line" + (TIERS[ref] ? " tier-" + TIERS[ref][0] : "")); line.style.setProperty("--c", it.color);
      var lt = el("div", "lt"); lt.appendChild(el("h3", "", it.name)); lt.appendChild(el("span", "lp", money(p.cents, p.currency)));
      line.appendChild(lt);
      var a = approx(ref); if (a) line.appendChild(el("div", "approx", a));
      var ul = el("ul"); it.perks.slice(0, 3).forEach(function (t) { ul.appendChild(el("li", "", t)); }); line.appendChild(ul);
      var act = el("div", "la");
      var go = el("button", "btn shop", "Buy this one"); go.type = "button"; go.setAttribute("data-buy", ref); go.setAttribute("data-cart-go", "1");
      var rm = el("button", "btn link rm", "Remove"); rm.type = "button"; rm.addEventListener("click", function () { removeFromCart(ref); });
      act.append(go, rm); line.appendChild(act); cartBody.appendChild(line);
    });
    $("cartTotal").textContent = money(total, cc);
    $("cartNote").textContent = cart.length > 1
      ? "Everything in your cart is paid in one secure Stripe checkout - one payment for all " + cart.length + " items."
      : "You will pay through secure Stripe checkout.";
    if (payAll) {
      payAll.hidden = !cart.length;
      payAll.textContent = cart.length > 1 ? "Pay for all " + cart.length + " items" : "Pay " + money(total, cc);
    }
    var n = $("cartCount"); n.textContent = cart.length; n.hidden = !cart.length;
    cartBtn.setAttribute("aria-label", "Open cart (" + cart.length + (cart.length === 1 ? " item)" : " items)"));
    document.querySelectorAll(".item [data-buy]").forEach(function (b) {
      var inCart = cart.indexOf(b.getAttribute("data-buy")) > -1;
      b.classList.toggle("added", inCart); b.textContent = inCart ? "In cart ✓" : "Buy now";
    });
  }
  function openCart() {
    opener = document.activeElement; drawer.classList.add("open"); drawer.setAttribute("aria-hidden", "false"); drawer.removeAttribute("inert");
    cartScrim.hidden = false; cartBtn.setAttribute("aria-expanded", "true"); body.classList.add("noscroll");
    setTimeout(function () { $("cartClose").focus(); }, 30);
  }
  function closeCart(restore) {
    drawer.classList.remove("open"); drawer.setAttribute("aria-hidden", "true"); drawer.setAttribute("inert", "");
    cartScrim.hidden = true; cartBtn.setAttribute("aria-expanded", "false"); body.classList.remove("noscroll");
    if (restore !== false && opener && opener.focus) opener.focus();
  }
  function cartToast(msg) {
    var host = $("cartToast"); if (!host) return;
    var d = el("div"); d.append(el("span", "tk", "\u2713"), el("span", "", msg)); host.appendChild(d);
    setTimeout(function () { d.classList.add("out"); setTimeout(function () { d.remove(); }, 320); }, 2600);
    while (host.children.length > 3) host.firstChild.remove();
  }
  function addToCart(ref) {
    var it = findItem(ref), had = cart.indexOf(ref) > -1;
    if (!had) { cart.push(ref); saveCart(); }
    renderCart();
    cartToast(had ? it.name + " is already in your cart" : "Added " + it.name + " to cart!");
    cartBtn.classList.remove("bump"); void cartBtn.offsetWidth; cartBtn.classList.add("bump");
    if (had) openCart();
  }
  function removeFromCart(ref) { cart = cart.filter(function (r) { return r !== ref; }); saveCart(); renderCart(); }
  // One payment for the whole cart: the server prices every item again, creates one order per
  // item (so delivery still works per item) and opens a single Stripe Checkout session.
  var paying = false;
  function payCart() {
    if (paying || !cart.length) return;
    paying = true;
    if (payAll) { payAll.disabled = true; payAll.textContent = "Opening Stripe\u2026"; }
    var code = "";
    try { code = sessionStorage.getItem("sg_code") || ""; } catch (e) { /* ignore */ }
    fetch("/api/checkout-cart", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refs: cart, code: code }),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (d) { return { ok: res.ok, status: res.status, d: d || {} }; });
    }).then(function (r) {
      if (r.ok && r.d.url) { location.href = r.d.url; return; }
      paying = false;
      if (payAll) { payAll.disabled = false; renderCart(); }
      if (r.d.codeProblem) { try { sessionStorage.removeItem("sg_code"); } catch (e) { /* ignore */ } }
      cartToast(r.d.error || "Checkout failed. Try again.");
      if (r.status === 401 || r.status === 403) setTimeout(function () { location.reload(); }, 1400);
    }).catch(function () {
      paying = false;
      if (payAll) { payAll.disabled = false; renderCart(); }
      cartToast("Could not reach the server. Try again.");
    });
  }
  if (payAll) payAll.addEventListener("click", payCart);

  cartBtn.addEventListener("click", openCart);
  $("cartClose").addEventListener("click", function () { closeCart(); });
  cartScrim.addEventListener("click", function () { closeCart(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && drawer.classList.contains("open")) closeCart(); });

  // Capture phase: runs before store.js's own click handler. Shop/compare "Buy" buttons open the drawer;
  // the drawer's own Checkout button (data-cart-go) and the tester panel fall through to store.js untouched.
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-buy]"); if (!b) return;
    if (b.hasAttribute("data-cart-go")) {
      try { sessionStorage.setItem("sg_cart_inflight", b.getAttribute("data-buy")); } catch (x) { /* ignore */ }
      closeCart(false); return;                      // let store.js start checkout
    }
    if (b.closest("#test-panel") || !findItem(b.getAttribute("data-buy"))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    addToCart(b.getAttribute("data-buy"));
  }, true);

  // After a successful Stripe return (site.js lands on #orders), drop that item from the cart.
  try {
    var inflight = sessionStorage.getItem("sg_cart_inflight");
    if (inflight) { sessionStorage.removeItem("sg_cart_inflight"); if (location.hash === "#orders") { cart = cart.filter(function (r) { return r !== inflight; }); saveCart(); } }
  } catch (e) { /* ignore */ }
  renderCart();
  paintApprox();

  /* ------------------------------ redeem box ------------------------------ */
  (function redeem() {
    var form = $("redeemForm"); if (!form) return;
    var input = $("redeemInput"), msg = $("redeemMsg"), btn = form.querySelector("button");
    function say(t, k) { msg.textContent = t; msg.className = "friendmsg" + (k ? " " + k : ""); }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var code = input.value.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,40}$/.test(code)) { say("Codes use letters, numbers, - and _ only.", "bad"); return; }
      if (!UI.redeemUrl) { say("Code redemption isn’t switched on yet. Open a ticket on Discord with your code and staff will apply it.", ""); return; }
      btn.disabled = true; say("Checking code…");
      fetch(UI.redeemUrl, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "That code didn’t work."); return d; }); })
        .then(function (d) { say(d.message || "Code applied!", "ok"); try { sessionStorage.setItem("sg_code", code); } catch (e) {} input.value = ""; })
        .catch(function (err) { say(err.message, "bad"); })
        .then(function () { btn.disabled = false; });
    });
  })();

  /* ------------------- compare tooltips: tap to open on touch ------------------- */
  document.addEventListener("click", function (e) {
    var t = e.target.closest(".tip");
    document.querySelectorAll(".tip.open").forEach(function (x) { if (x !== t) x.classList.remove("open"); });
    if (t) t.classList.toggle("open");
  });
})();
