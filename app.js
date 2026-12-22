(() => {
  'use strict';

  // Bumped to v2 so browsers with old v1 sample data start completely clean
  const STORAGE_KEY = 'finance_tracker_v2';
  const THEME_KEY = 'finance_tracker_theme_v1';
  const CHART_COLORS = [
    '#2563eb', '#0d9488', '#d97706', '#e11d48', '#4f46e5', '#65a30d'
  ];

  function createEmptyData() {
    return {
      title: '財務管家',
      subtitle: '自由設定分類、收支與儲錢目標',
      currency: 'HK$',
      expenseCategories: [],
      incomeCategories: [],
      goals: [],
      transactions: []
    };
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const state = {
    data: createEmptyData(),
    monthFilter: 'all',
    typeFilter: 'all',
    search: '',
    editingTxId: null,
    editingTxType: 'expense',
    editingGoalId: null,
    selectedGoalColor: CHART_COLORS[0],
    manageCatType: 'expense', // 'expense' | 'income'
    renamingCat: null // { type, oldName }
  };

  function uid(prefix) {
    return `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`;
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtMoney(num) {
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(Number(num) || 0);
    const hasDecimals = Math.abs(abs - Math.round(abs)) > 0.001;
    return sign + (state.data.currency || 'HK$') + abs.toLocaleString('en-US', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: hasDecimals ? 2 : 0
    });
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (_) {}
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.getElementById('icon-moon').classList.toggle('hidden', theme === 'dark');
    document.getElementById('icon-sun').classList.toggle('hidden', theme !== 'dark');
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.goals) && Array.isArray(parsed.transactions)) {
          state.data = {
            ...createEmptyData(),
            ...parsed,
            expenseCategories: Array.isArray(parsed.expenseCategories) ? parsed.expenseCategories : [],
            incomeCategories: Array.isArray(parsed.incomeCategories) ? parsed.incomeCategories : []
          };
          return;
        }
      }
      // Clean out any old v1 sample cache
      localStorage.removeItem('finance_tracker_v1');
    } catch (_) {}
    state.data = createEmptyData();
  }

  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
    } catch (_) {
      document.getElementById('storage-hint').textContent = '儲存空間已滿，請先匯出 JSON 備份。';
    }
  }

  function getCatsByType(type) {
    return type === 'income' ? state.data.incomeCategories : state.data.expenseCategories;
  }

  function getGoalSavedAmount(goal) {
    const deposits = state.data.transactions
      .filter(t => t.type === 'saving' && t.goalId === goal.id)
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);
    return Number(goal.initial || 0) + deposits;
  }

  function getPeriodTransactions() {
    if (state.monthFilter === 'all') return state.data.transactions;
    return state.data.transactions.filter(t => (t.date || '').startsWith(state.monthFilter));
  }

  // --- Render ---
  function renderBrand() {
    const title = state.data.title || '財務管家';
    const sub = state.data.subtitle || '自由設定分類、收支與儲錢目標';
    document.getElementById('brand-title').textContent = title;
    document.getElementById('brand-subtitle').textContent = sub;
    document.getElementById('brand-icon').textContent = Array.from(title.trim())[0] || '財';
    document.title = title;
  }

  function renderMonthFilter() {
    const months = Array.from(new Set(
      state.data.transactions.map(t => (t.date || '').slice(0, 7)).filter(Boolean)
    )).sort().reverse();
    const cur = todayISO().slice(0, 7);
    if (!months.includes(cur)) months.unshift(cur);

    const sel = document.getElementById('month-filter');
    sel.innerHTML = [
      '<option value="all">全部期間</option>',
      ...months.map(m => `<option value="${m}">${m.replace('-', ' 年 ')} 月</option>`)
    ].join('');
    if (!months.includes(state.monthFilter) && state.monthFilter !== 'all') state.monthFilter = 'all';
    sel.value = state.monthFilter;
  }

  function renderKPIs() {
    const list = getPeriodTransactions();
    const incomeList = list.filter(t => t.type === 'income');
    const expenseList = list.filter(t => t.type === 'expense');
    const savingList = list.filter(t => t.type === 'saving');

    const income = incomeList.reduce((s, t) => s + Number(t.amount || 0), 0);
    const expense = expenseList.reduce((s, t) => s + Number(t.amount || 0), 0);
    const saving = savingList.reduce((s, t) => s + Number(t.amount || 0), 0);
    const balance = income - expense - saving;
    const rate = income > 0 ? Math.round((saving / income) * 100) : 0;

    const balEl = document.getElementById('kpi-balance');
    balEl.textContent = fmtMoney(balance);
    balEl.className = 'kpi-value tabular' + (balance < 0 ? ' text-error' : '');
    document.getElementById('kpi-balance-sub').textContent = state.monthFilter === 'all' ? '全部期間結餘' : `${state.monthFilter.replace('-', '年')}月結餘`;
    document.getElementById('kpi-income').textContent = fmtMoney(income);
    document.getElementById('kpi-income-count').textContent = `${incomeList.length} 筆收入`;
    document.getElementById('kpi-expense').textContent = fmtMoney(expense);
    document.getElementById('kpi-expense-count').textContent = `${expenseList.length} 筆支出`;
    document.getElementById('kpi-saving').textContent = fmtMoney(saving);
    document.getElementById('kpi-saving-rate').textContent = `儲蓄率 ${rate}%`;

    const maxVal = Math.max(income, expense, saving, 1);
    document.getElementById('bar-chart').innerHTML = [
      { label: '收入', val: income, color: 'var(--success)' },
      { label: '支出', val: expense, color: 'var(--error)' },
      { label: '儲錢', val: saving, color: 'var(--primary)' }
    ].map(b => `
      <div class="bar-row">
        <div class="bar-meta">
          <span style="color:var(--muted); font-weight:500;">${b.label}</span>
          <span class="tabular" style="font-weight:600;">${fmtMoney(b.val)}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${income || expense || saving ? Math.round((b.val / maxVal) * 100) : 0}%; background:${b.color}"></div>
        </div>
      </div>
    `).join('');

    const byCat = {};
    expenseList.forEach(t => {
      const k = t.category || '未分類';
      byCat[k] = (byCat[k] || 0) + Number(t.amount || 0);
    });
    const entries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const donutEl = document.getElementById('donut-chart');
    if (entries.length === 0 || expense === 0) {
      donutEl.innerHTML = '<p style="margin:0; width:100%; text-align:center; font-size:12px; color:var(--muted); padding:16px 0;">此期間暫無支出紀錄</p>';
    } else {
      const r = 52;
      const c = 2 * Math.PI * r;
      let offset = 0;
      const circles = entries.slice(0, 6).map(([cat, val], i) => {
        const dash = (val / expense) * c;
        const el = `<circle cx="66" cy="66" r="${r}" fill="none" stroke="${CHART_COLORS[i % CHART_COLORS.length]}" stroke-width="18" stroke-dasharray="${dash} ${c - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 66 66)" />`;
        offset += dash;
        return el;
      }).join('');

      const legend = entries.slice(0, 6).map(([cat, val], i) => `
        <div class="legend-row">
          <span class="legend-left">
            <span class="dot" style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></span>
            <span class="truncate">${escapeHtml(cat)}</span>
          </span>
          <span class="tabular" style="color:var(--muted); white-space:nowrap;">${Math.round((val / expense) * 100)}% · ${fmtMoney(val)}</span>
        </div>
      `).join('');

      donutEl.innerHTML = `
        <div class="donut-svg-box">
          <svg width="132" height="132" viewBox="0 0 132 132">
            <circle cx="66" cy="66" r="${r}" fill="none" stroke="var(--sidebar)" stroke-width="18" />
            ${circles}
          </svg>
          <div class="donut-center">
            <span style="font-size:11px; color:var(--muted);">總支出</span>
            <span class="tabular" style="font-size:12px; font-weight:700;">${fmtMoney(expense)}</span>
          </div>
        </div>
        <div class="donut-legend">${legend}</div>
      `;
    }
  }

  function renderGoals() {
    const grid = document.getElementById('goals-grid');
    const summaryEl = document.getElementById('goals-overall-summary');

    if (state.data.goals.length === 0) {
      summaryEl.textContent = '尚未設定儲錢目標，點擊右邊「+ 新增儲錢目標」開始規劃。';
      grid.innerHTML = `
        <div class="empty-goals">
          <div style="font-weight:600; margin-bottom:4px;">暫時未有儲錢目標</div>
          <div style="font-size:12px; color:var(--muted);">建立目標後，系統會自動計算目前進度與距離目標還差幾多。</div>
        </div>
      `;
      return;
    }

    const totalTarget = state.data.goals.reduce((s, g) => s + Number(g.target || 0), 0);
    const totalSaved = state.data.goals.reduce((s, g) => s + getGoalSavedAmount(g), 0);
    const totalRem = Math.max(0, totalTarget - totalSaved);
    summaryEl.textContent = totalRem > 0
      ? `所有目標合共已存 ${fmtMoney(totalSaved)} / ${fmtMoney(totalTarget)}，總共仲差 ${fmtMoney(totalRem)}`
      : `所有儲錢目標均已達成！（已存 ${fmtMoney(totalSaved)}）`;

    grid.innerHTML = state.data.goals.map(goal => {
      const saved = getGoalSavedAmount(goal);
      const target = Number(goal.target || 1);
      const rem = Math.max(0, target - saved);
      const pct = Math.min(100, Math.round((saved / target) * 1000) / 10);
      const done = saved >= target;

      let pace = '';
      if (!done && goal.deadline) {
        const days = Math.ceil((new Date(goal.deadline + 'T23:59:59') - Date.now()) / 86400000);
        if (days > 0) {
          const perDay = rem / days;
          pace = days > 45 ? `剩 ${days} 天（每月約需存 ${fmtMoney(Math.ceil(perDay * 30))}）` : `剩 ${days} 天（每日約需存 ${fmtMoney(Math.ceil(perDay))}）`;
        } else {
          pace = `已過目標日期 (${goal.deadline})`;
        }
      } else if (done) {
        pace = '🎉 已達成目標！';
      }

      return `
        <div class="card goal-card">
          <div class="goal-top">
            <div style="min-width:0;">
              <div class="goal-title">
                <span class="dot" style="background:${goal.color}"></span>
                <h3 class="truncate">${escapeHtml(goal.name)}</h3>
              </div>
              ${pace ? `<p class="goal-pace">${escapeHtml(pace)}</p>` : ''}
            </div>
            <button data-edit-goal="${escapeHtml(goal.id)}" type="button" class="btn btn-xs">編輯</button>
          </div>
          <div>
            <div class="goal-progress-labels">
              <span class="tabular" style="font-weight:600;">${fmtMoney(saved)} <span style="font-weight:400; color:var(--muted);">/ ${fmtMoney(target)}</span></span>
              <span class="tabular" style="font-weight:700; color:${done ? 'var(--success)' : goal.color};">${pct}%</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%; background:${done ? 'var(--success)' : goal.color}"></div>
            </div>
          </div>
          <div class="goal-footer">
            <div>
              ${done
                ? `<span class="text-success" style="font-weight:600;">超額 ${fmtMoney(saved - target)}</span>`
                : `<span style="color:var(--muted);">距離目標差 </span><strong class="tabular">${fmtMoney(rem)}</strong>`}
            </div>
            <button data-deposit-goal="${escapeHtml(goal.id)}" type="button" class="btn btn-primary btn-sm">+ 存入</button>
          </div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('[data-edit-goal]').forEach(btn => {
      btn.addEventListener('click', () => openGoalModal(btn.dataset.editGoal));
    });
    grid.querySelectorAll('[data-deposit-goal]').forEach(btn => {
      btn.addEventListener('click', () => openTxModal('saving', null, btn.dataset.depositGoal));
    });
  }

  function renderTransactions() {
    document.querySelectorAll('[data-type-filter]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.typeFilter === state.typeFilter);
    });

    let list = getPeriodTransactions();
    if (state.typeFilter !== 'all') list = list.filter(t => t.type === state.typeFilter);
    const q = state.search.trim().toLowerCase();
    if (q) {
      list = list.filter(t => {
        const g = state.data.goals.find(x => x.id === t.goalId);
        return (t.note || '').toLowerCase().includes(q) || (t.category || '').toLowerCase().includes(q) || (g?.name || '').toLowerCase().includes(q);
      });
    }
    list = [...list].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));

    const el = document.getElementById('tx-list');
    if (list.length === 0) {
      el.innerHTML = '<div style="padding:36px 16px; text-align:center; font-size:12px; color:var(--muted);">暫時沒有任何紀錄，點擊右上角「+ 新增紀錄」開始記帳。</div>';
      return;
    }

    el.innerHTML = list.map(tx => {
      const isIncome = tx.type === 'income';
      const isSaving = tx.type === 'saving';
      const color = isIncome ? 'var(--success)' : (isSaving ? 'var(--primary)' : 'var(--error)');
      const sign = isIncome ? '+' : (isSaving ? '★ ' : '−');
      const goal = isSaving ? state.data.goals.find(g => g.id === tx.goalId) : null;
      const sub = isSaving ? (goal ? `目標：${goal.name}` : '一般儲蓄') : (tx.category || '未分類');
      return `
        <button data-edit-tx="${escapeHtml(tx.id)}" type="button" class="tx-row">
          <div class="tx-left">
            <span class="tx-badge" style="background:${color}">${isIncome ? '入' : (isSaving ? '儲' : '支')}</span>
            <div style="min-width:0;">
              <div class="tx-title truncate">${escapeHtml(tx.note || sub)}</div>
              <div class="tx-sub truncate">${escapeHtml(sub)} · ${escapeHtml(tx.date || '')}</div>
            </div>
          </div>
          <div class="tx-amount tabular" style="color:${color}">${sign}${fmtMoney(tx.amount)}</div>
        </button>
      `;
    }).join('');

    el.querySelectorAll('[data-edit-tx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tx = state.data.transactions.find(t => t.id === btn.dataset.editTx);
        if (tx) openTxModal(tx.type, tx.id);
      });
    });
  }

  function renderAll() {
    renderBrand();
    renderMonthFilter();
    renderKPIs();
    renderGoals();
    renderTransactions();
  }

  // --- Category Select inside Tx Modal ---
  function populateTxCategorySelect(type, selectedValue = '') {
    const cats = getCatsByType(type);
    const sel = document.getElementById('tx-category');
    const options = ['未分類', ...cats];
    if (selectedValue && !options.includes(selectedValue)) options.push(selectedValue);
    sel.innerHTML = options.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    sel.value = selectedValue && options.includes(selectedValue) ? selectedValue : '未分類';
  }

  function setTxTypeUI(type, presetCat = '') {
    state.editingTxType = type;
    document.querySelectorAll('[data-tx-type]').forEach(btn => {
      const t = btn.dataset.txType;
      btn.className = t === type ? `active-${t}` : '';
    });
    const catWrap = document.getElementById('tx-category-wrap');
    const goalWrap = document.getElementById('tx-goal-wrap');
    if (type === 'saving') {
      catWrap.classList.add('hidden');
      goalWrap.classList.remove('hidden');
      document.getElementById('tx-goal').innerHTML = [
        '<option value="">一般儲蓄（不指定目標）</option>',
        ...state.data.goals.map(g => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}（差 ${fmtMoney(Math.max(0, g.target - getGoalSavedAmount(g)))}）</option>`)
      ].join('');
    } else {
      catWrap.classList.remove('hidden');
      goalWrap.classList.add('hidden');
      populateTxCategorySelect(type, presetCat);
    }
  }

  function openTxModal(type = 'expense', editId = null, presetGoalId = '') {
    state.editingTxId = editId;
    document.getElementById('modal-tx-title').textContent = editId ? '編輯紀錄' : '新增紀錄';
    document.getElementById('tx-new-cat-input').value = '';
    const delBtn = document.getElementById('btn-delete-tx');
    if (editId) {
      const tx = state.data.transactions.find(t => t.id === editId);
      if (!tx) return;
      setTxTypeUI(tx.type, tx.category || '未分類');
      document.getElementById('tx-amount').value = tx.amount;
      document.getElementById('tx-date').value = tx.date || todayISO();
      document.getElementById('tx-note').value = tx.note || '';
      if (tx.type === 'saving') document.getElementById('tx-goal').value = tx.goalId || '';
      delBtn.classList.remove('hidden');
    } else {
      setTxTypeUI(type);
      document.getElementById('tx-amount').value = '';
      document.getElementById('tx-date').value = todayISO();
      document.getElementById('tx-note').value = '';
      if (type === 'saving' && presetGoalId) document.getElementById('tx-goal').value = presetGoalId;
      delBtn.classList.add('hidden');
    }
    document.getElementById('modal-tx').classList.remove('hidden');
    setTimeout(() => document.getElementById('tx-amount').focus(), 40);
  }

  // --- Goal Modal ---
  function renderGoalColors() {
    const el = document.getElementById('goal-color-picker');
    el.innerHTML = CHART_COLORS.map(c => `<button type="button" data-gcolor="${c}" class="color-swatch ${state.selectedGoalColor === c ? 'active' : ''}" style="background:${c}" aria-label="選擇顏色"></button>`).join('');
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      state.selectedGoalColor = b.dataset.gcolor;
      renderGoalColors();
    }));
  }

  function openGoalModal(editId = null) {
    state.editingGoalId = editId;
    document.getElementById('modal-goal-title').textContent = editId ? '編輯儲錢目標' : '新增儲錢目標';
    const delBtn = document.getElementById('btn-delete-goal');
    if (editId) {
      const g = state.data.goals.find(x => x.id === editId);
      if (!g) return;
      document.getElementById('goal-name').value = g.name;
      document.getElementById('goal-target').value = g.target;
      document.getElementById('goal-deadline').value = g.deadline || '';
      document.getElementById('goal-initial').value = g.initial || 0;
      state.selectedGoalColor = g.color || CHART_COLORS[0];
      delBtn.classList.remove('hidden');
    } else {
      document.getElementById('goal-name').value = '';
      document.getElementById('goal-target').value = '';
      document.getElementById('goal-deadline').value = '';
      document.getElementById('goal-initial').value = 0;
      state.selectedGoalColor = CHART_COLORS[state.data.goals.length % CHART_COLORS.length];
      delBtn.classList.add('hidden');
    }
    renderGoalColors();
    document.getElementById('modal-goal').classList.remove('hidden');
    setTimeout(() => document.getElementById('goal-name').focus(), 40);
  }

  // --- Settings & Category Manager ---
  function openSettingsModal(focusType = 'expense') {
    state.manageCatType = focusType;
    document.getElementById('setting-title').value = state.data.title || '財務管家';
    document.getElementById('setting-subtitle').value = state.data.subtitle || '';
    document.getElementById('setting-currency').value = state.data.currency || 'HK$';
    document.getElementById('manage-new-cat-name').value = '';
    renderManageCategories();
    document.getElementById('modal-settings').classList.remove('hidden');
  }

  function renderManageCategories() {
    document.getElementById('tab-cat-expense').classList.toggle('active', state.manageCatType === 'expense');
    document.getElementById('tab-cat-income').classList.toggle('active', state.manageCatType === 'income');

    const cats = getCatsByType(state.manageCatType);
    const listEl = document.getElementById('cat-manage-list');
    if (cats.length === 0) {
      listEl.innerHTML = `<div style="padding:14px; text-align:center; font-size:12px; color:var(--muted); border:1px dashed var(--border); border-radius:8px;">尚未新增${state.manageCatType === 'income' ? '收入' : '支出'}分類，請在上方輸入新增。</div>`;
      return;
    }

    listEl.innerHTML = cats.map(name => `
      <div class="cat-manage-item">
        <span class="truncate">${escapeHtml(name)}</span>
        <div class="cat-manage-actions">
          <button type="button" class="btn btn-xs" data-rename-cat="${escapeHtml(name)}">編輯</button>
          <button type="button" class="btn-danger-text" data-del-cat="${escapeHtml(name)}">刪除</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-rename-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        const oldName = btn.dataset.renameCat;
        state.renamingCat = { type: state.manageCatType, oldName };
        document.getElementById('rename-cat-input').value = oldName;
        document.getElementById('modal-rename-cat').classList.remove('hidden');
        setTimeout(() => document.getElementById('rename-cat-input').focus(), 40);
      });
    });

    listEl.querySelectorAll('[data-del-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.delCat;
        const type = state.manageCatType;
        openConfirm('刪除分類', `確定要刪除「${name}」嗎？使用此分類的紀錄將保留並自動改為「未分類」。`, () => {
          if (type === 'income') {
            state.data.incomeCategories = state.data.incomeCategories.filter(c => c !== name);
          } else {
            state.data.expenseCategories = state.data.expenseCategories.filter(c => c !== name);
          }
          state.data.transactions.forEach(t => {
            if (t.type === type && t.category === name) t.category = '未分類';
          });
          saveData();
          renderManageCategories();
          if (state.editingTxType === type) populateTxCategorySelect(type);
          renderAll();
          showToast(`已刪除分類「${name}」`);
        });
      });
    });
  }

  function addCategory(type, rawName) {
    const name = rawName.trim();
    if (!name || name === '未分類') return false;
    const arr = getCatsByType(type);
    if (arr.includes(name)) {
      showToast('此分類已存在');
      return false;
    }
    arr.push(name);
    saveData();
    return true;
  }

  // --- Confirm ---
  let confirmFn = null;
  function openConfirm(title, desc, fn) {
    confirmFn = fn;
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-desc').textContent = desc;
    document.getElementById('modal-confirm').classList.remove('hidden');
  }

  // --- Bind Events ---
  document.getElementById('btn-theme').addEventListener('click', () => {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });
  document.getElementById('btn-open-settings').addEventListener('click', () => openSettingsModal('expense'));
  document.getElementById('close-settings-modal').addEventListener('click', () => document.getElementById('modal-settings').classList.add('hidden'));
  document.getElementById('btn-save-settings').addEventListener('click', () => {
    state.data.title = document.getElementById('setting-title').value.trim() || '財務管家';
    state.data.subtitle = document.getElementById('setting-subtitle').value.trim();
    state.data.currency = document.getElementById('setting-currency').value.trim() || 'HK$';
    saveData();
    document.getElementById('modal-settings').classList.add('hidden');
    renderAll();
    showToast('已儲存設定');
  });

  document.getElementById('tab-cat-expense').addEventListener('click', () => {
    state.manageCatType = 'expense';
    renderManageCategories();
  });
  document.getElementById('tab-cat-income').addEventListener('click', () => {
    state.manageCatType = 'income';
    renderManageCategories();
  });
  document.getElementById('btn-manage-add-cat').addEventListener('click', () => {
    const input = document.getElementById('manage-new-cat-name');
    if (addCategory(state.manageCatType, input.value)) {
      showToast(`已新增分類「${input.value.trim()}」`);
      input.value = '';
      renderManageCategories();
    }
  });
  document.getElementById('manage-new-cat-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('btn-manage-add-cat').click();
    }
  });

  // Rename Category modal
  document.getElementById('close-rename-cat').addEventListener('click', () => document.getElementById('modal-rename-cat').classList.add('hidden'));
  document.getElementById('cancel-rename-cat').addEventListener('click', () => document.getElementById('modal-rename-cat').classList.add('hidden'));
  document.getElementById('form-rename-cat').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.renamingCat) return;
    const newName = document.getElementById('rename-cat-input').value.trim();
    if (!newName || newName === '未分類') return;
    const { type, oldName } = state.renamingCat;
    const arr = getCatsByType(type);
    if (newName !== oldName && arr.includes(newName)) {
      showToast('分類名稱已重複');
      return;
    }
    const idx = arr.indexOf(oldName);
    if (idx >= 0) arr[idx] = newName;
    state.data.transactions.forEach(t => {
      if (t.type === type && t.category === oldName) t.category = newName;
    });
    saveData();
    state.renamingCat = null;
    document.getElementById('modal-rename-cat').classList.add('hidden');
    renderManageCategories();
    renderAll();
    showToast(`已更新分類名稱為「${newName}」`);
  });

  // Inline category add/manage inside Tx modal
  document.getElementById('btn-tx-add-cat').addEventListener('click', () => {
    const input = document.getElementById('tx-new-cat-input');
    const name = input.value.trim();
    if (!name) return;
    if (addCategory(state.editingTxType, name)) {
      populateTxCategorySelect(state.editingTxType, name);
      input.value = '';
      showToast(`已新增分類「${name}」`);
    }
  });
  document.getElementById('btn-tx-manage-cats').addEventListener('click', () => {
    openSettingsModal(state.editingTxType === 'income' ? 'income' : 'expense');
  });

  document.getElementById('month-filter').addEventListener('change', (e) => {
    state.monthFilter = e.target.value;
    renderKPIs();
    renderTransactions();
  });
  document.getElementById('btn-open-tx').addEventListener('click', () => openTxModal('expense'));
  document.querySelectorAll('[data-quick-tx]').forEach(b => b.addEventListener('click', () => openTxModal(b.dataset.quickTx)));
  document.getElementById('btn-add-goal').addEventListener('click', () => openGoalModal(null));
  document.querySelectorAll('[data-type-filter]').forEach(b => b.addEventListener('click', () => {
    state.typeFilter = b.dataset.typeFilter;
    renderTransactions();
  }));
  document.getElementById('tx-search').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderTransactions();
  });

  document.querySelectorAll('[data-tx-type]').forEach(b => b.addEventListener('click', () => setTxTypeUI(b.dataset.txType)));
  document.getElementById('close-tx-modal').addEventListener('click', () => document.getElementById('modal-tx').classList.add('hidden'));
  document.getElementById('cancel-tx-modal').addEventListener('click', () => document.getElementById('modal-tx').classList.add('hidden'));
  document.getElementById('form-tx').addEventListener('submit', (e) => {
    e.preventDefault();
    const amount = parseFloat(document.getElementById('tx-amount').value);
    if (!amount || amount <= 0) return;
    const type = state.editingTxType;
    const payload = {
      type,
      amount,
      date: document.getElementById('tx-date').value || todayISO(),
      category: type === 'saving' ? '儲錢' : (document.getElementById('tx-category').value || '未分類'),
      goalId: type === 'saving' ? document.getElementById('tx-goal').value : '',
      note: document.getElementById('tx-note').value.trim()
    };
    if (state.editingTxId) {
      const idx = state.data.transactions.findIndex(t => t.id === state.editingTxId);
      if (idx >= 0) state.data.transactions[idx] = { ...state.data.transactions[idx], ...payload };
      showToast('已更新紀錄');
    } else {
      state.data.transactions.unshift({ id: uid('t'), ...payload });
      showToast(type === 'saving' ? '已存入儲蓄！' : '已新增紀錄');
    }
    saveData();
    document.getElementById('modal-tx').classList.add('hidden');
    renderAll();
  });
  document.getElementById('btn-delete-tx').addEventListener('click', () => {
    const id = state.editingTxId;
    if (!id) return;
    document.getElementById('modal-tx').classList.add('hidden');
    openConfirm('刪除紀錄', '確定要刪除這筆紀錄嗎？若為儲錢紀錄，對應目標進度也會同步扣回。', () => {
      state.data.transactions = state.data.transactions.filter(t => t.id !== id);
      saveData();
      renderAll();
      showToast('已刪除紀錄');
    });
  });

  document.getElementById('close-goal-modal').addEventListener('click', () => document.getElementById('modal-goal').classList.add('hidden'));
  document.getElementById('cancel-goal-modal').addEventListener('click', () => document.getElementById('modal-goal').classList.add('hidden'));
  document.getElementById('form-goal').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('goal-name').value.trim();
    const target = parseFloat(document.getElementById('goal-target').value);
    if (!name || !target || target <= 0) return;
    const payload = {
      name,
      target,
      deadline: document.getElementById('goal-deadline').value || '',
      initial: Math.max(0, parseFloat(document.getElementById('goal-initial').value) || 0),
      color: state.selectedGoalColor
    };
    if (state.editingGoalId) {
      const idx = state.data.goals.findIndex(g => g.id === state.editingGoalId);
      if (idx >= 0) state.data.goals[idx] = { ...state.data.goals[idx], ...payload };
      showToast(`已更新目標「${name}」`);
    } else {
      state.data.goals.push({ id: uid('g'), ...payload });
      showToast(`已新增儲錢目標「${name}」`);
    }
    saveData();
    document.getElementById('modal-goal').classList.add('hidden');
    renderAll();
  });
  document.getElementById('btn-delete-goal').addEventListener('click', () => {
    const g = state.data.goals.find(x => x.id === state.editingGoalId);
    if (!g) return;
    document.getElementById('modal-goal').classList.add('hidden');
    openConfirm('刪除儲錢目標', `確定要刪除「${g.name}」嗎？過去的儲錢紀錄會保留為一般儲蓄。`, () => {
      state.data.goals = state.data.goals.filter(x => x.id !== g.id);
      state.data.transactions.forEach(t => { if (t.goalId === g.id) t.goalId = ''; });
      saveData();
      renderAll();
      showToast(`已刪除目標「${g.name}」`);
    });
  });

  const backupModal = document.getElementById('modal-backup');
  document.getElementById('btn-backup').addEventListener('click', () => backupModal.classList.remove('hidden'));
  document.getElementById('close-backup-modal').addEventListener('click', () => backupModal.classList.add('hidden'));
  document.getElementById('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finance-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出 JSON 備份檔');
  });
  document.getElementById('input-import-json').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!Array.isArray(parsed.goals) || !Array.isArray(parsed.transactions)) throw new Error();
        state.data = {
          ...createEmptyData(),
          ...parsed,
          expenseCategories: Array.isArray(parsed.expenseCategories) ? parsed.expenseCategories : [],
          incomeCategories: Array.isArray(parsed.incomeCategories) ? parsed.incomeCategories : []
        };
        saveData();
        backupModal.classList.add('hidden');
        renderAll();
        showToast('已還原備份資料');
      } catch (_) {
        showToast('匯入失敗：JSON 格式不正確');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });
  document.getElementById('btn-clear-all').addEventListener('click', () => {
    backupModal.classList.add('hidden');
    openConfirm('清空所有資料', '這會移除所有分類、收支紀錄與儲錢目標。確定要清空嗎？', () => {
      state.data = createEmptyData();
      saveData();
      renderAll();
      showToast('已清空所有資料');
    });
  });

  document.getElementById('cancel-confirm').addEventListener('click', () => {
    confirmFn = null;
    document.getElementById('modal-confirm').classList.add('hidden');
  });
  document.getElementById('ok-confirm').addEventListener('click', () => {
    if (confirmFn) confirmFn();
    confirmFn = null;
    document.getElementById('modal-confirm').classList.add('hidden');
  });

  ['modal-tx', 'modal-goal', 'modal-settings', 'modal-rename-cat', 'modal-backup', 'modal-confirm'].forEach(id => {
    const el = document.getElementById(id);
    el.addEventListener('click', (e) => { if (e.target === el) el.classList.add('hidden'); });
  });

  initTheme();
  loadData();
  renderAll();
})();
