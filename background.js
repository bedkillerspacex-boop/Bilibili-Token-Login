importScripts('lib/token-parser.js');

const STORAGE_KEY_ACCOUNTS = 'bili_token_accounts';

async function saveCapturedToken(tokenObj, filename = '') {
  const parsed = globalThis.BiliTokenParser.parseTokenData(tokenObj, filename);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const data = await chrome.storage.local.get([STORAGE_KEY_ACCOUNTS]);
  const accounts = Array.isArray(data[STORAGE_KEY_ACCOUNTS]) ? data[STORAGE_KEY_ACCOUNTS] : [];
  const acc = parsed.account;
  const idx = accounts.findIndex((item) => item.id === acc.id);

  let status = 'added';
  if (idx >= 0) {
    const existing = accounts[idx];
    accounts[idx] = {
      ...acc,
      label: existing.label && existing.label !== `UID ${existing.mid}` ? existing.label : acc.label,
      note: existing.note || acc.note,
      lastUsedAt: existing.lastUsedAt || 0
    };
    status = 'updated';
  } else {
    accounts.unshift(acc);
  }

  await chrome.storage.local.set({ [STORAGE_KEY_ACCOUNTS]: accounts });

  try {
    await chrome.action.setBadgeBackgroundColor({ color: '#38d399' });
    await chrome.action.setBadgeText({ text: '+1' });
    setTimeout(() => {
      chrome.action.setBadgeText({ text: '' }).catch(() => {});
    }, 4000);
  } catch {
  }

  return { ok: true, status, account: acc };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') {
    return false;
  }

  if (message.type === 'alwayswin:save-token') {
    saveCapturedToken(message.token, message.filename || '')
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  return false;
});
