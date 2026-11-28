(function () {
  var kindEl = document.getElementById('codeKind');
  if (!kindEl) return;
  var nameEl = document.getElementById('codeName');
  var creatorEl = document.getElementById('codeCreator');
  var pctEl = document.getElementById('codePercent');
  var amtEl = document.getElementById('codeAmount');
  var maxEl = document.getElementById('codeMax');
  var discordEl = document.getElementById('codeDiscord');
  var addBtn = document.getElementById('codeAdd');
  var msg = document.getElementById('codeMsg');
  var listEl = document.getElementById('codeList');

  function money(c) { return '$' + (c / 100).toFixed(2); }
  function say(text, bad) { msg.textContent = text || ''; msg.style.color = bad ? '#ff5555' : ''; }
  function call(path, body) {
    var opts = { credentials: 'same-origin', headers: {} };
    if (body) { opts.method = 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || 'Something went wrong');
        return d;
      });
    });
  }
  function layout() {
    var k = kindEl.value, gift = k === 'gift';
    nameEl.style.display = gift ? 'none' : '';
    creatorEl.style.display = k === 'creator' ? '' : 'none';
    pctEl.style.display = gift ? 'none' : '';
    amtEl.style.display = gift ? '' : 'none';
    discordEl.style.display = gift ? '' : 'none';
    maxEl.style.display = gift ? 'none' : '';
  }
  kindEl.addEventListener('change', layout);
  layout();

  function btn(label, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.textContent = label; b.style.marginRight = '6px';
    b.addEventListener('click', fn);
    return b;
  }
  function render(codes) {
    listEl.textContent = '';
    if (!codes.length) { var e = document.createElement('li'); e.textContent = 'No codes yet.'; listEl.appendChild(e); return; }
    codes.forEach(function (c) {
      var li = document.createElement('li');
      li.style.cssText = 'margin:10px 0';
      var line = document.createElement('div');
      var parts = [c.code, c.kind];
      if (c.kind === 'gift') {
        parts.push(money(c.balance_cents) + ' left of ' + money(c.initial_cents));
        parts.push(c.locked_discord_id ? 'locked to Discord ID ' + c.locked_discord_id : 'anyone can use');
      }
      else {
        parts.push(c.percent_off + '% off');
        if (c.creator) parts.push('creator: ' + c.creator);
        parts.push('used ' + c.uses + (c.max_uses ? ' of ' + c.max_uses : '') + ' times, ' + money(c.revenue_cents) + ' in sales');
      }
      parts.push(c.active ? 'ON' : 'OFF');
      line.textContent = parts.join('  |  ');
      var row = document.createElement('div');
      row.style.marginTop = '4px';
      row.appendChild(btn('Copy', function () { try { navigator.clipboard.writeText(c.code); say('Copied ' + c.code); } catch (e) { say('Could not copy.', true); } }));
      row.appendChild(btn(c.active ? 'Turn off' : 'Turn on', function () {
        call('/api/admin/codes/toggle', { code: c.code, active: !c.active }).then(refresh).catch(function (e) { say(e.message, true); });
      }));
      row.appendChild(btn('Delete', function () {
        if (!confirm('Delete ' + c.code + '?')) return;
        call('/api/admin/codes/delete', { code: c.code }).then(refresh).catch(function (e) { say(e.message, true); });
      }));
      li.appendChild(line); li.appendChild(row); listEl.appendChild(li);
    });
  }
  function refresh() { return call('/api/admin/codes').then(function (d) { render(d.codes || []); }); }

  addBtn.addEventListener('click', function () {
    say('');
    addBtn.disabled = true;
    call('/api/admin/codes/create', {
      kind: kindEl.value, code: nameEl.value, creator: creatorEl.value,
      percentOff: pctEl.value, amount: amtEl.value, maxUses: maxEl.value, discordId: discordEl.value
    }).then(function (d) {
      say('Created: ' + d.code);
      nameEl.value = ''; creatorEl.value = ''; pctEl.value = ''; amtEl.value = ''; maxEl.value = ''; discordEl.value = '';
      return refresh();
    }).catch(function (e) { say(e.message, true); })
      .then(function () { addBtn.disabled = false; });
  });

  refresh().catch(function (e) { if (e && e.message && e.message !== 'Not found') say('Could not load codes: ' + e.message, true); });   // quiet for anyone who is not on the admin IP
})();