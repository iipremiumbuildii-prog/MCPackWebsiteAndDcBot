/* Staff tools on the Testers tab: failed deliveries (with the game's reason) and sponsor-ad approval. */
(function () {
  'use strict';
  var box = document.getElementById('adminOps');
  if (!box) return;
  var loaded = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function call(path, body) {
    var opts = { credentials: 'same-origin', headers: {} };
    if (body) { opts.method = 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || 'Request failed');
        return d;
      });
    });
  }
  function money(cents) { return '$' + (Number(cents || 0) / 100).toFixed(2); }
  function note(text, bad) {
    var p = box.querySelector('.opsnote');
    if (!p) { p = el('p', 'opsnote'); box.appendChild(p); }
    p.textContent = text || '';
    p.style.color = bad ? '#ff8a8a' : '';
  }

  function section(title, hint) {
    var wrap = el('section', 'opssection');
    wrap.appendChild(el('h3', '', title));
    if (hint) wrap.appendChild(el('p', 'fine', hint));
    box.appendChild(wrap);
    return wrap;
  }

  function renderDeliveries(wrap, orders) {
    wrap.querySelectorAll('.opslist').forEach(function (n) { n.remove(); });
    var list = el('div', 'opslist');
    if (!orders.length) list.appendChild(el('p', 'fine', 'No failed deliveries.'));
    orders.forEach(function (o) {
      var row = el('div', 'opsrow');
      var info = el('div', 'opsinfo');
      info.appendChild(el('b', '', o.package_id + ' → ' + o.mc_gamertag));
      info.appendChild(el('span', 'fine', 'Order ' + o.id.slice(0, 8) + ' · paid ' + (o.paid_at || '?') + ' · attempts ' + (o.delivery_attempts || 0)));
      if (o.delivery_error) info.appendChild(el('span', 'opserr', o.delivery_error));
      var retry = el('button', 'btn shop', 'Retry');
      retry.type = 'button';
      retry.addEventListener('click', function () {
        retry.disabled = true;
        call('/api/admin/deliveries/retry', { orderId: o.id })
          .then(function () { note('Order ' + o.id.slice(0, 8) + ' is back in the delivery queue.'); load(); })
          .catch(function (e) { note(e.message, true); retry.disabled = false; });
      });
      row.appendChild(info);
      row.appendChild(retry);
      list.appendChild(row);
    });
    var all = el('button', 'btn', 'Retry every failed delivery');
    all.type = 'button';
    all.addEventListener('click', function () {
      if (!confirm('Retry every failed paid delivery? Use this after adding the missing in-game package.')) return;
      all.disabled = true;
      call('/api/admin/deliveries/retry-failed', {})
        .then(function (d) { note(d.retried + ' order(s) queued again.'); load(); })
        .catch(function (e) { note(e.message, true); all.disabled = false; });
    });
    list.appendChild(all);
    wrap.appendChild(list);
  }

  function renderAds(wrap, ads) {
    wrap.querySelectorAll('.opslist').forEach(function (n) { n.remove(); });
    var list = el('div', 'opslist');
    if (!ads.length) list.appendChild(el('p', 'fine', 'No sponsor requests yet.'));
    ads.forEach(function (a) {
      var row = el('div', 'opsrow');
      var info = el('div', 'opsinfo');
      var line = el('b', '', a.title + ' · ' + a.advertiser);
      info.appendChild(line);
      info.appendChild(el('span', 'fine', a.slot + ' · ' + a.status + ' · ' + money(a.amount_cents) + ' · ' + (a.impressions || 0) + ' views / ' + (a.clicks || 0) + ' clicks' + (a.invoice_ref ? ' · invoice ' + a.invoice_ref : '')));
      info.appendChild(el('span', 'fine', a.contact + (a.ends_at ? ' · ends ' + a.ends_at : '')));
      if (a.body) info.appendChild(el('span', 'fine', a.body));
      var actions = el('div', 'opsactions');
      function act(label, action, ask) {
        var b = el('button', 'btn', label);
        b.type = 'button';
        b.addEventListener('click', function () {
          var payload = { id: a.id, action: action };
          if (ask) {
            var days = prompt('How many days should it run?', '30');
            if (days === null) return;
            var invoice = prompt('Invoice / payment reference (optional)', a.invoice_ref || '');
            if (invoice === null) return;
            var amount = prompt('Amount paid in dollars (optional)', String((a.amount_cents || 0) / 100));
            if (amount === null) return;
            payload.days = Number(days) || 30;
            payload.invoiceRef = invoice;
            payload.amountCents = Math.round((Number(amount) || 0) * 100);
          }
          b.disabled = true;
          call('/api/admin/ads/review', payload)
            .then(function () { note('Ad ' + a.id.slice(0, 8) + ' → ' + action + '.'); load(); })
            .catch(function (e) { note(e.message, true); b.disabled = false; });
        });
        actions.appendChild(b);
      }
      if (a.status !== 'active') act('Approve', 'approve', true);
      if (a.status === 'active') act('Pause', 'pause');
      if (a.status === 'paused') act('Resume', 'resume');
      if (a.status !== 'rejected' && a.status !== 'ended') act('Reject', 'reject');
      row.appendChild(info);
      row.appendChild(actions);
      list.appendChild(row);
    });
    wrap.appendChild(list);
  }

  function load() {
    box.textContent = '';
    var head = el('h2', '', 'Deliveries and sponsors');
    head.style.marginTop = '26px';
    box.appendChild(head);
    var noteP = el('p', 'opsnote');
    box.appendChild(noteP);

    var deliveries = section('Failed deliveries', 'What the game said, and a retry button. Retrying puts the paid order back in the queue the Discord bot polls.');
    var ads = section('Sponsor ads', 'Approve an ad after the invoice is paid and record the reference here. Approved ads rotate into the bar and home slots until they end.');
    loaded = true;
    note('Loading…');
    Promise.all([
      call('/api/admin/deliveries?status=failed&limit=50').then(function (d) { return d.orders || []; }),
      call('/api/admin/ads').then(function (d) { return d.ads || []; }),
    ]).then(function (out) {
      note('');
      renderDeliveries(deliveries, out[0]);
      renderAds(ads, out[1]);
    }).catch(function (e) {
      note(e.message, true);
    });
  }

  window.SGAdminOps = { load: load, get loaded() { return loaded; } };
})();
