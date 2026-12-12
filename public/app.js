(() => {
  const state = {
    status: null,
    repos: [],
    filtered: [],
    selected: new Set(),
    search: '',
    visibility: 'all',
    type: 'all',
    inactivity: 'all',
    sortBy: 'pushed',
    sortDir: 'desc',
    dryRun: true,
    protectStarred: true,
    pendingAction: null,
    pendingRepos: [],
    lastToggledRepo: null,
    isExecuting: false,
    viewMode: 'table',
    onlyRecommended: false,
    showDismissedRecs: false,
    dismissedRecs: new Set(),
  };

  function loadDismissedRecs() {
    try {
      const raw = localStorage.getItem('gh-cleaner-dismissed-recs');
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        state.dismissedRecs = new Set(parsed.filter((item) => typeof item === 'string'));
      }
    } catch {
      state.dismissedRecs = new Set();
    }
  }

  function saveDismissedRecs() {
    try {
      localStorage.setItem('gh-cleaner-dismissed-recs', JSON.stringify(Array.from(state.dismissedRecs)));
    } catch {
      // ignore storage errors
    }
  }

  function isRecommended(repo) {
    return Boolean(repo?.recommendation) && !state.dismissedRecs.has(repo.nameWithOwner);
  }

  const INACTIVITY_MONTHS = { all: 0, '3m': 3, '6m': 6, '1y': 12, '2y': 24 };

  // Official GitHub Linguist colors (gh repo list --json primaryLanguage omits .color)
  const LANGUAGE_COLORS = {
    JavaScript: '#f1e05a',
    TypeScript: '#3178c6',
    Python: '#3572A5',
    Java: '#b07219',
    'C#': '#178600',
    'C++': '#f34b7d',
    C: '#555555',
    Go: '#00ADD8',
    Rust: '#dea584',
    PHP: '#4F5D95',
    Ruby: '#701516',
    Swift: '#F05138',
    Kotlin: '#A97BFF',
    Dart: '#00B4AB',
    HTML: '#e34c26',
    CSS: '#563d7c',
    SCSS: '#c6538c',
    Vue: '#41b883',
    Svelte: '#ff3e00',
    Astro: '#ff5a03',
    Shell: '#89e051',
    PowerShell: '#012456',
    Dockerfile: '#384d54',
    HCL: '#844FBA',
    Makefile: '#427819',
    Lua: '#000080',
    Elixir: '#6e4a7e',
    Scala: '#c22d40',
    R: '#198CE7',
    'Jupyter Notebook': '#DA5B0B',
    SQL: '#e38c00',
    PLpgSQL: '#336790',
    MDX: '#fcb32c',
    Markdown: '#083fa1',
    Batchfile: '#C1F12E',
    'Objective-C': '#438eff',
    Zig: '#ec915c',
    Nix: '#7e7eff',
  };

  function getLanguageColor(primaryLanguage) {
    if (!primaryLanguage) return null;
    if (primaryLanguage.color) return primaryLanguage.color;
    const name = primaryLanguage.name;
    if (!name) return null;
    if (LANGUAGE_COLORS[name]) return LANGUAGE_COLORS[name];
    // Deterministic fallback color for uncommon languages
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = (hash * 31 + name.charCodeAt(i)) | 0;
    }
    const hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 58%, 48%)`;
  }

  const ACTION_META = {
    delete: { title: 'Apagar repositórios', buttonLabel: 'Apagar selecionados', danger: true, verb: 'apagar permanentemente' },
    archive: { title: 'Arquivar repositórios', buttonLabel: 'Arquivar', danger: false, verb: 'arquivar' },
    unarchive: { title: 'Desarquivar repositórios', buttonLabel: 'Desarquivar', danger: false, verb: 'desarquivar' },
    'make-private': { title: 'Tornar privados', buttonLabel: 'Tornar privado', danger: false, verb: 'tornar privados' },
    'make-public': { title: 'Tornar públicos', buttonLabel: 'Tornar público', danger: true, verb: 'tornar públicos' },
  };

  function getSelectedRepoObjects() {
    return state.repos.filter((r) => state.selected.has(r.nameWithOwner));
  }

  function filterEligibleRepos(actionId, selectedRepos) {
    switch (actionId) {
      case 'archive':
        return selectedRepos.filter((r) => !r.isArchived);
      case 'unarchive':
        return selectedRepos.filter((r) => Boolean(r.isArchived));
      case 'make-private':
        return selectedRepos.filter((r) => !r.isPrivate);
      case 'make-public':
        return selectedRepos.filter((r) => Boolean(r.isPrivate));
      case 'delete':
      default:
        return selectedRepos.slice();
    }
  }

  const el = {
    authBadge: document.getElementById('authBadge'),
    navSep: document.getElementById('navSep'),
    loginBtn: document.getElementById('loginBtn'),
    logoutBtn: document.getElementById('logoutBtn'),
    exitDemoBtn: document.getElementById('exitDemoBtn'),
    welcomeScreen: document.getElementById('welcomeScreen'),
    welcomeTitle: document.getElementById('welcomeTitle'),
    welcomeDesc: document.getElementById('welcomeDesc'),
    welcomeAlert: document.getElementById('welcomeAlert'),
    welcomeLoginBtn: document.getElementById('welcomeLoginBtn'),
    welcomeDemoBtn: document.getElementById('welcomeDemoBtn'),
    workspaceView: document.getElementById('workspaceView'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeToggleIcon: document.getElementById('themeToggleIcon'),
    dryRunSwitch: document.getElementById('dryRunSwitch'),
    dryRunSub: document.getElementById('dryRunSub'),
    dryRunToggle: document.getElementById('dryRunToggle'),
    protectStarredToggle: document.getElementById('protectStarredToggle'),
    refreshBtn: document.getElementById('refreshBtn'),
    demoResetBtn: document.getElementById('demoResetBtn'),
    statusBanner: document.getElementById('statusBanner'),
    statTotal: document.getElementById('statTotal'),
    statFiltered: document.getElementById('statFiltered'),
    statSelected: document.getElementById('statSelected'),
    statForks: document.getElementById('statForks'),
    statArchived: document.getElementById('statArchived'),
    statSelectedSize: document.getElementById('statSelectedSize'),
    searchInput: document.getElementById('searchInput'),
    searchKbd: document.getElementById('searchKbd'),
    recommendedToggleBtn: document.getElementById('recommendedToggleBtn'),
    recommendedCountBadge: document.getElementById('recommendedCountBadge'),
    filtersToggleBtn: document.getElementById('filtersToggleBtn'),
    filtersPanel: document.getElementById('filtersPanel'),
    activeFiltersBadge: document.getElementById('activeFiltersBadge'),
    sortSelect: document.getElementById('sortSelect'),
    sortHeaders: Array.from(document.querySelectorAll('.sort-header[data-sort]')),
    chips: Array.from(document.querySelectorAll('.chip[data-type]')),
    visibilityChips: Array.from(document.querySelectorAll('.chip[data-visibility]')),
    inactivityChips: Array.from(document.querySelectorAll('.chip[data-inactivity]')),
    clearFiltersBtn: document.getElementById('clearFiltersBtn'),
    toggleDismissedBtn: document.getElementById('toggleDismissedBtn'),
    selectAllFilteredBtn: document.getElementById('selectAllFilteredBtn'),
    clearSelectionBtn: document.getElementById('clearSelectionBtn'),
    masterCheckbox: document.getElementById('masterCheckbox'),
    tableFrame: document.getElementById('tableFrame'),
    repoTableBody: document.getElementById('repoTableBody'),
    repoGrid: document.getElementById('repoGrid'),
    viewToggleBtns: Array.from(document.querySelectorAll('.view-toggle__btn[data-view]')),
    bulkBar: document.getElementById('bulkBar'),
    bulkCount: document.getElementById('bulkCount'),
    bulkModeBadge: document.getElementById('bulkModeBadge'),
    bulkButtons: Array.from(document.querySelectorAll('.bulk-actions button[data-action]')),
    modalBackdrop: document.getElementById('modalBackdrop'),
    modalTitle: document.getElementById('modalTitle'),
    modalSummary: document.getElementById('modalSummary'),
    modalWarning: document.getElementById('modalWarning'),
    modalRepoList: document.getElementById('modalRepoList'),
    deleteConfirmBox: document.getElementById('deleteConfirmBox'),
    deleteConfirmInput: document.getElementById('deleteConfirmInput'),
    copyDeleteWordBtn: document.getElementById('copyDeleteWordBtn'),
    progressWrap: document.getElementById('progressWrap'),
    progressLabel: document.getElementById('progressLabel'),
    progressPercent: document.getElementById('progressPercent'),
    progressBarFill: document.getElementById('progressBarFill'),
    executionResults: document.getElementById('executionResults'),
    modalCloseBtn: document.getElementById('modalCloseBtn'),
    modalCancelBtn: document.getElementById('modalCancelBtn'),
    modalConfirmBtn: document.getElementById('modalConfirmBtn'),
    loginModalBackdrop: document.getElementById('loginModalBackdrop'),
    loginModalCloseBtn: document.getElementById('loginModalCloseBtn'),
    loginModalCancelBtn: document.getElementById('loginModalCancelBtn'),
    startDeviceLoginBtn: document.getElementById('startDeviceLoginBtn'),
    deviceCodeBox: document.getElementById('deviceCodeBox'),
    deviceCodeValue: document.getElementById('deviceCodeValue'),
    copyDeviceCodeBtn: document.getElementById('copyDeviceCodeBtn'),
    deviceCodeLink: document.getElementById('deviceCodeLink'),
    deviceLoginStatus: document.getElementById('deviceLoginStatus'),
    tokenInput: document.getElementById('tokenInput'),
    tokenLoginBtn: document.getElementById('tokenLoginBtn'),
    tokenLoginStatus: document.getElementById('tokenLoginStatus'),
    logoutModalBackdrop: document.getElementById('logoutModalBackdrop'),
    logoutModalSummary: document.getElementById('logoutModalSummary'),
    logoutModalCloseBtn: document.getElementById('logoutModalCloseBtn'),
    logoutModalCancelBtn: document.getElementById('logoutModalCancelBtn'),
    logoutModalConfirmBtn: document.getElementById('logoutModalConfirmBtn'),
    toast: document.getElementById('toast'),
    toastText: document.getElementById('toastText'),
    toastActionBtn: document.getElementById('toastActionBtn'),
    toastCloseBtn: document.getElementById('toastCloseBtn'),
  };

  let devicePollTimer = null;
  let toastTimer = null;
  let toastActionHandler = null;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatSizeKb(kb) {
    const val = Number(kb) || 0;
    if (val < 1024) return `${val} KB`;
    const mb = val / 1024;
    if (mb < 1024) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  }

  function formatRelativeDate(isoDate) {
    if (!isoDate) return '—';
    const ts = Date.parse(isoDate);
    if (Number.isNaN(ts)) return '—';
    const diffDays = Math.max(0, Math.floor((Date.now() - ts) / (24 * 60 * 60 * 1000)));
    if (diffDays === 0) return 'hoje';
    if (diffDays === 1) return 'ontem';
    if (diffDays < 30) return `há ${diffDays}d`;
    const months = Math.floor(diffDays / 30);
    if (months < 12) return `há ${months}m`;
    const years = Math.floor(diffDays / 365);
    return `há ${years}a`;
  }

  function isProtected(repo) {
    return state.protectStarred && (repo.stargazerCount || 0) > 0;
  }

  function showBanner(kind, html) {
    el.statusBanner.className = `banner banner--${kind}`;
    el.statusBanner.innerHTML = html;
    el.statusBanner.classList.remove('hidden');
  }

  function setAuthBadge(kind, text) {
    el.authBadge.className = `status-pill status-pill--${kind}`;
    const span = el.authBadge.querySelector('.status-pill__text');
    if (span) span.textContent = text;
    else el.authBadge.textContent = text;
  }

  function hideBanner() {
    el.statusBanner.classList.add('hidden');
  }

  function hideToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastActionHandler = null;
    if (el.toast) el.toast.classList.add('hidden');
  }

  function showToast(message, { actionLabel = '', onAction = null, durationMs = 4800 } = {}) {
    if (!el.toast) return;
    if (toastTimer) clearTimeout(toastTimer);
    el.toastText.textContent = message;
    if (actionLabel && typeof onAction === 'function') {
      toastActionHandler = onAction;
      el.toastActionBtn.textContent = actionLabel;
      el.toastActionBtn.classList.remove('hidden');
    } else {
      toastActionHandler = null;
      el.toastActionBtn.classList.add('hidden');
    }
    el.toast.classList.remove('hidden');
    toastTimer = setTimeout(hideToast, durationMs);
  }

  function countPanelFilters() {
    let n = 0;
    if (state.type !== 'all') n++;
    if (state.visibility !== 'all') n++;
    if (state.inactivity !== 'all') n++;
    return n;
  }

  function hasActiveFilters() {
    return state.search.trim() !== '' || state.onlyRecommended || countPanelFilters() > 0;
  }

  function renderFilterIndicators() {
    const active = hasActiveFilters();
    const panelCount = countPanelFilters();
    const recommendedTotal = state.repos.filter((r) => isRecommended(r)).length;
    const dismissedInList = state.repos.filter(
      (r) => Boolean(r.recommendation) && state.dismissedRecs.has(r.nameWithOwner)
    ).length;
    if (el.clearFiltersBtn) {
      el.clearFiltersBtn.classList.toggle('hidden', !active);
    }
    if (el.toggleDismissedBtn) {
      const showBtn = state.onlyRecommended && dismissedInList > 0;
      el.toggleDismissedBtn.classList.toggle('hidden', !showBtn);
      if (showBtn) {
        el.toggleDismissedBtn.classList.toggle('is-active', state.showDismissedRecs);
        el.toggleDismissedBtn.setAttribute('aria-pressed', String(state.showDismissedRecs));
        setButtonLabel(
          el.toggleDismissedBtn,
          state.showDismissedRecs
            ? `Voltar às sugestões`
            : `Ver ignorados (${dismissedInList})`
        );
      } else {
        state.showDismissedRecs = false;
      }
    }
    if (el.activeFiltersBadge) {
      el.activeFiltersBadge.textContent = String(panelCount);
      el.activeFiltersBadge.classList.toggle('hidden', panelCount === 0);
    }
    if (el.filtersToggleBtn) {
      el.filtersToggleBtn.classList.toggle('has-active', panelCount > 0);
    }
    if (el.recommendedCountBadge) {
      el.recommendedCountBadge.textContent = String(recommendedTotal);
      el.recommendedCountBadge.classList.toggle('hidden', recommendedTotal === 0);
    }
    if (el.recommendedToggleBtn) {
      el.recommendedToggleBtn.classList.toggle('is-active', state.onlyRecommended);
      el.recommendedToggleBtn.setAttribute('aria-pressed', String(state.onlyRecommended));
      el.recommendedToggleBtn.disabled =
        recommendedTotal === 0 && dismissedInList === 0 && !state.onlyRecommended;
    }
    if (el.searchKbd) {
      el.searchKbd.classList.toggle('hidden', state.search.length > 0);
    }
  }

  function dismissRecommendation(repoKey) {
    if (!repoKey) return;
    state.dismissedRecs.add(repoKey);
    saveDismissedRecs();
    applyFilters();
    showToast(`${repoKey} removido das sugestões.`, {
      actionLabel: 'Desfazer',
      onAction: () => {
        state.dismissedRecs.delete(repoKey);
        saveDismissedRecs();
        hideToast();
        applyFilters();
      },
    });
  }

  function restoreSingleRecommendation(repoKey) {
    if (!repoKey) return;
    state.dismissedRecs.delete(repoKey);
    saveDismissedRecs();
    const remainingDismissed = state.repos.filter(
      (r) => Boolean(r.recommendation) && state.dismissedRecs.has(r.nameWithOwner)
    ).length;
    if (remainingDismissed === 0) {
      state.showDismissedRecs = false;
    }
    applyFilters();
  }

  function resetAllFilters() {
    state.search = '';
    state.visibility = 'all';
    state.inactivity = 'all';
    state.type = 'all';
    state.onlyRecommended = false;
    state.showDismissedRecs = false;
    el.searchInput.value = '';
    el.chips.forEach((c) => c.classList.toggle('active', c.dataset.type === 'all'));
    el.visibilityChips.forEach((c) => c.classList.toggle('active', c.dataset.visibility === 'all'));
    el.inactivityChips.forEach((c) => c.classList.toggle('active', c.dataset.inactivity === 'all'));
    applyFilters();
  }

  function renderDryRunIndicator() {
    if (!el.dryRunSwitch || !el.dryRunSub) return;
    if (state.dryRun) {
      el.dryRunSwitch.classList.remove('switch-control--danger');
      el.dryRunSub.textContent = 'Sem alterar repos';
    } else {
      el.dryRunSwitch.classList.add('switch-control--danger');
      el.dryRunSub.textContent = 'Modo real ativo';
    }
  }

  function renderSortHeaders() {
    const sortVal = `${state.sortBy}:${state.sortDir}`;
    if (el.sortSelect && el.sortSelect.value !== sortVal) {
      const hasOpt = Array.from(el.sortSelect.options).some((o) => o.value === sortVal);
      if (hasOpt) el.sortSelect.value = sortVal;
    }

    el.sortHeaders.forEach((btn) => {
      const field = btn.dataset.sort;
      const th = btn.closest('th');
      const icon = btn.querySelector('.sort-header__icon');
      const active = field === state.sortBy;
      btn.classList.toggle('is-active', active);
      if (th) {
        th.setAttribute(
          'aria-sort',
          active ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
        );
      }
      if (icon) {
        icon.className = active
          ? state.sortDir === 'asc'
            ? 'ph ph-caret-up sort-header__icon'
            : 'ph ph-caret-down sort-header__icon'
          : 'ph ph-caret-up-down sort-header__icon';
      }
    });
  }

  function toggleRepoSelection(repoKey, { forceChecked = null, shiftKey = false } = {}) {
    const repo = state.repos.find((r) => r.nameWithOwner === repoKey);
    if (!repo) return;

    if (isProtected(repo)) {
      showToast(
        `${repo.name} está protegido por ter ${repo.stargazerCount} estrela(s).`,
        {
          actionLabel: 'Destravar estrelas',
          onAction: () => {
            state.protectStarred = false;
            el.protectStarredToggle.checked = false;
            state.selected.add(repoKey);
            state.lastToggledRepo = repoKey;
            hideToast();
            render();
          },
        }
      );
      return;
    }

    const willSelect = forceChecked !== null ? Boolean(forceChecked) : !state.selected.has(repoKey);

    if (shiftKey && state.lastToggledRepo) {
      const lastIdx = state.filtered.findIndex((r) => r.nameWithOwner === state.lastToggledRepo);
      const currIdx = state.filtered.findIndex((r) => r.nameWithOwner === repoKey);
      if (lastIdx !== -1 && currIdx !== -1) {
        const start = Math.min(lastIdx, currIdx);
        const end = Math.max(lastIdx, currIdx);
        for (let i = start; i <= end; i++) {
          const item = state.filtered[i];
          if (isProtected(item)) continue;
          if (willSelect) state.selected.add(item.nameWithOwner);
          else state.selected.delete(item.nameWithOwner);
        }
        state.lastToggledRepo = repoKey;
        render();
        return;
      }
    }

    if (willSelect) state.selected.add(repoKey);
    else state.selected.delete(repoKey);
    state.lastToggledRepo = repoKey;
    render();
  }

  function applyFilters() {
    const q = state.search.trim().toLowerCase();
    const months = INACTIVITY_MONTHS[state.inactivity] || 0;
    const now = Date.now();
    const thresholdMs = months * 30.4375 * 24 * 60 * 60 * 1000;

    const list = state.repos.filter((repo) => {
      if (q) {
        const name = (repo.nameWithOwner || repo.name || '').toLowerCase();
        const desc = (repo.description || '').toLowerCase();
        const lang = (repo.primaryLanguage?.name || '').toLowerCase();
        if (!name.includes(q) && !desc.includes(q) && !lang.includes(q)) return false;
      }
      if (state.onlyRecommended) {
        if (!repo.recommendation) return false;
        const isDismissed = state.dismissedRecs.has(repo.nameWithOwner);
        if (state.showDismissedRecs ? !isDismissed : isDismissed) return false;
      }
      if (state.visibility === 'private' && !repo.isPrivate) return false;
      if (state.visibility === 'public' && repo.isPrivate) return false;
      if (state.type === 'forks' && !repo.isFork) return false;
      if (state.type === 'sources' && repo.isFork) return false;
      if (state.type === 'archived' && !repo.isArchived) return false;
      if (state.type === 'active' && repo.isArchived) return false;

      if (months > 0) {
        const ts = Date.parse(repo.pushedAt || repo.updatedAt || repo.createdAt || '');
        if (!Number.isNaN(ts) && now - ts < thresholdMs) return false;
      }
      return true;
    });

    const dir = state.sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (state.onlyRecommended) {
        const aDismissed = state.dismissedRecs.has(a.nameWithOwner) ? 1 : 0;
        const bDismissed = state.dismissedRecs.has(b.nameWithOwner) ? 1 : 0;
        if (aDismissed !== bDismissed) return aDismissed - bDismissed;
        const scoreCmp = (b.recommendation?.score || 0) - (a.recommendation?.score || 0);
        if (scoreCmp !== 0) return scoreCmp;
      }
      let cmp = 0;
      if (state.sortBy === 'name') {
        cmp = (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
      } else if (state.sortBy === 'stars') {
        cmp = (a.stargazerCount || 0) - (b.stargazerCount || 0);
      } else if (state.sortBy === 'size') {
        cmp = (a.diskUsage || 0) - (b.diskUsage || 0);
      } else {
        cmp = Date.parse(a.pushedAt || a.updatedAt || 0) - Date.parse(b.pushedAt || b.updatedAt || 0);
      }
      return cmp === 0 ? (a.name || '').localeCompare(b.name || '') : cmp * dir;
    });

    state.filtered = list;
    render();
  }

  function renderStats() {
    el.statTotal.textContent = String(state.repos.length);
    el.statFiltered.textContent = String(state.filtered.length);
    el.statSelected.textContent = String(state.selected.size);
    el.statForks.textContent = String(state.repos.filter((r) => r.isFork).length);
    el.statArchived.textContent = String(state.repos.filter((r) => r.isArchived).length);

    let selectedKb = 0;
    for (const repo of state.repos) {
      if (state.selected.has(repo.nameWithOwner)) {
        selectedKb += repo.diskUsage || 0;
      }
    }
    el.statSelectedSize.textContent = formatSizeKb(selectedKb);
  }

  function setButtonLabel(btn, text) {
    const label = btn.querySelector('.btn__label');
    if (label) label.textContent = text;
    else btn.textContent = text;
  }

  function applyTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('gh-cleaner-theme', next);
    } catch {
      // ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', next === 'dark' ? '#0f1115' : '#ffffff');
    }
    if (el.themeToggleIcon && el.themeToggleBtn) {
      el.themeToggleIcon.className =
        next === 'dark'
          ? 'ph ph-sun-dim btn__ph'
          : 'ph ph-moon-stars btn__ph';
      const label = next === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro';
      el.themeToggleBtn.setAttribute('aria-label', label);
      el.themeToggleBtn.setAttribute('title', label);
      el.themeToggleBtn.setAttribute('aria-pressed', String(next === 'dark'));
    }
  }

  function renderBulkBar() {
    const selectedRepos = getSelectedRepoObjects();
    const count = selectedRepos.length;
    if (count === 0) {
      el.bulkBar.classList.add('hidden');
      document.body.classList.remove('has-dock');
      return;
    }
    el.bulkBar.classList.remove('hidden');
    document.body.classList.add('has-dock');
    el.bulkCount.textContent = `${count} ${count === 1 ? 'repositório selecionado' : 'repositórios selecionados'}`;

    if (state.dryRun) {
      el.bulkModeBadge.className = 'dock-badge dock-badge--dry';
      el.bulkModeBadge.textContent = 'Modo simulação';
    } else {
      el.bulkModeBadge.className = 'dock-badge dock-badge--real';
      el.bulkModeBadge.textContent = 'Modo real';
    }

    el.bulkButtons.forEach((btn) => {
      const actionId = btn.dataset.action;
      const meta = ACTION_META[actionId];
      if (!meta) return;
      const eligible = filterEligibleRepos(actionId, selectedRepos).length;
      if (eligible === 0) {
        btn.classList.add('hidden');
      } else {
        btn.classList.remove('hidden');
        const labelText =
          actionId !== 'delete' && eligible < count
            ? `${meta.buttonLabel} (${eligible})`
            : meta.buttonLabel;
        setButtonLabel(btn, labelText);
      }
    });
  }

  function renderRecommendationAction(repo) {
    if (!state.onlyRecommended || !repo.recommendation) return '';
    const key = escapeHtml(repo.nameWithOwner);
    const dismissed = state.dismissedRecs.has(repo.nameWithOwner);
    if (dismissed) {
      return `
        <button type="button" class="rec-action-btn rec-action-btn--restore" data-restore-rec="${key}" title="Voltar este repositório para as sugestões" aria-label="Restaurar sugestão para ${key}">
          <i class="ph ph-arrow-counter-clockwise" aria-hidden="true"></i>
          <span>Restaurar</span>
        </button>
      `;
    }
    return `
      <button type="button" class="rec-action-btn" data-dismiss-rec="${key}" title="Ignorar esta sugestão" aria-label="Ignorar sugestão para ${key}">
        <i class="ph ph-eye-slash" aria-hidden="true"></i>
        <span>Ignorar</span>
      </button>
    `;
  }

  function renderRecommendationBadge(repo) {
    if (!state.onlyRecommended) return '';
    const rec = repo.recommendation;
    if (!rec || !Array.isArray(rec.reasons) || rec.reasons.length === 0) return '';
    const dismissed = state.dismissedRecs.has(repo.nameWithOwner);
    const actionLabel = dismissed
      ? 'Ignorado'
      : rec.suggestedAction === 'archive'
        ? 'Sugerido arquivar'
        : 'Sugerido limpar';
    return `
      <div class="rec-reason ${dismissed ? 'rec-reason--dismissed' : ''}">
        <i class="ph ${dismissed ? 'ph-eye-slash' : 'ph-lightbulb'} rec-reason__icon" aria-hidden="true"></i>
        <span class="rec-reason__text"><strong>${actionLabel}:</strong> ${escapeHtml(rec.reasons.join(' · '))}</span>
      </div>
    `;
  }

  function buildRepoTags(repo, prot) {
    const tags = [];
    tags.push(
      repo.isPrivate
        ? '<span class="mini-tag mini-tag--private"><i class="ph ph-lock-simple tag__icon" aria-hidden="true"></i>Privado</span>'
        : '<span class="mini-tag"><i class="ph ph-globe-hemisphere-west tag__icon" aria-hidden="true"></i>Público</span>'
    );
    if (repo.isFork) tags.push('<span class="mini-tag mini-tag--fork"><i class="ph ph-git-fork tag__icon" aria-hidden="true"></i>Fork</span>');
    if (repo.isArchived) tags.push('<span class="mini-tag mini-tag--archived"><i class="ph ph-archive tag__icon" aria-hidden="true"></i>Arquivado</span>');
    if (prot) tags.push('<span class="mini-tag mini-tag--protected" title="Protegido por ter estrelas (desative Proteger estrelas no topo para selecionar)"><i class="ph ph-shield-star tag__icon" aria-hidden="true"></i>Protegido</span>');
    return tags;
  }

  function applyViewMode(mode, { persist = true } = {}) {
    const next = mode === 'grid' ? 'grid' : 'table';
    state.viewMode = next;
    if (persist) {
      try {
        localStorage.setItem('gh-cleaner-view', next);
      } catch {
        // ignore storage errors
      }
    }
    if (el.tableFrame && el.repoGrid) {
      el.tableFrame.classList.toggle('hidden', next !== 'table');
      el.repoGrid.classList.toggle('hidden', next !== 'grid');
    }
    el.viewToggleBtns.forEach((btn) => {
      const isActive = btn.dataset.view === next;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
  }

  function syncMasterCheckbox() {
    if (state.filtered.length === 0) {
      el.masterCheckbox.checked = false;
      el.masterCheckbox.indeterminate = false;
      return;
    }
    const selectableFiltered = state.filtered.filter((r) => !isProtected(r));
    const selectedVisibleCount = selectableFiltered.filter((r) =>
      state.selected.has(r.nameWithOwner)
    ).length;
    el.masterCheckbox.checked =
      selectableFiltered.length > 0 && selectedVisibleCount === selectableFiltered.length;
    el.masterCheckbox.indeterminate =
      selectedVisibleCount > 0 && selectedVisibleCount < selectableFiltered.length;
  }

  function renderTable() {
    syncMasterCheckbox();
    const tableEl = el.tableFrame?.querySelector('.repo-table');
    if (tableEl) {
      tableEl.classList.toggle('has-rec-actions', state.onlyRecommended);
    }
    if (state.filtered.length === 0) {
      const clearAction = hasActiveFilters()
        ? ' <button type="button" class="link-btn" id="inlineClearFiltersBtn">Limpar filtros</button>'
        : '';
      el.repoTableBody.innerHTML = `
        <tr>
          <td colspan="7" class="empty-cell">Nenhum repositório encontrado com os filtros atuais.${clearAction}</td>
        </tr>
      `;
      const inlineBtn = document.getElementById('inlineClearFiltersBtn');
      if (inlineBtn) inlineBtn.addEventListener('click', resetAllFilters);
      return;
    }

    el.repoTableBody.innerHTML = state.filtered
      .map((repo) => {
        const key = repo.nameWithOwner;
        const checked = state.selected.has(key);
        const prot = isProtected(repo);
        const langName = repo.primaryLanguage?.name || '—';
        const langColor = getLanguageColor(repo.primaryLanguage);
        const tags = buildRepoTags(repo, prot);
        const stars = repo.stargazerCount || 0;

        const dismissed = state.onlyRecommended && state.dismissedRecs.has(key);

        return `
          <tr class="${checked ? 'selected' : ''} ${prot ? 'protected-row' : ''} ${dismissed ? 'is-dismissed' : ''}" data-repo="${escapeHtml(key)}">
            <td class="col-check">
              <input
                type="checkbox"
                class="row-checkbox"
                data-repo="${escapeHtml(key)}"
                ${checked ? 'checked' : ''}
                ${prot ? 'disabled title="Desative Proteger estrelas no topo para selecionar este repositório"' : ''}
              />
            </td>
            <td>
              <div class="repo-title-row">
                <a class="repo-link" href="${escapeHtml(repo.url || '#')}" target="_blank" rel="noopener noreferrer">
                  ${escapeHtml(key)}
                </a>
                ${tags.join('')}
              </div>
              ${repo.description ? `<div class="repo-desc">${escapeHtml(repo.description)}</div>` : ''}
              ${renderRecommendationBadge(repo)}
            </td>
            <td>
              <span class="lang-cell">
                ${langColor ? `<span class="lang-dot" style="background:${escapeHtml(langColor)}"></span>` : ''}
                ${escapeHtml(langName)}
              </span>
            </td>
            <td class="col-num">
              <span class="star-cell ${stars > 0 ? 'star-cell--lit' : ''}">
                <i class="ph ph-star star-cell__icon" aria-hidden="true"></i>
                ${stars}
              </span>
            </td>
            <td class="col-num">${formatSizeKb(repo.diskUsage)}</td>
            <td class="col-date" title="${escapeHtml(repo.pushedAt || '')}">
              ${formatRelativeDate(repo.pushedAt)}
            </td>
            <td class="col-action">${renderRecommendationAction(repo)}</td>
          </tr>
        `;
      })
      .join('');
  }

  function renderGrid() {
    if (!el.repoGrid) return;
    syncMasterCheckbox();
    if (state.filtered.length === 0) {
      const clearAction = hasActiveFilters()
        ? ' <button type="button" class="link-btn" id="inlineGridClearFiltersBtn">Limpar filtros</button>'
        : '';
      el.repoGrid.innerHTML = `<div class="repo-grid__empty">Nenhum repositório encontrado com os filtros atuais.${clearAction}</div>`;
      const inlineBtn = document.getElementById('inlineGridClearFiltersBtn');
      if (inlineBtn) inlineBtn.addEventListener('click', resetAllFilters);
      return;
    }

    el.repoGrid.innerHTML = state.filtered
      .map((repo) => {
        const key = repo.nameWithOwner;
        const checked = state.selected.has(key);
        const prot = isProtected(repo);
        const langName = repo.primaryLanguage?.name || '—';
        const langColor = getLanguageColor(repo.primaryLanguage);
        const tags = buildRepoTags(repo, prot);
        const stars = repo.stargazerCount || 0;

        const dismissed = state.onlyRecommended && state.dismissedRecs.has(key);

        return `
          <article class="repo-card ${checked ? 'selected' : ''} ${prot ? 'protected-card' : ''} ${dismissed ? 'is-dismissed' : ''}" data-repo="${escapeHtml(key)}">
            <div class="repo-card__head">
              <input
                type="checkbox"
                class="row-checkbox"
                data-repo="${escapeHtml(key)}"
                ${checked ? 'checked' : ''}
                ${prot ? 'disabled title="Desative Proteger estrelas no topo para selecionar este repositório"' : ''}
              />
              <a class="repo-link repo-card__title" href="${escapeHtml(repo.url || '#')}" target="_blank" rel="noopener noreferrer">
                ${escapeHtml(key)}
              </a>
              ${renderRecommendationAction(repo)}
            </div>
            ${repo.description ? `<p class="repo-card__desc">${escapeHtml(repo.description)}</p>` : ''}
            ${renderRecommendationBadge(repo)}
            <div class="repo-card__tags">${tags.join('')}</div>
            <div class="repo-card__footer">
              <div class="repo-card__meta">
                <span class="lang-cell">
                  ${langColor ? `<span class="lang-dot" style="background:${escapeHtml(langColor)}"></span>` : ''}
                  ${escapeHtml(langName)}
                </span>
                <span class="star-cell ${stars > 0 ? 'star-cell--lit' : ''}">
                  <i class="ph ph-star star-cell__icon" aria-hidden="true"></i>
                  ${stars}
                </span>
                <span class="repo-card__size">${formatSizeKb(repo.diskUsage)}</span>
              </div>
              <span class="repo-card__date" title="${escapeHtml(repo.pushedAt || '')}">
                ${formatRelativeDate(repo.pushedAt)}
              </span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function render() {
    renderStats();
    renderFilterIndicators();
    renderSortHeaders();
    renderDryRunIndicator();
    if (state.viewMode === 'grid') {
      renderGrid();
    } else {
      renderTable();
    }
    renderBulkBar();
    if (el.clearSelectionBtn) {
      el.clearSelectionBtn.disabled = state.selected.size === 0;
    }
  }

  function openActionModal(actionId) {
    const meta = ACTION_META[actionId];
    const allSelected = getSelectedRepoObjects();
    if (!meta || allSelected.length === 0) return;

    const selectedRepos = filterEligibleRepos(actionId, allSelected);
    if (selectedRepos.length === 0) return;

    const skippedCount = allSelected.length - selectedRepos.length;

    state.pendingAction = actionId;
    state.pendingRepos = selectedRepos.map((r) => r.nameWithOwner);
    state.isExecuting = false;

    const starredSelected = selectedRepos.filter((r) => (r.stargazerCount || 0) > 0);

    el.modalTitle.textContent = state.dryRun
      ? `[SIMULAÇÃO] ${meta.title}`
      : meta.title;

    const skippedNote =
      skippedCount > 0
        ? ` (${skippedCount} ${skippedCount === 1 ? 'repositório já estava' : 'repositórios já estavam'} nesse estado e ${skippedCount === 1 ? 'foi ignorado' : 'foram ignorados'}).`
        : '.';

    el.modalSummary.innerHTML = state.dryRun
      ? `Modo <strong>simulação</strong> ativo: nenhum repositório será alterado. Vamos simular <strong>${meta.verb}</strong> em <strong>${selectedRepos.length}</strong> repositório(s)${skippedNote}`
      : `Você está prestes a <strong>${meta.verb}</strong> <strong>${selectedRepos.length}</strong> repositório(s) na sua conta do GitHub${skippedNote}`;

    if (actionId === 'delete' && !state.dryRun) {
      let warn = 'Esta ação é irreversível. Todos os commits, issues e pull requests desses repositórios serão perdidos.';
      if (starredSelected.length > 0) {
        warn += ` Atenção: ${starredSelected.length} repositório(s) selecionado(s) possuem estrelas.`;
      }
      if (state.status && !state.status.hasDeleteScope && !state.status.demo) {
        warn += '<br/>Sua sessão do <code>gh</code> parece não ter o escopo <code>delete_repo</code>. Clique em Conectar GitHub ou rode <code>gh auth refresh -h github.com -s delete_repo</code>.';
      }
      el.modalWarning.innerHTML = warn;
      el.modalWarning.classList.remove('hidden');
      el.deleteConfirmBox.classList.remove('hidden');
      el.deleteConfirmInput.value = '';
      el.modalConfirmBtn.disabled = true;
    } else {
      el.modalWarning.classList.add('hidden');
      el.deleteConfirmBox.classList.add('hidden');
      el.modalConfirmBtn.disabled = false;
    }

    el.modalRepoList.innerHTML = selectedRepos
      .map(
        (r) => `
          <div class="modal-repo-item">
            <span>${escapeHtml(r.nameWithOwner)}</span>
            <span>${r.stargazerCount ? `${r.stargazerCount} ★ · ` : ''}${formatSizeKb(r.diskUsage)}</span>
          </div>
        `
      )
      .join('');

    el.progressWrap.classList.add('hidden');
    el.progressBarFill.style.width = '0%';
    el.progressLabel.textContent = '';
    el.progressPercent.textContent = '0%';
    el.executionResults.classList.add('hidden');
    el.executionResults.innerHTML = '';
    el.modalConfirmBtn.className =
      !state.dryRun && meta.danger ? 'btn btn--danger' : 'btn btn--primary';
    el.modalConfirmBtn.textContent = state.dryRun ? 'Simular comandos' : 'Confirmar e executar';
    el.modalCancelBtn.textContent = 'Cancelar';

    el.modalBackdrop.classList.remove('hidden');
    if (actionId === 'delete' && !state.dryRun) {
      el.deleteConfirmInput.focus();
    }
  }

  function closeModal() {
    if (state.isExecuting) return;
    el.modalBackdrop.classList.add('hidden');
    state.pendingAction = null;
    state.pendingRepos = [];
  }

  function updateProgress(done, total, suffix = '') {
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    el.progressWrap.classList.remove('hidden');
    el.progressLabel.textContent = suffix || `Processando ${done}/${total}…`;
    el.progressPercent.textContent = `${pct}%`;
    el.progressBarFill.style.width = `${pct}%`;
    const track = el.progressWrap.querySelector('.progress-track');
    if (track) track.setAttribute('aria-valuenow', String(pct));
  }

  function renderStatusIcon(ok) {
    return ok
      ? '<i class="ph ph-check-circle status-icon" aria-hidden="true"></i>'
      : '<i class="ph ph-x-circle status-icon" aria-hidden="true"></i>';
  }

  function setDeviceStatus(target, stateClass, text, ok = null) {
    target.className = stateClass ? `device-status ${stateClass}` : 'device-status';
    if (ok === null) {
      target.textContent = text;
    } else {
      target.innerHTML = `${renderStatusIcon(ok)}<span>${escapeHtml(text)}</span>`;
    }
  }

  function renderResultLine(item) {
    const cls = item.ok ? 'result-ok' : 'result-err';
    return `<div class="${cls} result-line">${renderStatusIcon(item.ok)}<span><strong>${escapeHtml(item.repo)}</strong> — ${escapeHtml(item.message)}</span></div>`;
  }

  async function executePendingAction() {
    if (!state.pendingAction || state.pendingRepos.length === 0 || state.isExecuting) return;
    const repos = state.pendingRepos.slice();
    const actionId = state.pendingAction;

    state.isExecuting = true;
    el.modalConfirmBtn.disabled = true;
    el.modalConfirmBtn.textContent = 'Executando…';
    updateProgress(0, repos.length, `Iniciando 0/${repos.length}…`);
    el.executionResults.classList.remove('hidden');
    el.executionResults.innerHTML = '';

    try {
      const res = await fetch('/api/action/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionId,
          repos,
          dryRun: state.dryRun,
          confirmationText: el.deleteConfirmInput.value,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        el.progressWrap.classList.add('hidden');
        el.executionResults.innerHTML = `<div class="result-err result-line">${renderStatusIcon(false)}<span>Erro: ${escapeHtml(data.error || 'Falha na requisição')}</span></div>`;
        el.modalConfirmBtn.disabled = false;
        el.modalConfirmBtn.textContent = 'Tentar novamente';
        state.isExecuting = false;
        return;
      }

      let finalReport = null;

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const evt = JSON.parse(trimmed);
            if (evt.type === 'progress') {
              updateProgress(evt.index, evt.total, `Processando ${evt.index}/${evt.total} — ${evt.entry.repo}`);
              el.executionResults.insertAdjacentHTML('beforeend', renderResultLine(evt.entry));
              el.executionResults.scrollTop = el.executionResults.scrollHeight;
            } else if (evt.type === 'done') {
              finalReport = evt.report;
            }
          }
        }
        if (buffer.trim()) {
          const evt = JSON.parse(buffer.trim());
          if (evt.type === 'done') finalReport = evt.report;
        }
      } else {
        const text = await res.text();
        for (const line of text.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const evt = JSON.parse(trimmed);
          if (evt.type === 'progress') {
            el.executionResults.insertAdjacentHTML('beforeend', renderResultLine(evt.entry));
          } else if (evt.type === 'done') {
            finalReport = evt.report;
          }
        }
      }

      const succeeded = finalReport ? finalReport.succeeded : 0;
      const failed = finalReport ? finalReport.failed : 0;
      updateProgress(
        repos.length,
        repos.length,
        `Concluído: ${succeeded} sucesso(s), ${failed} falha(s)`
      );
      el.executionResults.insertAdjacentHTML(
        'afterbegin',
        `<div><strong>Resumo:</strong> ${succeeded} sucesso(s), ${failed} falha(s).</div>`
      );

      el.modalConfirmBtn.classList.add('hidden');
      el.modalCancelBtn.textContent = 'Fechar';

      if (!state.dryRun && succeeded > 0) {
        state.selected.clear();
        state.lastToggledRepo = null;
        await loadRepos();
      }
    } catch (err) {
      el.executionResults.innerHTML = `<div class="result-err result-line">${renderStatusIcon(false)}<span>Erro de comunicação: ${escapeHtml(err.message)}</span></div>`;
      el.modalConfirmBtn.disabled = false;
      el.modalConfirmBtn.textContent = 'Tentar novamente';
    } finally {
      state.isExecuting = false;
    }
  }

  async function toggleDemoMode(enabled) {
    try {
      const res = await fetch('/api/demo/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: Boolean(enabled) }),
      });
      if (!res.ok) throw new Error('Falha ao alternar modo demonstração.');
      state.repos = [];
      state.filtered = [];
      state.selected.clear();
      state.lastToggledRepo = null;
      await init();
    } catch (err) {
      showToast(err.message);
    }
  }

  function showWelcome({ title, desc, alertHtml = '', canLogin = true, canDemo = true }) {
    el.workspaceView.classList.add('hidden');
    el.bulkBar.classList.add('hidden');
    document.body.classList.remove('has-dock');
    el.welcomeScreen.classList.remove('hidden');

    el.welcomeTitle.textContent = title;
    el.welcomeDesc.innerHTML = desc;

    if (alertHtml) {
      el.welcomeAlert.innerHTML = alertHtml;
      el.welcomeAlert.classList.remove('hidden');
    } else {
      el.welcomeAlert.classList.add('hidden');
    }

    el.welcomeLoginBtn.classList.toggle('hidden', !canLogin);
    el.welcomeDemoBtn.classList.toggle('hidden', !canDemo);
  }

  function showWorkspace() {
    el.welcomeScreen.classList.add('hidden');
    el.workspaceView.classList.remove('hidden');
  }

  async function loadStatus() {
    let status;
    try {
      const res = await fetch('/api/status');
      status = await res.json();
      if (!res.ok) {
        throw new Error(status.error || 'Falha ao verificar status do servidor.');
      }
    } catch (err) {
      setAuthBadge('danger', 'Offline');
      el.authBadge.classList.remove('hidden');
      el.navSep.classList.remove('hidden');
      el.refreshBtn.classList.remove('hidden');
      el.loginBtn.classList.add('hidden');
      el.logoutBtn.classList.add('hidden');
      el.demoResetBtn.classList.add('hidden');
      el.exitDemoBtn.classList.add('hidden');
      showWelcome({
        title: 'Servidor local indisponível',
        desc: 'Não foi possível comunicar com o servidor do GH Cleaner.',
        alertHtml: `<strong>Erro de conexão:</strong> ${escapeHtml(err.message)}. Verifique se o processo está ativo e clique em Atualizar.`,
        canLogin: false,
        canDemo: false,
      });
      return false;
    }
    state.status = status;

    if (status.demo) {
      setAuthBadge('info', '@demo-user (demo)');
      el.authBadge.classList.remove('hidden');
      el.navSep.classList.remove('hidden');
      el.refreshBtn.classList.remove('hidden');
      el.demoResetBtn.classList.remove('hidden');
      el.exitDemoBtn.classList.remove('hidden');
      el.loginBtn.classList.add('hidden');
      el.logoutBtn.classList.add('hidden');
      showWorkspace();
      showBanner('info', '<strong>Modo demonstração ativo.</strong> Os repositórios listados são fictícios para testar filtros, simulação e ações em lote com segurança.');
      return true;
    }

    el.demoResetBtn.classList.add('hidden');
    el.exitDemoBtn.classList.add('hidden');

    if (!status.installed) {
      setAuthBadge('danger', 'gh ausente');
      el.authBadge.classList.remove('hidden');
      el.navSep.classList.remove('hidden');
      el.refreshBtn.classList.remove('hidden');
      el.loginBtn.classList.add('hidden');
      el.logoutBtn.classList.add('hidden');
      showWelcome({
        title: 'GitHub CLI não encontrado',
        desc: 'Para conectar sua conta real, instale o <code class="inline-code">gh</code> CLI (ou rode via Docker com <code class="inline-code">npm run docker:up</code>).',
        alertHtml: 'Instale com <code>winget install --id GitHub.cli</code> e clique em Atualizar — ou explore agora no modo demo.',
        canLogin: false,
        canDemo: true,
      });
      return false;
    }

    if (!status.authenticated) {
      el.authBadge.classList.add('hidden');
      el.navSep.classList.add('hidden');
      el.refreshBtn.classList.add('hidden');
      el.loginBtn.classList.add('hidden');
      el.logoutBtn.classList.add('hidden');
      showWelcome({
        title: 'Conecte sua conta GitHub',
        desc: 'Filtre, simule e gerencie seus repositórios em lote usando o <code class="inline-code">gh</code> CLI local. Nenhuma credencial é salva fora do GitHub CLI.',
        canLogin: true,
        canDemo: true,
      });
      return false;
    }

    setAuthBadge('ok', `@${status.username || 'conectado'}`);
    el.authBadge.classList.remove('hidden');
    el.navSep.classList.remove('hidden');
    el.refreshBtn.classList.remove('hidden');
    el.logoutBtn.classList.remove('hidden');
    showWorkspace();

    if (!status.hasDeleteScope) {
      setButtonLabel(el.loginBtn, 'Habilitar delete_repo');
      el.loginBtn.classList.remove('hidden');
      showBanner(
        'warning',
        'Conectado ao GitHub, mas falta o escopo <code>delete_repo</code> para apagar repositórios. Clique em <strong>Habilitar delete_repo</strong> no topo ou execute <code>gh auth refresh -h github.com -s delete_repo</code>.'
      );
    } else {
      el.loginBtn.classList.add('hidden');
      hideBanner();
    }
    return true;
  }

  async function loadRepos() {
    el.repoTableBody.innerHTML = '<tr><td colspan="6" class="empty-cell">Carregando repositórios...</td></tr>';
    try {
      const res = await fetch('/api/repos');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao carregar repositórios');
      }
      state.repos = data.repos || [];
      // Remove selections that no longer exist
      const valid = new Set(state.repos.map((r) => r.nameWithOwner));
      for (const key of Array.from(state.selected)) {
        if (!valid.has(key)) state.selected.delete(key);
      }
      applyFilters();
    } catch (err) {
      el.repoTableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">Erro: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  async function init() {
    const refreshIcon = el.refreshBtn?.querySelector('i');
    if (el.refreshBtn) el.refreshBtn.disabled = true;
    if (refreshIcon) refreshIcon.classList.add('is-spinning');
    try {
      const ok = await loadStatus();
      if (ok) {
        await loadRepos();
      } else {
        state.repos = [];
        state.filtered = [];
        state.selected.clear();
        state.lastToggledRepo = null;
      }
    } finally {
      if (el.refreshBtn) el.refreshBtn.disabled = false;
      if (refreshIcon) refreshIcon.classList.remove('is-spinning');
    }
  }

  // Event bindings
  el.searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    applyFilters();
  });

  if (el.recommendedToggleBtn) {
    el.recommendedToggleBtn.addEventListener('click', () => {
      state.onlyRecommended = !state.onlyRecommended;
      applyFilters();
    });
  }

  if (el.filtersToggleBtn && el.filtersPanel) {
    el.filtersToggleBtn.addEventListener('click', () => {
      const willOpen = el.filtersPanel.classList.contains('hidden');
      el.filtersPanel.classList.toggle('hidden', !willOpen);
      el.filtersToggleBtn.classList.toggle('is-open', willOpen);
      el.filtersToggleBtn.setAttribute('aria-expanded', String(willOpen));
    });
  }

  el.visibilityChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      el.visibilityChips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.visibility = chip.dataset.visibility;
      applyFilters();
    });
  });

  el.inactivityChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      el.inactivityChips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.inactivity = chip.dataset.inactivity;
      applyFilters();
    });
  });

  el.sortSelect.addEventListener('change', (e) => {
    const [sortBy, sortDir] = e.target.value.split(':');
    state.sortBy = sortBy;
    state.sortDir = sortDir;
    applyFilters();
  });

  el.sortHeaders.forEach((btn) => {
    btn.addEventListener('click', () => {
      const field = btn.dataset.sort;
      if (state.sortBy === field) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortBy = field;
        state.sortDir = field === 'name' ? 'asc' : 'desc';
      }
      applyFilters();
    });
  });

  if (el.clearFiltersBtn) {
    el.clearFiltersBtn.addEventListener('click', resetAllFilters);
  }
  if (el.toggleDismissedBtn) {
    el.toggleDismissedBtn.addEventListener('click', () => {
      state.showDismissedRecs = !state.showDismissedRecs;
      applyFilters();
    });
  }

  el.chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      el.chips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.type = chip.dataset.type;
      applyFilters();
    });
  });

  el.dryRunToggle.addEventListener('change', (e) => {
    state.dryRun = e.target.checked;
    renderDryRunIndicator();
    renderBulkBar();
  });

  el.protectStarredToggle.addEventListener('change', (e) => {
    state.protectStarred = e.target.checked;
    if (state.protectStarred) {
      for (const repo of state.repos) {
        if ((repo.stargazerCount || 0) > 0) {
          state.selected.delete(repo.nameWithOwner);
        }
      }
    }
    render();
  });

  el.repoTableBody.addEventListener('click', (e) => {
    const dismissBtn = e.target.closest('[data-dismiss-rec]');
    if (dismissBtn) {
      dismissRecommendation(dismissBtn.dataset.dismissRec);
      return;
    }
    const restoreBtn = e.target.closest('[data-restore-rec]');
    if (restoreBtn) {
      restoreSingleRecommendation(restoreBtn.dataset.restoreRec);
      return;
    }
    if (e.target.closest('a, button')) return;
    const cb = e.target.closest('.row-checkbox');
    if (cb) {
      if (e.shiftKey) window.getSelection()?.removeAllRanges();
      toggleRepoSelection(cb.dataset.repo, {
        forceChecked: cb.checked,
        shiftKey: e.shiftKey,
      });
      return;
    }
    const row = e.target.closest('tr[data-repo]');
    if (!row) return;
    if (e.shiftKey) window.getSelection()?.removeAllRanges();
    toggleRepoSelection(row.dataset.repo, { shiftKey: e.shiftKey });
  });

  if (el.repoGrid) {
    el.repoGrid.addEventListener('click', (e) => {
      const dismissBtn = e.target.closest('[data-dismiss-rec]');
      if (dismissBtn) {
        dismissRecommendation(dismissBtn.dataset.dismissRec);
        return;
      }
      const restoreBtn = e.target.closest('[data-restore-rec]');
      if (restoreBtn) {
        restoreSingleRecommendation(restoreBtn.dataset.restoreRec);
        return;
      }
      if (e.target.closest('a, button')) return;
      const cb = e.target.closest('.row-checkbox');
      if (cb) {
        if (e.shiftKey) window.getSelection()?.removeAllRanges();
        toggleRepoSelection(cb.dataset.repo, {
          forceChecked: cb.checked,
          shiftKey: e.shiftKey,
        });
        return;
      }
      const card = e.target.closest('.repo-card[data-repo]');
      if (!card) return;
      if (e.shiftKey) window.getSelection()?.removeAllRanges();
      toggleRepoSelection(card.dataset.repo, { shiftKey: e.shiftKey });
    });
  }

  el.viewToggleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.view;
      if (next === state.viewMode) return;
      applyViewMode(next);
      render();
    });
  });

  if (el.toastActionBtn) {
    el.toastActionBtn.addEventListener('click', () => {
      if (typeof toastActionHandler === 'function') toastActionHandler();
    });
  }
  if (el.toastCloseBtn) {
    el.toastCloseBtn.addEventListener('click', hideToast);
  }

  el.masterCheckbox.addEventListener('change', (e) => {
    const check = e.target.checked;
    for (const repo of state.filtered) {
      if (isProtected(repo)) continue;
      if (check) state.selected.add(repo.nameWithOwner);
      else state.selected.delete(repo.nameWithOwner);
    }
    render();
  });

  el.selectAllFilteredBtn.addEventListener('click', () => {
    for (const repo of state.filtered) {
      if (!isProtected(repo)) state.selected.add(repo.nameWithOwner);
    }
    render();
  });

  el.clearSelectionBtn.addEventListener('click', () => {
    state.selected.clear();
    render();
  });

  el.bulkButtons.forEach((btn) => {
    btn.addEventListener('click', () => openActionModal(btn.dataset.action));
  });

  el.deleteConfirmInput.addEventListener('input', (e) => {
    const val = e.target.value.trim().toUpperCase();
    el.modalConfirmBtn.disabled = val !== 'APAGAR' && val !== 'DELETE';
  });

  el.deleteConfirmInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !el.modalConfirmBtn.disabled) {
      e.preventDefault();
      executePendingAction();
    }
  });

  if (el.copyDeleteWordBtn) {
    el.copyDeleteWordBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      const icon = el.copyDeleteWordBtn.querySelector('i');
      try {
        await navigator.clipboard.writeText('APAGAR');
        el.copyDeleteWordBtn.classList.add('is-copied');
        if (icon) icon.className = 'ph ph-check copy-token__icon';
        el.deleteConfirmInput.focus();
        setTimeout(() => {
          el.copyDeleteWordBtn.classList.remove('is-copied');
          if (icon) icon.className = 'ph ph-copy copy-token__icon';
        }, 1500);
      } catch {
        el.deleteConfirmInput.focus();
      }
    });
  }

  el.tokenInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !el.tokenLoginBtn.disabled) {
      e.preventDefault();
      submitTokenLogin();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!el.modalBackdrop.classList.contains('hidden')) {
        closeModal();
      } else if (!el.loginModalBackdrop.classList.contains('hidden')) {
        closeLoginModal();
      } else if (el.logoutModalBackdrop && !el.logoutModalBackdrop.classList.contains('hidden')) {
        closeLogoutModal();
      } else if (document.activeElement === el.searchInput && state.search) {
        state.search = '';
        el.searchInput.value = '';
        applyFilters();
      }
      return;
    }

    if (
      e.key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      el.modalBackdrop.classList.contains('hidden') &&
      el.loginModalBackdrop.classList.contains('hidden') &&
      (!el.logoutModalBackdrop || el.logoutModalBackdrop.classList.contains('hidden'))
    ) {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
        e.preventDefault();
        el.searchInput.focus();
        el.searchInput.select();
      }
    }
  });

  el.modalConfirmBtn.addEventListener('click', executePendingAction);
  el.modalCloseBtn.addEventListener('click', closeModal);
  el.modalCancelBtn.addEventListener('click', closeModal);
  el.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === el.modalBackdrop) closeModal();
  });

  el.refreshBtn.addEventListener('click', init);
  el.demoResetBtn.addEventListener('click', async () => {
    await fetch('/api/demo/reset', { method: 'POST' });
    state.selected.clear();
    await loadRepos();
  });
  if (el.welcomeLoginBtn) {
    el.welcomeLoginBtn.addEventListener('click', openLoginModal);
  }
  if (el.welcomeDemoBtn) {
    el.welcomeDemoBtn.addEventListener('click', () => toggleDemoMode(true));
  }
  if (el.exitDemoBtn) {
    el.exitDemoBtn.addEventListener('click', () => toggleDemoMode(false));
  }

  function stopDevicePoll() {
    if (devicePollTimer) {
      clearInterval(devicePollTimer);
      devicePollTimer = null;
    }
  }

  function openLoginModal() {
    stopDevicePoll();
    el.deviceCodeBox.classList.add('hidden');
    el.tokenLoginStatus.classList.add('hidden');
    el.tokenInput.value = '';
    el.startDeviceLoginBtn.disabled = false;
    el.startDeviceLoginBtn.textContent = 'Gerar código de login';
    el.loginModalBackdrop.classList.remove('hidden');
  }

  function closeLoginModal() {
    const wasPolling = Boolean(devicePollTimer);
    stopDevicePoll();
    el.loginModalBackdrop.classList.add('hidden');
    if (wasPolling) {
      fetch('/api/auth/device/cancel', { method: 'POST' }).catch(() => {});
    }
  }

  async function startDeviceLoginFlow() {
    stopDevicePoll();
    el.startDeviceLoginBtn.disabled = true;
    el.startDeviceLoginBtn.textContent = 'Gerando código...';
    el.deviceCodeBox.classList.remove('hidden');
    el.deviceCodeValue.textContent = '....';
    setDeviceStatus(el.deviceLoginStatus, '', 'Iniciando fluxo de login no GitHub CLI...');

    try {
      const res = await fetch('/api/auth/device/start', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao iniciar login');
      }

      if (data.code) {
        el.deviceCodeValue.textContent = data.code;
        el.deviceCodeLink.href = data.url || 'https://github.com/login/device';
        setDeviceStatus(
          el.deviceLoginStatus,
          '',
          'Copie o código acima, clique em Abrir GitHub e autorize o acesso...'
        );
        el.startDeviceLoginBtn.disabled = false;
        el.startDeviceLoginBtn.textContent = 'Gerar novo código';
      } else if (data.state === 'error') {
        el.deviceCodeValue.textContent = '—';
        setDeviceStatus(
          el.deviceLoginStatus,
          'result-err',
          data.message || 'Falha ao iniciar login.',
          false
        );
        el.startDeviceLoginBtn.disabled = false;
        el.startDeviceLoginBtn.textContent = 'Tentar novamente';
        return;
      }

      devicePollTimer = setInterval(async () => {
        try {
          const pollRes = await fetch('/api/auth/device/status');
          const poll = await pollRes.json();
          if (poll.code && el.deviceCodeValue.textContent !== poll.code) {
            el.deviceCodeValue.textContent = poll.code;
            el.deviceCodeLink.href = poll.url || 'https://github.com/login/device';
            setDeviceStatus(
              el.deviceLoginStatus,
              '',
              'Copie o código acima, clique em Abrir GitHub e autorize o acesso...'
            );
            el.startDeviceLoginBtn.disabled = false;
            el.startDeviceLoginBtn.textContent = 'Gerar novo código';
          }
          if (poll.state === 'success') {
            stopDevicePoll();
            setDeviceStatus(
              el.deviceLoginStatus,
              'result-ok',
              'Login concluído! Carregando seus repositórios...',
              true
            );
            setTimeout(async () => {
              closeLoginModal();
              await init();
            }, 900);
          } else if (poll.state === 'error') {
            stopDevicePoll();
            el.deviceCodeValue.textContent = '—';
            setDeviceStatus(
              el.deviceLoginStatus,
              'result-err',
              poll.message || 'Falha na autenticação.',
              false
            );
            el.startDeviceLoginBtn.disabled = false;
            el.startDeviceLoginBtn.textContent = 'Tentar novamente';
          }
        } catch {
          // ignore transient poll errors
        }
      }, 2000);
    } catch (err) {
      setDeviceStatus(el.deviceLoginStatus, 'result-err', err.message, false);
      el.startDeviceLoginBtn.disabled = false;
      el.startDeviceLoginBtn.textContent = 'Tentar novamente';
    }
  }

  async function submitTokenLogin() {
    const token = el.tokenInput.value.trim();
    if (!token) return;
    el.tokenLoginBtn.disabled = true;
    setDeviceStatus(el.tokenLoginStatus, '', 'Validando token...');
    el.tokenLoginStatus.classList.remove('hidden');

    try {
      const res = await fetch('/api/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Token inválido');
      }
      setDeviceStatus(
        el.tokenLoginStatus,
        'result-ok',
        'Autenticado com sucesso! Carregando repositórios...',
        true
      );
      setTimeout(async () => {
        closeLoginModal();
        await init();
      }, 700);
    } catch (err) {
      setDeviceStatus(el.tokenLoginStatus, 'result-err', err.message, false);
    } finally {
      el.tokenLoginBtn.disabled = false;
    }
  }

  function openLogoutModal() {
    if (!el.logoutModalBackdrop) return;
    const userHtml = state.status?.username
      ? `<code class="inline-code">@${escapeHtml(state.status.username)}</code>`
      : 'sua conta';
    el.logoutModalSummary.innerHTML = `Deseja desconectar ${userHtml} do GitHub CLI? Você poderá reconectar quando quiser.`;
    el.logoutModalConfirmBtn.disabled = false;
    setButtonLabel(el.logoutModalConfirmBtn, 'Desconectar');
    el.logoutModalBackdrop.classList.remove('hidden');
    el.logoutModalCancelBtn.focus();
  }

  function closeLogoutModal() {
    if (!el.logoutModalBackdrop) return;
    el.logoutModalBackdrop.classList.add('hidden');
  }

  async function confirmLogout() {
    el.logoutModalConfirmBtn.disabled = true;
    setButtonLabel(el.logoutModalConfirmBtn, 'Saindo…');
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        closeLogoutModal();
        showToast(data.message || data.error || 'Não foi possível desconectar.');
        return;
      }
      closeLogoutModal();
      state.repos = [];
      state.filtered = [];
      state.selected.clear();
      state.lastToggledRepo = null;
      render();
      showToast(data.message || 'Conta desconectada com sucesso.');
      await init();
    } catch (err) {
      closeLogoutModal();
      showToast(`Erro ao desconectar: ${err.message}`);
    } finally {
      el.logoutModalConfirmBtn.disabled = false;
      setButtonLabel(el.logoutModalConfirmBtn, 'Desconectar');
    }
  }

  el.loginBtn.addEventListener('click', openLoginModal);
  if (el.logoutBtn) {
    el.logoutBtn.addEventListener('click', openLogoutModal);
  }
  if (el.logoutModalCloseBtn) el.logoutModalCloseBtn.addEventListener('click', closeLogoutModal);
  if (el.logoutModalCancelBtn) el.logoutModalCancelBtn.addEventListener('click', closeLogoutModal);
  if (el.logoutModalConfirmBtn) el.logoutModalConfirmBtn.addEventListener('click', confirmLogout);
  if (el.logoutModalBackdrop) {
    el.logoutModalBackdrop.addEventListener('click', (e) => {
      if (e.target === el.logoutModalBackdrop) closeLogoutModal();
    });
  }
  el.loginModalCloseBtn.addEventListener('click', closeLoginModal);
  el.loginModalCancelBtn.addEventListener('click', closeLoginModal);
  el.loginModalBackdrop.addEventListener('click', (e) => {
    if (e.target === el.loginModalBackdrop) closeLoginModal();
  });
  el.startDeviceLoginBtn.addEventListener('click', startDeviceLoginFlow);
  el.copyDeviceCodeBtn.addEventListener('click', async () => {
    const code = el.deviceCodeValue.textContent.trim();
    if (!code || code === '----' || code === '....') return;
    try {
      await navigator.clipboard.writeText(code);
      setButtonLabel(el.copyDeviceCodeBtn, 'Copiado');
      setTimeout(() => {
        setButtonLabel(el.copyDeviceCodeBtn, 'Copiar código');
      }, 1800);
    } catch {
      // clipboard fallback
    }
  });
  el.tokenLoginBtn.addEventListener('click', submitTokenLogin);

  if (el.themeToggleBtn) {
    applyTheme(document.documentElement.dataset.theme || 'light');
    el.themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });
  }

  loadDismissedRecs();
  try {
    const savedView = localStorage.getItem('gh-cleaner-view');
    applyViewMode(savedView === 'grid' ? 'grid' : 'table', { persist: false });
  } catch {
    applyViewMode('table', { persist: false });
  }

  renderDryRunIndicator();
  renderSortHeaders();
  init();
})();
