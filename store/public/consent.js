/* Cookie consent. Essential cookies (sign-in session, this choice) always run. Browser storage for
   preferences (cart, display currency, menu layout) is only written after the visitor allows it.
   No analytics or advertising cookies are used anywhere on the site. */
(function () {
  "use strict";
  var NAME = "sg_consent", YEAR = 31536000;

  function read() { var m = document.cookie.match(/(?:^|; )sg_consent=([^;]*)/); return m ? m[1] : null; } // "p1" | "p0" | null
  function write(v) {
    document.cookie = NAME + "=" + v + "; Max-Age=" + YEAR + "; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
  }
  function prefsOn() { return read() === "p1"; }
  window.SG_CONSENT = { prefs: prefsOn, open: function () { show(true); } };

  /* Until preferences are allowed, nothing is saved to localStorage by any script on the site. */
  try {
    var ls = window.localStorage, setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (this === ls && !prefsOn()) return; return setItem.call(this, k, v); };
  } catch (e) { /* storage not available: nothing to guard */ }

  function wipe() {
    try { Object.keys(localStorage).filter(function (k) { return k.indexOf("sg_") === 0; }).forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { /* ignore */ }
  }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function button(label, cls, fn) { var b = el("button", cls || "btn", label); b.type = "button"; b.addEventListener("click", fn); return b; }

  var root, panel, prefsBox, customBtn, saveBtn, closeBtn;

  function build() {
    root = el("div", "cc"); root.id = "cookieBar"; root.tabIndex = -1;
    root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "false"); root.setAttribute("aria-labelledby", "ccTitle");

    var title = el("h2", "cc-title", "Cookies on Premium Skygen"); title.id = "ccTitle";
    var text = el("p", "cc-text", "We use essential cookies to keep you signed in and make checkout work. With your permission we also save preferences in your browser, such as your cart, display currency and menu layout. We do not use advertising or tracking cookies. See our ");
    var a = el("a", "", "Privacy Policy"); a.href = "/privacy"; text.appendChild(a); text.appendChild(document.createTextNode("."));

    panel = el("div", "cc-panel"); panel.id = "ccPanel"; panel.hidden = true;
    function row(id, name, desc, checked, locked) {
      var l = el("label", "cc-row"); l.htmlFor = id;
      var c = el("input"); c.type = "checkbox"; c.id = id; c.checked = checked; c.disabled = locked;
      var t = el("span", "cc-rt"); t.appendChild(el("b", "", name)); t.appendChild(el("span", "", desc));
      l.appendChild(c); l.appendChild(t); return { label: l, input: c };
    }
    panel.appendChild(row("ccEssential", "Essential", "Keeps you signed in, runs checkout and remembers this choice. Always on.", true, true).label);
    var pr = row("ccPrefs", "Preferences", "Remembers your cart, display currency and menu layout on this device.", false, false);
    prefsBox = pr.input; panel.appendChild(pr.label);

    var actions = el("div", "cc-actions");
    actions.appendChild(button("Accept all", "btn", function () { choose(true); }));
    actions.appendChild(button("Essential only", "btn", function () { choose(false); }));
    customBtn = button("Customize", "btn", function () { toggle(panel.hidden); });
    customBtn.setAttribute("aria-expanded", "false"); customBtn.setAttribute("aria-controls", "ccPanel");
    actions.appendChild(customBtn);
    saveBtn = button("Save choices", "btn shop", function () { choose(prefsBox.checked); }); saveBtn.hidden = true;
    actions.appendChild(saveBtn);

    closeBtn = button("\u00d7", "cc-close", function () { hide(); });
    closeBtn.setAttribute("aria-label", "Close cookie settings"); closeBtn.hidden = true;

    root.appendChild(closeBtn); root.appendChild(title); root.appendChild(text); root.appendChild(panel); root.appendChild(actions);
    root.addEventListener("keydown", function (e) { if (e.key === "Escape" && read() !== null) hide(); });
    document.body.appendChild(root);
  }
  function toggle(open) {
    panel.hidden = !open; saveBtn.hidden = !open; customBtn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function choose(on) { write(on ? "p1" : "p0"); if (!on) wipe(); hide(); }
  function hide() { if (root) root.hidden = true; }
  function show(focus) {
    if (!root) build();
    prefsBox.checked = prefsOn();
    closeBtn.hidden = read() === null;
    toggle(false); root.hidden = false;
    if (focus) root.focus();
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-cookie-settings]");
    if (t) { e.preventDefault(); show(true); }
  });
  function init() { if (read() === null) show(false); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
