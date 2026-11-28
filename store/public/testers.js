(function () {
  var link = document.querySelector('a[data-tab="testers"]');
  var pane = document.querySelector('section[data-tab="testers"]');
  if (!link || !pane) return;
  var listEl = document.getElementById('testerList');
  var idEl = document.getElementById('testerId');
  var noteEl = document.getElementById('testerNote');
  var addBtn = document.getElementById('testerAdd');
  var minBtn = document.getElementById('testerMin');
  var msg = document.getElementById('testerMsg');
  var KEY = 'sg_testers_min';
  var isAdmin = false;

  function getMin() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function setMin(v) { try { if (v) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) {} }
  function paint() {
    var min = getMin();
    if (isAdmin) link.style.display = min ? 'none' : '';
    minBtn.textContent = min ? '+' : '-';
    minBtn.title = min ? 'Show the Testers tab button again' : 'Hide the Testers tab button';
    minBtn.setAttribute('aria-label', minBtn.title);
  }
  minBtn.addEventListener('click', function () {
    var min = !getMin();
    setMin(min);
    paint();
    if (min && location.hash === '#testers') location.hash = '#home';
  });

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
  function say(text, bad) { msg.textContent = text || ''; msg.style.color = bad ? '#ff5555' : ''; }

  function render(testers) {
    listEl.textContent = '';
    if (!testers.length) { var li = document.createElement('li'); li.textContent = 'No testers added yet.'; listEl.appendChild(li); return; }
    testers.forEach(function (t) {
      var li = document.createElement('li');
      li.style.cssText = 'display:flex;gap:10px;align-items:center;margin:6px 0;flex-wrap:wrap';
      var label = document.createElement('span');
      label.textContent = t.discord_id + (t.note ? '  (' + t.note + ')' : '');
      var rm = document.createElement('button');
      rm.type = 'button'; rm.className = 'btn'; rm.textContent = 'Remove';
      rm.addEventListener('click', function () {
        rm.disabled = true;
        call('/api/admin/testers/remove', { discordId: t.discord_id }).then(refresh).catch(function (e) { say(e.message, true); rm.disabled = false; });
      });
      li.appendChild(label); li.appendChild(rm); listEl.appendChild(li);
    });
  }
  function refresh() { return call('/api/admin/testers').then(function (d) { render(d.testers || []); }); }

  addBtn.addEventListener('click', function () {
    say('');
    var id = idEl.value.trim();
    if (!id) { say('Enter a Discord ID.', true); return; }
    addBtn.disabled = true;
    call('/api/admin/testers/add', { discordId: id, note: noteEl.value.trim() })
      .then(function () { idEl.value = ''; noteEl.value = ''; say('Added.'); return refresh(); })
      .catch(function (e) { say(e.message, true); })
      .then(function () { addBtn.disabled = false; });
  });

  function showLogin(canLogin) {
    pane.textContent = '';
    var h = document.createElement('h2');
    h.id = 't-testers'; h.textContent = 'Staff login';
    var p = document.createElement('p');
    p.textContent = canLogin
      ? 'Enter the admin password to manage testers and codes.'
      : 'Admin login is not configured on the server yet.';
    pane.appendChild(h); pane.appendChild(p);
    if (!canLogin) return;

    var input = document.createElement('input');
    input.id = 'adminPassword'; input.className = 'nameinput'; input.type = 'password';
    input.maxLength = 200; input.autocomplete = 'current-password';
    input.placeholder = 'Admin password'; input.spellcheck = false;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn shop'; btn.textContent = 'Log in';
    var out = document.createElement('p');
    out.id = 'adminLoginMsg'; out.setAttribute('role', 'alert');
    pane.appendChild(input); pane.appendChild(btn); pane.appendChild(out);

    function submit() {
      if (!input.value) { out.textContent = 'Enter the password.'; out.style.color = '#ff5555'; return; }
      btn.disabled = true; out.textContent = '';
      call('/api/admin/login', { password: input.value })
        .then(function () { location.reload(); })
        .catch(function (e) { out.textContent = e.message; out.style.color = '#ff5555'; btn.disabled = false; input.select(); });
    }
    btn.addEventListener('click', submit);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    input.focus();
  }

  function addLogout() {
    var out = document.createElement('button');
    out.type = 'button'; out.className = 'btn'; out.textContent = 'Log out';
    out.style.marginLeft = '10px';
    out.addEventListener('click', function () {
      out.disabled = true;
      call('/api/admin/logout', {}).then(function () { location.reload(); })
        .catch(function () { out.disabled = false; });
    });
    var h = pane.querySelector('h2');
    if (h) h.appendChild(out); else pane.insertBefore(out, pane.firstChild);
  }

  call('/api/admin/me').then(function (d) {
    if (!d.admin) { showLogin(!!d.password); return; }
    isAdmin = true;
    paint();
    addLogout();
    refresh().catch(function (e) { say(e.message, true); });
    if (window.SGAdminOps) window.SGAdminOps.load();
  }).catch(function () { showLogin(true); });
})();
