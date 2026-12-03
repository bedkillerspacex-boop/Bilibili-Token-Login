(() => {
  'use strict';

  const CHANNEL = 'bili-token-login-alwayswin';
  const pending = new Map();

  function showPageToast(text, isError = false) {
    const existing = document.getElementById('bili-token-login-toast');
    if (existing) {
      existing.remove();
    }
    const el = document.createElement('div');
    el.id = 'bili-token-login-toast';
    el.textContent = text;
    el.style.cssText = [
      'position:fixed',
      'right:18px',
      'bottom:18px',
      'z-index:2147483647',
      'padding:10px 14px',
      'border-radius:10px',
      'font-size:13px',
      'font-weight:600',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
      'color:#eef1f8',
      `background:${isError ? '#3b1822' : '#16252c'}`,
      `border:1px solid ${isError ? '#f87171' : '#38d399'}`,
      'box-shadow:0 8px 24px rgba(0,0,0,0.45)',
      'pointer-events:none'
    ].join(';');
    (document.body || document.documentElement).append(el);
    setTimeout(() => el.remove(), 3500);
  }

  function callMain(type, extra = {}) {
    return new Promise((resolve) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({ ok: false, error: '页面响应超时' });
      }, 15000);
      pending.set(id, { resolve, timer });
      window.postMessage({
        channel: CHANNEL,
        direction: 'to-main',
        type,
        id,
        ...extra
      }, location.origin);
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) {
      return;
    }
    const msg = event.data;
    if (!msg || msg.channel !== CHANNEL) {
      return;
    }

    if (msg.direction === 'to-bridge' && msg.id) {
      const entry = pending.get(msg.id);
      if (entry) {
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        entry.resolve(msg.payload);
      }
      return;
    }

    if (msg.type === 'captured-token' && msg.token) {
      chrome.runtime.sendMessage({
        type: 'alwayswin:save-token',
        token: msg.token,
        filename: msg.filename || ''
      }).then((res) => {
        if (res?.ok) {
          const uid = res.account?.mid || res.account?.label || '';
          showPageToast(`已自动保存到 Bilibili Token Login${uid ? ` (UID ${uid})` : ''}`);
        }
      }).catch(() => {});
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') {
      return false;
    }
    if (message.type === 'alwayswin:get-page-state') {
      callMain('get-page-state').then(sendResponse);
      return true;
    }
    if (message.type === 'alwayswin:fetch-status') {
      callMain('fetch-status', {
        username: message.username || '',
        password: message.password || ''
      }).then(sendResponse);
      return true;
    }
    if (message.type === 'alwayswin:claim-token') {
      callMain('claim-token', {
        username: message.username || '',
        password: message.password || ''
      }).then(sendResponse);
      return true;
    }
    return false;
  });
})();
