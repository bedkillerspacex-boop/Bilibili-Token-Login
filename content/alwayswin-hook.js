(() => {
  'use strict';

  const CHANNEL = 'bili-token-login-alwayswin';
  const origFetch = window.fetch;

  if (typeof origFetch === 'function') {
    window.fetch = async function (...args) {
      const response = await origFetch.apply(this, args);
      try {
        const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
        if (reqUrl.includes('/cookie/api/token') && response.ok) {
          const cloned = response.clone();
          cloned.json().then((data) => {
            if (data && data.ok && data.token) {
              window.postMessage({
                channel: CHANNEL,
                type: 'captured-token',
                filename: data.filename || '',
                token: data.token,
                stats: data.stats || null,
                quota: data.quota || null
              }, location.origin);
            }
          }).catch(() => {});
        }
      } catch {
      }
      return response;
    };
  }

  function readTurnstileToken() {
    const input = document.querySelector('input[name="cf-turnstile-response"]');
    if (input && typeof input.value === 'string' && input.value.trim()) {
      return input.value.trim();
    }
    try {
      if (window.turnstile && typeof window.turnstile.getResponse === 'function') {
        const res = window.turnstile.getResponse();
        if (typeof res === 'string' && res.trim()) {
          return res.trim();
        }
      }
    } catch {
    }
    return '';
  }

  async function fetchStatusInPage(username, password) {
    let bearer = '';
    if (username && password) {
      const loginRes = await origFetch('/cookie/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const loginData = await loginRes.json().catch(() => ({}));
      if (!loginRes.ok) {
        return { ok: false, status: loginRes.status, error: loginData.error || loginData.message || `登录失败 (${loginRes.status})` };
      }
      bearer = loginData.token || loginData.access_token || loginData.ircToken || '';
    }

    const headers = {};
    if (bearer) {
      headers.Authorization = `Bearer ${bearer}`;
    }
    const statusRes = await origFetch('/cookie/api/status', { headers });
    const statusData = await statusRes.json().catch(() => ({}));
    return {
      ok: statusRes.ok && Boolean(statusData.ok !== false),
      status: statusRes.status,
      data: statusData,
      hasTurnstile: Boolean(readTurnstileToken())
    };
  }

  async function claimTokenInPage(username, password) {
    const turnstileToken = readTurnstileToken();
    if (!turnstileToken) {
      return { ok: false, status: 403, error: '请先在分发页完成 Cloudflare Turnstile 人机验证' };
    }
    const res = await origFetch('/cookie/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, turnstileToken })
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok && Boolean(data.ok),
      status: res.status,
      data
    };
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== location.origin) {
      return;
    }
    const msg = event.data;
    if (!msg || msg.channel !== CHANNEL || msg.direction !== 'to-main') {
      return;
    }

    let payload;
    try {
      if (msg.type === 'get-page-state') {
        payload = { ok: true, hasTurnstile: Boolean(readTurnstileToken()) };
      } else if (msg.type === 'fetch-status') {
        payload = await fetchStatusInPage(msg.username || '', msg.password || '');
      } else if (msg.type === 'claim-token') {
        payload = await claimTokenInPage(msg.username || '', msg.password || '');
      } else {
        return;
      }
    } catch (err) {
      payload = { ok: false, error: String(err?.message || err) };
    }

    window.postMessage({
      channel: CHANNEL,
      direction: 'to-bridge',
      id: msg.id,
      payload
    }, location.origin);
  });
})();
