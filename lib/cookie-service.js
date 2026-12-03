(() => {
  'use strict';

  const DEFAULT_DOMAINS = ['.bilibili.com', '.biligame.com', '.bilibili.cn', '.huasheng.cn'];

  function cookieUrl(domain) {
    const clean = String(domain || '.bilibili.com').replace(/^\./, '');
    return `https://${clean}/`;
  }

  function mapSameSite(sameSiteValue) {
    if (sameSiteValue === 'no_restriction' || sameSiteValue === 2) {
      return 'no_restriction';
    }
    if (sameSiteValue === 'strict' || sameSiteValue === 3) {
      return 'strict';
    }
    return 'lax';
  }

  async function clearDomains(domains = DEFAULT_DOMAINS) {
    if (!chrome?.cookies) {
      return 0;
    }
    const uniqueDomains = Array.from(new Set(domains.map((d) => String(d).replace(/^\./, ''))));
    let removed = 0;

    for (const domain of uniqueDomains) {
      const existing = await chrome.cookies.getAll({ domain });
      for (const cookie of existing) {
        const protocol = cookie.secure ? 'https' : 'http';
        const host = String(cookie.domain || domain).replace(/^\./, '');
        const url = `${protocol}://${host}${cookie.path || '/'}`;
        try {
          await chrome.cookies.remove({
            url,
            name: cookie.name,
            storeId: cookie.storeId
          });
          removed += 1;
        } catch {
        }
      }
    }
    return removed;
  }

  async function writeAccountCookies(account, options = {}) {
    if (!chrome?.cookies) {
      return { ok: false, error: 'cookies 权限不可用' };
    }
    const cookies = account?.cookies;
    if (!Array.isArray(cookies) || !cookies.length) {
      return { ok: false, error: '账号缺少可用 Cookie' };
    }

    const domains = Array.isArray(account?.domains) && account.domains.length
      ? account.domains
      : DEFAULT_DOMAINS;

    if (options.clearExisting !== false) {
      await clearDomains(domains);
    }

    let count = 0;
    let hasSessdata = false;

    for (const cookie of cookies) {
      if (!cookie || typeof cookie.name !== 'string' || typeof cookie.value !== 'string') {
        continue;
      }
      const targetDomains = Array.isArray(cookie.domains) && cookie.domains.length
        ? cookie.domains
        : domains;

      for (const domain of targetDomains) {
        try {
          const details = {
            url: cookieUrl(domain),
            name: cookie.name,
            value: cookie.value,
            path: '/',
            secure: Boolean(cookie.secure),
            httpOnly: Boolean(cookie.httpOnly)
          };
          if (domain) {
            details.domain = domain;
          }
          if (cookie.sameSite) {
            details.sameSite = mapSameSite(cookie.sameSite);
          }
          const exp = Number(cookie.expires);
          if (Number.isFinite(exp) && exp > 0) {
            details.expirationDate = exp;
          }
          await chrome.cookies.set(details);
          count += 1;
          if (cookie.name === 'SESSDATA') {
            hasSessdata = true;
          }
        } catch {
        }
      }
    }

    if (!count || !hasSessdata) {
      return { ok: false, error: 'SESSDATA Cookie 写入失败' };
    }

    return { ok: true, count };
  }

  async function getCurrentBrowserSession() {
    if (!chrome?.cookies) {
      return { loggedIn: false };
    }
    try {
      const cookies = await chrome.cookies.getAll({ domain: 'bilibili.com' });
      const sessdata = cookies.find((c) => c.name === 'SESSDATA');
      const dede = cookies.find((c) => c.name === 'DedeUserID');
      if (!sessdata || !sessdata.value) {
        return { loggedIn: false };
      }
      return {
        loggedIn: true,
        mid: dede?.value || '',
        sessdata: sessdata.value,
        expiresAt: Number(sessdata.expirationDate) || 0,
        cookieCount: cookies.length
      };
    } catch {
      return { loggedIn: false };
    }
  }

  async function reloadBilibiliTabs(openIfNone = false) {
    if (!chrome?.tabs) {
      return;
    }
    const tabs = await chrome.tabs.query({
      url: [
        'https://*.bilibili.com/*',
        'https://*.biligame.com/*',
        'https://*.bilibili.cn/*'
      ]
    });
    if (tabs.length > 0) {
      await Promise.all(
        tabs.map((tab) => (tab.id ? chrome.tabs.reload(tab.id).catch(() => {}) : Promise.resolve()))
      );
    } else if (openIfNone) {
      await chrome.tabs.create({ url: 'https://www.bilibili.com/' });
    }
  }

  globalThis.BiliCookieService = {
    clearDomains,
    writeAccountCookies,
    getCurrentBrowserSession,
    reloadBilibiliTabs
  };
})();
