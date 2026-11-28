/* /advertise form: sends a sponsor request for staff to review. Never charges anything here. */
(function () {
  'use strict';
  var form = document.getElementById('adForm');
  if (!form) return;
  var msg = document.getElementById('adMsg');
  var btn = document.getElementById('adSubmit');
  var ts = null;

  function say(text, bad) {
    msg.textContent = text || '';
    msg.style.color = bad ? '#ff8a8a' : '';
  }

  // Turnstile is only drawn when the worker has it configured (same helper the rest of the site uses).
  function mountTs() {
    if (ts) return ts;
    var box = document.getElementById('adTs');
    ts = window.SGTurnstile ? window.SGTurnstile.mount(box) : Promise.resolve({ enabled: false, token: function () { return ''; }, reset: function () {} });
    return ts;
  }
  var first = form.querySelector('input');
  if (first) first.addEventListener('focus', mountTs, { once: true });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var data = {
      advertiser: document.getElementById('adName').value.trim(),
      contact: document.getElementById('adContact').value.trim(),
      title: document.getElementById('adTitle').value.trim(),
      body: document.getElementById('adBody').value.trim(),
      linkUrl: document.getElementById('adLink').value.trim(),
      imageUrl: document.getElementById('adImage').value.trim(),
      slot: document.getElementById('adSlot').value,
      turnstile: '',
    };
    if (!data.advertiser || !data.contact || !data.title || !data.linkUrl) {
      say('Fill in your name, email, a title and the link.', true);
      return;
    }
    btn.disabled = true;
    say('Sending…');
    mountTs().then(function (w) {
      return w.token ? w.token().then(function (token) { data.turnstile = token || ''; }) : null;
    }).then(function () {
      return fetch('/api/ads/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        credentials: 'same-origin',
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || 'Could not send the request.');
        form.reset();
        say('Request sent. Your reference is ' + d.reference + '. We reply to the email you gave.');
        if (ts && ts.reset) ts.reset();
      });
    }).catch(function (err) {
      say(err.message || 'Could not send the request.', true);
      if (ts && ts.reset) ts.reset();
    }).then(function () {
      btn.disabled = false;
    });
  });
})();
