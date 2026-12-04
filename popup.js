(() => {
  'use strict';

  const STORAGE_KEY_ACCOUNTS = 'bili_token_accounts';
  const STORAGE_KEY_SETTINGS = 'bili_token_settings';
  const STORAGE_KEY_ALWAYSWIN = 'bili_alwayswin_creds';
  const ALWAYSWIN_API_BASE = 'https://alwayswin.firebounce.today/cookie/api';

  const { parseTokenData, getExpiryStatus, formatCookieHeader } = globalThis.BiliTokenParser;
  const { clearDomains, writeAccountCookies, getCurrentBrowserSession, reloadBilibiliTabs } = globalThis.BiliCookieService;

  const state = {
    accounts: [],
    settings: {
      reloadTabs: true
    },
    session: { loggedIn: false },
    filter: 'all',
    search: '',
    expandedIds: new Set(),
    editingAccountId: null
  };

  const els = {
    btnAlwayswin: document.getElementById('btn-alwayswin'),
    btnImportFile: document.getElementById('btn-import-file'),
    btnPasteJson: document.getElementById('btn-paste-json'),
    btnExport: document.getElementById('btn-export'),
    fileInput: document.getElementById('file-input'),
    sessionDot: document.getElementById('session-dot'),
    sessionTitle: document.getElementById('session-title'),
    sessionSub: document.getElementById('session-sub'),
    btnClearBrowser: document.getElementById('btn-clear-browser'),
    searchInput: document.getElementById('search-input'),
    filterTabs: document.getElementById('filter-tabs'),
    countAll: document.getElementById('count-all'),
    countValid: document.getElementById('count-valid'),
    countExpiring: document.getElementById('count-expiring'),
    countExpired: document.getElementById('count-expired'),
    accountList: document.getElementById('account-list'),
    emptyState: document.getElementById('empty-state'),
    optReloadTabs: document.getElementById('opt-reload-tabs'),
    footerStats: document.getElementById('footer-stats'),
    dropOverlay: document.getElementById('drop-overlay'),
    pasteModal: document.getElementById('paste-modal'),
    pasteTextarea: document.getElementById('paste-textarea'),
    btnClosePaste: document.getElementById('btn-close-paste'),
    btnCancelPaste: document.getElementById('btn-cancel-paste'),
    btnConfirmPaste: document.getElementById('btn-confirm-paste'),
    editModal: document.getElementById('edit-modal'),
    editLabelInput: document.getElementById('edit-label-input'),
    editNoteInput: document.getElementById('edit-note-input'),
    btnCloseEdit: document.getElementById('btn-close-edit'),
    btnCancelEdit: document.getElementById('btn-cancel-edit'),
    btnConfirmEdit: document.getElementById('btn-confirm-edit'),
    alwayswinModal: document.getElementById('alwayswin-modal'),
    btnCloseAlwayswin: document.getElementById('btn-close-alwayswin'),
    awStockLine: document.getElementById('aw-stock-line'),
    awQuotaLine: document.getElementById('aw-quota-line'),
    awUsername: document.getElementById('aw-username'),
    awPassword: document.getElementById('aw-password'),
    awRemember: document.getElementById('aw-remember'),
    awCheckLive: document.getElementById('aw-check-live'),
    btnAwRefresh: document.getElementById('btn-aw-refresh'),
    btnAwClaim: document.getElementById('btn-aw-claim'),
    toast: document.getElementById('toast')
  };

  let toastTimer = 0;
  function showToast(message, type = 'info') {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.className = `toast ${type}`;
    toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, 2600);
  }

  async function saveState() {
    await chrome.storage.local.set({
      [STORAGE_KEY_ACCOUNTS]: state.accounts,
      [STORAGE_KEY_SETTINGS]: state.settings
    });
  }

  async function loadState() {
    const data = await chrome.storage.local.get([STORAGE_KEY_ACCOUNTS, STORAGE_KEY_SETTINGS, STORAGE_KEY_ALWAYSWIN]);
    if (Array.isArray(data[STORAGE_KEY_ACCOUNTS])) {
      state.accounts = data[STORAGE_KEY_ACCOUNTS];
    }
    if (data[STORAGE_KEY_SETTINGS] && typeof data[STORAGE_KEY_SETTINGS] === 'object') {
      state.settings = { ...state.settings, ...data[STORAGE_KEY_SETTINGS] };
    }
    if (data[STORAGE_KEY_ALWAYSWIN] && typeof data[STORAGE_KEY_ALWAYSWIN] === 'object') {
      els.awUsername.value = data[STORAGE_KEY_ALWAYSWIN].username || '';
      els.awPassword.value = data[STORAGE_KEY_ALWAYSWIN].password || '';
      els.awRemember.checked = data[STORAGE_KEY_ALWAYSWIN].remember !== false;
      els.awCheckLive.checked = Boolean(data[STORAGE_KEY_ALWAYSWIN].checkLive);
    }
    els.optReloadTabs.checked = Boolean(state.settings.reloadTabs);
  }

  async function refreshBrowserSession() {
    state.session = await getCurrentBrowserSession();
    renderSessionBanner();
  }

  function renderSessionBanner() {
    const s = state.session;
    if (!s.loggedIn) {
      els.sessionDot.className = 'status-dot';
      els.sessionTitle.textContent = '当前浏览器未登录 Bilibili';
      els.sessionSub.textContent = '选择一个账号点击「登录」，即可写入 Cookie';
      els.btnClearBrowser.classList.add('hidden');
      return;
    }

    const expiry = getExpiryStatus(s.expiresAt);
    const matched = state.accounts.find((acc) => {
      const sess = acc.cookies?.find((c) => c.name === 'SESSDATA');
      return sess?.value === s.sessdata || (s.mid && acc.mid === s.mid);
    });

    const dotClass = expiry.state === 'expired'
      ? 'expired'
      : expiry.state === 'expiring'
        ? 'warning'
        : 'online';

    els.sessionDot.className = `status-dot ${dotClass}`;
    els.sessionTitle.textContent = matched
      ? `当前登录: ${matched.label} (UID ${s.mid || matched.mid || '?'})`
      : `当前登录: UID ${s.mid || '未知'}`;
    els.sessionSub.textContent = s.expiresAt
      ? `Cookie ${expiry.remainingText} (${expiry.dateText})`
      : `检测到 ${s.cookieCount} 个 Bilibili Cookie`;
    els.btnClearBrowser.classList.remove('hidden');
  }

  function isAccountActive(account) {
    if (!state.session.loggedIn) {
      return false;
    }
    const sess = account.cookies?.find((c) => c.name === 'SESSDATA');
    if (sess?.value && state.session.sessdata) {
      return sess.value === state.session.sessdata;
    }
    return Boolean(account.mid && state.session.mid && account.mid === state.session.mid);
  }

  function upsertAccounts(parsedList) {
    let added = 0;
    let updated = 0;

    for (const acc of parsedList) {
      const idx = state.accounts.findIndex((item) => item.id === acc.id);
      if (idx >= 0) {
        const existing = state.accounts[idx];
        state.accounts[idx] = {
          ...acc,
          label: existing.label && existing.label !== `UID ${existing.mid}` ? existing.label : acc.label,
          note: existing.note || acc.note,
          lastUsedAt: existing.lastUsedAt || 0
        };
        updated += 1;
      } else {
        state.accounts.unshift(acc);
        added += 1;
      }
    }

    return { added, updated };
  }

  function importRawJsonText(text, sourceName = '') {
    let parsedJson;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      return { ok: false, error: `${sourceName || '输入内容'}: JSON 格式错误` };
    }

    const items = Array.isArray(parsedJson) && !parsedJson.some((x) => x && typeof x.name === 'string' && typeof x.value === 'string')
      ? parsedJson
      : [parsedJson];

    const validAccounts = [];
    const errors = [];

    for (const item of items) {
      const res = parseTokenData(item, sourceName);
      if (res.ok) {
        validAccounts.push(res.account);
      } else {
        errors.push(res.error);
      }
    }

    if (!validAccounts.length) {
      return { ok: false, error: errors[0] || '未找到有效的 Bilibili Token' };
    }

    const stats = upsertAccounts(validAccounts);
    return { ok: true, ...stats, skipped: errors.length };
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) {
      return;
    }

    let totalAdded = 0;
    let totalUpdated = 0;
    let lastError = '';

    for (const file of files) {
      try {
        const text = await file.text();
        const res = importRawJsonText(text, file.name);
        if (res.ok) {
          totalAdded += res.added;
          totalUpdated += res.updated;
        } else {
          lastError = res.error;
        }
      } catch {
        lastError = `${file.name}: 读取失败`;
      }
    }

    if (totalAdded + totalUpdated > 0) {
      await saveState();
      render();
      showToast(`导入成功：新增 ${totalAdded} 个，更新 ${totalUpdated} 个`, 'success');
    } else if (lastError) {
      showToast(lastError, 'error');
    }
  }

  function createBadge(text, className) {
    const span = document.createElement('span');
    span.className = `badge ${className}`;
    span.textContent = text;
    return span;
  }

  function render() {
    const now = Date.now();
    const counts = { all: 0, valid: 0, expiring: 0, expired: 0 };

    const enriched = state.accounts.map((acc) => {
      const expiry = getExpiryStatus(acc.expiresAt, now);
      counts.all += 1;
      if (expiry.state === 'valid') counts.valid += 1;
      else if (expiry.state === 'expiring') counts.expiring += 1;
      else if (expiry.state === 'expired') counts.expired += 1;
      return { acc, expiry, active: isAccountActive(acc) };
    });

    els.countAll.textContent = String(counts.all);
    els.countValid.textContent = String(counts.valid);
    els.countExpiring.textContent = String(counts.expiring);
    els.countExpired.textContent = String(counts.expired);
    els.footerStats.textContent = `共 ${counts.all} 个账号`;

    const query = state.search.trim().toLowerCase();
    const filtered = enriched.filter(({ acc, expiry }) => {
      if (state.filter !== 'all' && expiry.state !== state.filter) {
        return false;
      }
      if (!query) {
        return true;
      }
      const haystack = [acc.label, acc.mid, acc.email, acc.note, acc.region]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });

    // Keep active account on top, then valid/expiring, then most recently imported
    filtered.sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return (b.acc.importedAt || 0) - (a.acc.importedAt || 0);
    });

    const cards = Array.from(els.accountList.querySelectorAll('.card'));
    for (const card of cards) {
      card.remove();
    }

    if (!filtered.length) {
      els.emptyState.classList.remove('hidden');
      if (state.accounts.length > 0) {
        els.emptyState.querySelector('.empty-title').textContent = '没有匹配的账号';
        els.emptyState.querySelector('.empty-desc').textContent = '请尝试清空搜索关键词或切换状态筛选';
      } else {
        els.emptyState.querySelector('.empty-title').textContent = '还没有保存任何账号';
        els.emptyState.querySelector('.empty-desc').textContent = '点击右上角「导入文件」或「粘贴」，也可以直接将 Token .json 文件拖拽到此窗口';
      }
      return;
    }

    els.emptyState.classList.add('hidden');

    const fragment = document.createDocumentFragment();
    for (const { acc, expiry, active } of filtered) {
      const card = document.createElement('article');
      card.className = `card${active ? ' is-active' : ''}`;

      // Top row
      const top = document.createElement('div');
      top.className = 'card-top';

      const ident = document.createElement('div');
      ident.className = 'card-ident';

      const titleRow = document.createElement('div');
      titleRow.className = 'card-title-row';

      const labelEl = document.createElement('span');
      labelEl.className = 'card-label';
      labelEl.textContent = acc.label || `UID ${acc.mid || '未知'}`;
      titleRow.append(labelEl);

      if (active) {
        titleRow.append(createBadge('当前登录', 'badge-active'));
      }
      if (acc.region) {
        titleRow.append(createBadge(acc.region, 'badge-region'));
      }

      const sub = document.createElement('div');
      sub.className = 'card-sub';
      const uidSpan = document.createElement('span');
      uidSpan.textContent = `UID: ${acc.mid || '未知'}`;
      sub.append(uidSpan);
      if (acc.email) {
        const emailSpan = document.createElement('span');
        emailSpan.textContent = acc.email;
        sub.append(emailSpan);
      }

      ident.append(titleRow, sub);

      if (acc.note) {
        const noteEl = document.createElement('div');
        noteEl.className = 'card-note';
        noteEl.textContent = acc.note;
        ident.append(noteEl);
      }

      const statusBadge = createBadge(expiry.label, `badge-${expiry.state}`);
      top.append(ident, statusBadge);

      // Expiry box
      const expiryBox = document.createElement('div');
      expiryBox.className = 'expiry-box';

      const expiryLeft = document.createElement('div');
      expiryLeft.className = 'expiry-left';

      const remEl = document.createElement('div');
      remEl.className = 'expiry-remaining';
      remEl.textContent = `SESSDATA: ${expiry.remainingText}`;

      const dateEl = document.createElement('div');
      dateEl.className = 'expiry-date';
      dateEl.textContent = `到期时间: ${expiry.dateText}`;

      expiryLeft.append(remEl, dateEl);

      const toggleDetailsBtn = document.createElement('button');
      toggleDetailsBtn.className = 'btn btn-ghost btn-xs';
      const isExpanded = state.expandedIds.has(acc.id);
      toggleDetailsBtn.textContent = isExpanded ? '收起 Cookie' : `查看 Cookie (${acc.cookies?.length || 0})`;
      toggleDetailsBtn.addEventListener('click', () => {
        if (state.expandedIds.has(acc.id)) {
          state.expandedIds.delete(acc.id);
        } else {
          state.expandedIds.add(acc.id);
        }
        render();
      });

      expiryBox.append(expiryLeft, toggleDetailsBtn);

      // Actions
      const actions = document.createElement('div');
      actions.className = 'card-actions';

      const leftActions = document.createElement('div');
      leftActions.className = 'card-actions-left';

      const loginBtn = document.createElement('button');
      loginBtn.className = 'btn btn-primary btn-xs';
      loginBtn.textContent = active ? '重新写入' : '一键登录';
      loginBtn.addEventListener('click', async () => {
        loginBtn.disabled = true;
        const result = await writeAccountCookies(acc, { clearExisting: true });
        loginBtn.disabled = false;
        if (!result.ok) {
          showToast(result.error || 'Cookie 写入失败', 'error');
          return;
        }
        acc.lastUsedAt = Math.floor(Date.now() / 1000);
        await saveState();
        await refreshBrowserSession();
        render();
        showToast(`已切换至 ${acc.label} (${result.count} 条 Cookie)`, 'success');
        if (state.settings.reloadTabs) {
          await reloadBilibiliTabs(true);
        }
      });

      const copyBtn = document.createElement('button');
      copyBtn.className = 'btn btn-ghost btn-xs';
      copyBtn.textContent = '复制 Cookie';
      copyBtn.addEventListener('click', async () => {
        const header = formatCookieHeader(acc.cookies);
        await navigator.clipboard.writeText(header);
        showToast('已复制 Cookie 字符串', 'success');
      });

      leftActions.append(loginBtn, copyBtn);

      const rightActions = document.createElement('div');
      rightActions.className = 'card-actions-right';

      const editBtn = document.createElement('button');
      editBtn.className = 'btn btn-ghost btn-xs';
      editBtn.textContent = '备注';
      editBtn.addEventListener('click', () => openEditModal(acc));

      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-danger-ghost btn-xs';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', async () => {
        state.accounts = state.accounts.filter((item) => item.id !== acc.id);
        state.expandedIds.delete(acc.id);
        await saveState();
        renderSessionBanner();
        render();
        showToast(`已删除 ${acc.label}`, 'info');
      });

      rightActions.append(editBtn, delBtn);
      actions.append(leftActions, rightActions);

      card.append(top, expiryBox, actions);

      // Expandable cookie list
      if (isExpanded) {
        const details = document.createElement('div');
        details.className = 'cookie-details';

        const domainsEl = document.createElement('div');
        domainsEl.className = 'cookie-domains';
        domainsEl.textContent = `生效域名: ${(acc.domains || []).join(', ')}`;
        details.append(domainsEl);

        for (const c of acc.cookies || []) {
          const row = document.createElement('div');
          row.className = 'cookie-row';

          const nameEl = document.createElement('span');
          nameEl.className = 'cookie-name';
          nameEl.textContent = c.name;

          const flags = [
            c.httpOnly ? 'HttpOnly' : null,
            c.secure ? 'Secure' : null
          ].filter(Boolean).join(' · ') || 'Standard';

          const flagsEl = document.createElement('span');
          flagsEl.className = 'cookie-flags';
          flagsEl.textContent = flags;

          const expStatus = getExpiryStatus(c.expires, now);
          const expEl = document.createElement('span');
          expEl.className = 'cookie-exp';
          expEl.textContent = expStatus.dateText;

          row.append(nameEl, flagsEl, expEl);
          details.append(row);
        }

        card.append(details);
      }

      fragment.append(card);
    }

    els.accountList.append(fragment);
  }

  function openPasteModal() {
    els.pasteTextarea.value = '';
    els.pasteModal.classList.remove('hidden');
    els.pasteTextarea.focus();
  }

  function closePasteModal() {
    els.pasteModal.classList.add('hidden');
  }

  function openEditModal(acc) {
    state.editingAccountId = acc.id;
    els.editLabelInput.value = acc.label || '';
    els.editNoteInput.value = acc.note || '';
    els.editModal.classList.remove('hidden');
    els.editLabelInput.focus();
  }

  function closeEditModal() {
    state.editingAccountId = null;
    els.editModal.classList.add('hidden');
  }

  async function saveAlwayswinCreds() {
    if (els.awRemember.checked) {
      await chrome.storage.local.set({
        [STORAGE_KEY_ALWAYSWIN]: {
          username: els.awUsername.value.trim(),
          password: els.awPassword.value,
          remember: true,
          checkLive: Boolean(els.awCheckLive.checked)
        }
      });
    } else {
      await chrome.storage.local.set({
        [STORAGE_KEY_ALWAYSWIN]: {
          username: '',
          password: '',
          remember: false,
          checkLive: Boolean(els.awCheckLive.checked)
        }
      });
    }
  }

  function formatAwError(status, data, fallback) {
    const map = {
      400: '请求格式错误或缺少 IRC 用户名/密码',
      401: 'IRC 用户名或密码错误',
      403: '账号已被封禁或无权限',
      410: 'Cookie 库存已空',
      429: '触发 QQ 号 / IP 速率限制或测活限流，请稍后再试'
    };
    return data?.error || data?.message || map[status] || fallback || `请求失败 (${status})`;
  }

  function renderAlwayswinStatus(data) {
    const stats = data?.stats;
    const quota = data?.quota;
    const ipQuota = data?.ipQuota;
    const user = data?.user;
    if (stats) {
      els.awStockLine.textContent = `库存: ${stats.remaining ?? '?'} / ${stats.total ?? '?'} (已领 ${stats.claimedTotal ?? 0})`;
    }
    const lines = [];
    if (quota) {
      const prefix = user?.qq ? `QQ ${user.qq} · ` : 'QQ ';
      lines.push(`${prefix}5m:${quota.used5m}/${quota.max5m} · 1h:${quota.used1h}/${quota.max1h} · 24h:${quota.used1d}/${quota.max1d}`);
    }
    if (ipQuota) {
      lines.push(`IP 5m:${ipQuota.used5m}/${ipQuota.max5m} · 1h:${ipQuota.used1h}/${ipQuota.max1h} · 24h:${ipQuota.used1d}/${ipQuota.max1d}`);
    }
    els.awQuotaLine.textContent = lines.length
      ? lines.join(' | ')
      : '输入 IRC 账号密码可查看个人 QQ 额度并直接获取小号';
  }

  async function refreshAlwayswinStatus() {
    const username = els.awUsername.value.trim();
    const password = els.awPassword.value;
    await saveAlwayswinCreds();

    els.awStockLine.textContent = '正在获取库存与额度...';
    try {
      let bearer = '';
      if (username && password) {
        const loginRes = await fetch(`${ALWAYSWIN_API_BASE}/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        const loginData = await loginRes.json().catch(() => ({}));
        if (loginRes.ok) {
          bearer = loginData.token || loginData.access_token || loginData.ircToken || '';
        } else {
          els.awQuotaLine.textContent = formatAwError(loginRes.status, loginData);
        }
      }

      const headers = {};
      if (bearer) {
        headers.Authorization = `Bearer ${bearer}`;
      }
      const statusRes = await fetch(`${ALWAYSWIN_API_BASE}/status`, { headers });
      const statusData = await statusRes.json().catch(() => ({}));
      if (!statusRes.ok || statusData.ok === false) {
        els.awStockLine.textContent = formatAwError(statusRes.status, statusData, '获取状态失败');
        return;
      }
      renderAlwayswinStatus(statusData);
    } catch (err) {
      els.awStockLine.textContent = '网络请求失败，请检查网络连接';
      els.awQuotaLine.textContent = String(err?.message || err);
    }
  }

  async function claimFromAlwayswin() {
    const username = els.awUsername.value.trim();
    const password = els.awPassword.value;
    if (!username || !password) {
      showToast('请先输入 AlwaysWin IRC 用户名和密码', 'error');
      return;
    }
    await saveAlwayswinCreds();

    els.btnAwClaim.disabled = true;
    els.btnAwClaim.textContent = els.awCheckLive.checked ? '测活获取中...' : '获取中...';
    try {
      const res = await fetch(`${ALWAYSWIN_API_BASE}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          checkLive: Boolean(els.awCheckLive.checked)
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !data?.token) {
        if (data?.stats || data?.quota || data?.ipQuota) {
          renderAlwayswinStatus(data);
        }
        showToast(formatAwError(res.status, data), 'error');
        return;
      }

      const parsed = parseTokenData(data.token, data.filename || 'alwayswin.json');
      if (!parsed.ok) {
        showToast(parsed.error || '返回 Token 解析失败', 'error');
        return;
      }

      const stats = upsertAccounts([parsed.account]);
      await saveState();
      render();
      renderAlwayswinStatus(data);
      showToast(
        `获取成功 (${stats.added ? '新增' : '更新'} UID ${parsed.account.mid || parsed.account.label})`,
        'success'
      );
    } catch {
      showToast('请求失败，请检查网络连接', 'error');
    } finally {
      els.btnAwClaim.disabled = false;
      els.btnAwClaim.textContent = '获取 1 个小号';
    }
  }

  function openAlwayswinModal() {
    els.alwayswinModal.classList.remove('hidden');
    refreshAlwayswinStatus();
  }

  function closeAlwayswinModal() {
    els.alwayswinModal.classList.add('hidden');
  }

  function bindEvents() {
    els.btnAlwayswin.addEventListener('click', openAlwayswinModal);
    els.btnCloseAlwayswin.addEventListener('click', closeAlwayswinModal);
    els.btnAwRefresh.addEventListener('click', refreshAlwayswinStatus);
    els.btnAwClaim.addEventListener('click', claimFromAlwayswin);

    els.btnImportFile.addEventListener('click', () => els.fileInput.click());
    els.fileInput.addEventListener('change', async (e) => {
      await handleFiles(e.target.files);
      els.fileInput.value = '';
    });

    els.btnPasteJson.addEventListener('click', openPasteModal);
    els.btnClosePaste.addEventListener('click', closePasteModal);
    els.btnCancelPaste.addEventListener('click', closePasteModal);
    els.btnConfirmPaste.addEventListener('click', async () => {
      const text = els.pasteTextarea.value.trim();
      if (!text) {
        showToast('请先粘贴 JSON 内容', 'error');
        return;
      }
      const res = importRawJsonText(text, '粘贴导入');
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      await saveState();
      closePasteModal();
      render();
      showToast(`导入成功：新增 ${res.added} 个，更新 ${res.updated} 个`, 'success');
    });

    els.btnCloseEdit.addEventListener('click', closeEditModal);
    els.btnCancelEdit.addEventListener('click', closeEditModal);
    els.btnConfirmEdit.addEventListener('click', async () => {
      const acc = state.accounts.find((item) => item.id === state.editingAccountId);
      if (acc) {
        const nextLabel = els.editLabelInput.value.trim();
        acc.label = nextLabel || (acc.mid ? `UID ${acc.mid}` : acc.label);
        acc.note = els.editNoteInput.value.trim();
        await saveState();
        renderSessionBanner();
        render();
        showToast('账号备注已更新', 'success');
      }
      closeEditModal();
    });

    els.btnExport.addEventListener('click', () => {
      if (!state.accounts.length) {
        showToast('没有可导出的账号', 'error');
        return;
      }
      const payload = JSON.stringify(state.accounts, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bilibili-token-accounts-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出账号备份 JSON', 'success');
    });

    els.btnClearBrowser.addEventListener('click', async () => {
      const removed = await clearDomains();
      await refreshBrowserSession();
      render();
      showToast(`已清除 ${removed} 条 Bilibili Cookie`, 'info');
      if (state.settings.reloadTabs) {
        await reloadBilibiliTabs(false);
      }
    });

    els.searchInput.addEventListener('input', (e) => {
      state.search = e.target.value;
      render();
    });

    els.filterTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-tab');
      if (!btn) return;
      state.filter = btn.dataset.filter || 'all';
      for (const tab of els.filterTabs.querySelectorAll('.filter-tab')) {
        tab.classList.toggle('active', tab === btn);
      }
      render();
    });

    els.optReloadTabs.addEventListener('change', async (e) => {
      state.settings.reloadTabs = Boolean(e.target.checked);
      await saveState();
    });

    // Drag and drop JSON files anywhere in popup
    let dragDepth = 0;
    document.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth += 1;
      els.dropOverlay.classList.remove('hidden');
    });
    document.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    document.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        els.dropOverlay.classList.add('hidden');
      }
    });
    document.addEventListener('drop', async (e) => {
      e.preventDefault();
      dragDepth = 0;
      els.dropOverlay.classList.add('hidden');
      if (e.dataTransfer?.files?.length) {
        await handleFiles(e.dataTransfer.files);
      }
    });
  }

  async function init() {
    bindEvents();
    await loadState();
    await refreshBrowserSession();
    render();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[STORAGE_KEY_ACCOUNTS]) {
        state.accounts = Array.isArray(changes[STORAGE_KEY_ACCOUNTS].newValue)
          ? changes[STORAGE_KEY_ACCOUNTS].newValue
          : [];
        renderSessionBanner();
        render();
      }
    });
  }

  init();
})();
