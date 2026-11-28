/* Join tab: type your Xbox gamertag, the Xbox friend bot sends you a friend request. */
(() => {
  'use strict';
  const input = document.getElementById('friendInput');
  const btn = document.getElementById('friendBtn');
  const msg = document.getElementById('friendMsg');
  if (!input || !btn || !msg) return;

  const GAMERTAG_RE = /^[A-Za-z0-9][A-Za-z0-9 ]{0,14}(#\d{1,10})?$/;   // same rule as the server
  const botName = () => (window.CONFIG && window.CONFIG.gamertag) || 'PremiumSkygen';
  const POLL_MS = 2500, POLL_TRIES = 30;                                // watch for about 75 seconds
  const SLOW_MS = 6000;                                                 // then say we are waiting on the bot
  const REQUEST_TIMEOUT_MS = 15000;
  let busy = false;
  // Cloudflare verification box: only drawn when the site has Turnstile switched on.
  let ts = null;
  const mountTs = () => (ts || (ts = (window.SGTurnstile ? window.SGTurnstile.mount(document.getElementById('friendTs')) : Promise.resolve({ enabled: false, token: () => '', reset() {} }))));
  input.addEventListener('focus', mountTs, { once: true });

  function say(text, kind) { msg.textContent = text; msg.className = 'friendmsg' + (kind ? ' ' + kind : ''); }

  const FAILURES = {
    not_found: 'We couldn’t find that gamertag. Check the spelling and try again.',
    blocked: 'Xbox wouldn’t let us send the request. Check that your privacy settings allow friend requests, or add %BOT% yourself.',
    error: 'Something went wrong on our side. Try again later, or add %BOT% yourself.',
  };

  // -> parsed JSON; throws with .status and .data so callers can tell a rate limit from a real failure
  async function api(url, body) {
    let res;
    try {
      res = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new Error('The site took too long to answer. Check your connection and try again.');
      throw new Error('Could not reach the site. Check your connection and try again.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Request failed (' + res.status + ')');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function submit() {
    if (busy) return;
    const name = input.value.trim().replace(/\s+/g, ' ');
    if (!GAMERTAG_RE.test(name)) {
      say('That doesn’t look like an Xbox gamertag. Use letters, numbers and spaces only (up to 15 characters).', 'bad');
      return;
    }
    busy = true; btn.disabled = true;
    const t = await mountTs();
    if (t.enabled && !t.token()) {
      say('Please wait for the verification box to finish, then press the button again.');
      busy = false; btn.disabled = false;
      return;
    }
    say('Sending request…');
    try {
      const made = await api('/api/friend-request', { gamertag: name, turnstile: t.token() });
      t.reset();

      // The friend bot picks the request up from a queue (usually within 10 seconds), so watch the
      // status until it reports back. A rate-limited status check is not a failure: keep waiting.
      let status = made.status, error = null;
      const started = Date.now();
      for (let i = 0; i < POLL_TRIES && (status === 'pending' || status === 'sending'); i++) {
        if (Date.now() - started >= SLOW_MS && status !== 'sending') {
          say('Waiting for the friend bot to pick this up…');
        }
        await sleep(POLL_MS);
        try {
          const s = await api('/api/friend-request/' + encodeURIComponent(made.id));
          status = s.status; error = s.error;
        } catch (err) {
          if (err.status !== 429) throw err;   // too many status checks: just wait for the next one
        }
      }

      if (status === 'sent') {
        say((made.duplicate ? 'A request was already sent to ' : 'Friend request sent to ') + name +
          '! Open Xbox, go to Friends, then Friend requests, and accept ' + botName() + '.', 'ok');
      } else if (status === 'failed') {
        say((FAILURES[error] || FAILURES.error).replace('%BOT%', botName()), 'bad');
      } else {
        say('Your request is in the queue, but the friend bot has not answered yet. Check Xbox in a few minutes — if nothing arrives, add ' + botName() + ' yourself.', 'bad');
      }
    } catch (err) {
      t.reset();
      if (err.data && err.data.captcha) say('Please tick the verification box, then press Send request again.', 'bad');
      else say(err.message, 'bad');
    } finally {
      busy = false; btn.disabled = false;
    }
  }

  btn.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
})();
