(() => {
  'use strict';

  const DEFAULT_DOMAINS = ['.bilibili.com', '.biligame.com', '.bilibili.cn', '.huasheng.cn'];

  function parseCookieString(cookieStr) {
    if (typeof cookieStr !== 'string' || !cookieStr.trim()) {
      return [];
    }
    return cookieStr
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const eqIdx = part.indexOf('=');
        if (eqIdx <= 0) {
          return null;
        }
        return {
          name: part.slice(0, eqIdx).trim(),
          value: part.slice(eqIdx + 1).trim(),
          expires: 0,
          httpOnly: false,
          secure: false,
          sameSite: 0
        };
      })
      .filter(Boolean);
  }

  function cookiesFromToken(token) {
    const lists = [
      token?.cookie_info?.cookies,
      token?.raw?.data?.cookie_info?.cookies,
      token?.raw?.cookie_info?.cookies,
      token?.cookies,
      Array.isArray(token) ? token : null
    ];
    const list = lists.find(Array.isArray);
    if (list) {
      return list
        .filter((cookie) => cookie && typeof cookie.name === 'string' && typeof cookie.value === 'string')
        .map((cookie) => ({
          name: cookie.name,
          value: cookie.value,
          expires: Number(cookie.expires) || 0,
          httpOnly: Boolean(cookie.http_only ?? cookie.httpOnly),
          secure: Boolean(cookie.secure),
          sameSite: Number(cookie.same_site ?? cookie.sameSite) || 0
        }));
    }

    if (token?.cookie_map && typeof token.cookie_map === 'object') {
      return Object.entries(token.cookie_map)
        .filter(([name, value]) => typeof name === 'string' && typeof value === 'string')
        .map(([name, value]) => ({
          name,
          value,
          expires: 0,
          httpOnly: name === 'SESSDATA',
          secure: false,
          sameSite: 0
        }));
    }

    if (typeof token?.cookie === 'string') {
      return parseCookieString(token.cookie);
    }

    return [];
  }

  function domainsFromToken(token) {
    const lists = [
      token?.cookie_info?.domains,
      token?.raw?.data?.cookie_info?.domains,
      token?.raw?.cookie_info?.domains,
      token?.domains
    ];
    const list = lists.find(Array.isArray);
    const cleaned = list
      ? list.filter((domain) => typeof domain === 'string' && domain.trim())
      : [];
    return cleaned.length ? cleaned : [...DEFAULT_DOMAINS];
  }

  function extractSessdataExpiryFromValue(value) {
    if (typeof value !== 'string') {
      return 0;
    }
    const decoded = decodeURIComponent(value);
    const parts = decoded.split(',');
    if (parts.length >= 2) {
      const ts = Number(parts[1]);
      if (Number.isFinite(ts) && ts > 1_000_000_000) {
        return ts;
      }
    }
    return 0;
  }

  function parseTokenData(rawInput, sourceName = '') {
    let token = rawInput;
    if (typeof rawInput === 'string') {
      try {
        token = JSON.parse(rawInput);
      } catch {
        return { ok: false, error: 'JSON 解析失败，请检查格式' };
      }
    }

    if (!token || typeof token !== 'object') {
      return { ok: false, error: '无效的 Token 数据' };
    }

    if (token.ok && token.token && typeof token.token === 'object' && !token.cookie_info) {
      if (!sourceName && typeof token.filename === 'string') {
        sourceName = token.filename;
      }
      token = token.token;
    }

    const cookies = cookiesFromToken(token);
    const sessdata = cookies.find((cookie) => cookie.name === 'SESSDATA');
    if (!sessdata || !sessdata.value) {
      return { ok: false, error: '缺少 SESSDATA Cookie' };
    }

    const domains = domainsFromToken(token);
    const normalizedCookies = cookies.map((cookie) => ({
      ...cookie,
      domains
    }));

    const dedeCookie = normalizedCookies.find((cookie) => cookie.name === 'DedeUserID');
    const tokenInfo = token?.raw?.data?.token_info || token?.token_info || {};
    const mid = String(
      token?.mid ||
      tokenInfo?.mid ||
      dedeCookie?.value ||
      ''
    ).trim();

    const expiresAt =
      Number(sessdata.expires) ||
      extractSessdataExpiryFromValue(sessdata.value) ||
      0;

    const nowSec = Math.floor(Date.now() / 1000);
    const email = typeof token?.email === 'string' ? token.email.trim() : '';
    const region = String(tokenInfo?.region || tokenInfo?.store_region || token?.region || '').trim();
    const isNew = Boolean(token?.is_new ?? token?.raw?.data?.is_new);

    const id = mid || `sess_${sessdata.value.slice(0, 12)}`;
    const defaultLabel = mid
      ? `UID ${mid}`
      : email || sourceName.replace(/\.json$/i, '') || 'Bilibili 账号';

    return {
      ok: true,
      account: {
        id,
        mid,
        label: defaultLabel,
        note: '',
        email,
        region,
        isNew,
        expiresAt,
        expiresIn: Number(token?.expires_in ?? tokenInfo?.expires_in) || 0,
        accessToken: String(token?.access_token ?? tokenInfo?.access_token ?? ''),
        refreshToken: String(token?.refresh_token ?? tokenInfo?.refresh_token ?? ''),
        domains,
        cookies: normalizedCookies,
        importedAt: nowSec,
        lastUsedAt: 0,
        sourceName
      }
    };
  }

  function getExpiryStatus(expiresAt, nowMs = Date.now()) {
    const ts = Number(expiresAt) || 0;
    if (!ts) {
      return {
        state: 'unknown',
        label: '会话 / 未知',
        remainingText: '未提供过期时间',
        dateText: '—'
      };
    }

    const targetMs = ts * 1000;
    const diffMs = targetMs - nowMs;
    const date = new Date(targetMs);
    const pad = (n) => String(n).padStart(2, '0');
    const dateText = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

    if (diffMs <= 0) {
      const agoDays = Math.floor(Math.abs(diffMs) / 86400000);
      const agoHours = Math.floor((Math.abs(diffMs) % 86400000) / 3600000);
      const remainingText = agoDays > 0
        ? `已过期 ${agoDays} 天 ${agoHours} 小时`
        : `已过期 ${Math.max(1, agoHours)} 小时`;
      return {
        state: 'expired',
        label: '已过期',
        remainingText,
        dateText
      };
    }

    const days = Math.floor(diffMs / 86400000);
    const hours = Math.floor((diffMs % 86400000) / 3600000);
    const minutes = Math.floor((diffMs % 3600000) / 60000);

    let remainingText;
    if (days > 0) {
      remainingText = `剩余 ${days} 天 ${hours} 小时`;
    } else if (hours > 0) {
      remainingText = `剩余 ${hours} 小时 ${minutes} 分钟`;
    } else {
      remainingText = `剩余 ${Math.max(1, minutes)} 分钟`;
    }

    const isSoon = diffMs <= 7 * 86400000;
    return {
      state: isSoon ? 'expiring' : 'valid',
      label: isSoon ? '即将过期' : '有效',
      remainingText,
      dateText
    };
  }

  function formatCookieHeader(cookies) {
    if (!Array.isArray(cookies)) {
      return '';
    }
    return cookies
      .filter((c) => c && c.name && typeof c.value === 'string')
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
  }

  globalThis.BiliTokenParser = {
    DEFAULT_DOMAINS,
    cookiesFromToken,
    domainsFromToken,
    parseTokenData,
    getExpiryStatus,
    formatCookieHeader
  };
})();
