/* Sponsor slots. Ads are served by /api/ads; nothing is drawn when there are none or when fetching fails. */
(function () {
  'use strict';
  var bar = document.getElementById('sponsorBar');
  var cards = document.getElementById('sponsorCards');
  if (!bar && !cards) return;
  var seen = {};
  try { seen = JSON.parse(sessionStorage.getItem('sgAdsSeen') || '{}') || {}; } catch (e) { seen = {}; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // One impression per ad per browser session, counted server-side. Never blocks the page.
  function track(ids) {
    var fresh = ids.filter(function (id) { return !seen[id]; });
    if (!fresh.length) return;
    fresh.forEach(function (id) { seen[id] = 1; });
    try { sessionStorage.setItem('sgAdsSeen', JSON.stringify(seen)); } catch (e) {}
    fetch('/api/ads/impression', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: fresh }),
      credentials: 'same-origin',
      keepalive: true,
    }).catch(function () {});
  }

  // Clicks go through /ad/<id> so staff see them in the totals, then redirect to the advertiser.
  function adLink(ad, cls) {
    var a = el('a', cls);
    a.href = '/ad/' + encodeURIComponent(ad.id);
    a.target = '_blank';
    a.rel = 'sponsored noopener';
    a.setAttribute('aria-label', 'Sponsored: ' + ad.title);
    return a;
  }

  function renderBar(ads) {
    var ad = ads[0];
    bar.textContent = '';
    var a = adLink(ad, 'sponsorbar-in');
    a.appendChild(el('span', 'sponsorbar-tag', 'Sponsored'));
    if (ad.image_url) {
      var img = el('img', 'sponsorbar-img');
      img.src = ad.image_url; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      a.appendChild(img);
    }
    a.appendChild(el('strong', 'sponsorbar-title', ad.title));
    if (ad.body) a.appendChild(el('span', 'sponsorbar-body', ad.body));
    a.appendChild(el('span', 'sponsorbar-cta', 'Visit'));
    bar.appendChild(a);
    bar.hidden = false;
  }

  function renderCards(ads) {
    cards.textContent = '';
    ads.forEach(function (ad) {
      var a = adLink(ad, 'card sponsorcard');
      if (ad.image_url) {
        var img = el('img', 'sponsorcard-img');
        img.src = ad.image_url; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
        a.appendChild(img);
      }
      a.appendChild(el('span', 'sponsorcard-tag', 'Sponsored'));
      a.appendChild(el('h3', '', ad.title));
      if (ad.body) a.appendChild(el('p', '', ad.body));
      a.appendChild(el('span', 'sponsorcard-cta', 'Learn more →'));
      cards.appendChild(a);
    });
    cards.hidden = false;
  }

  function load(slot, box, limit, paint) {
    if (!box) return;
    fetch('/api/ads?slot=' + encodeURIComponent(slot) + '&limit=' + limit, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var ads = d && Array.isArray(d.ads) ? d.ads : [];
        if (!ads.length) return;
        paint(ads);
        track(ads.map(function (a) { return a.id; }));
      })
      .catch(function () {});
  }

  load('bar', bar, 1, renderBar);
  load('home', cards, 2, renderCards);
})();
