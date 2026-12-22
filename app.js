(() => {
  'use strict';

  const STORAGE_KEY = 'finance_tracker_v1';
  const THEME_KEY = 'finance_tracker_theme_v1';
  const CHART_COLORS = [
    '#2563eb', '#0d9488', '#d97706', '#e11d48', '#4f46e5', '#65a30d'
  ];
  const EXPENSE_CATS = ['飲食', '交通', '購物', '娛樂', '住屋／帳單', '學習', '醫療', '其他支出'];
  const INCOME_CATS = ['薪金', '兼職／外快', '獎金', '投資回報', '零用錢', '其他收入'];

  function todayISO(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const DEFAULT_DATA = {
    currency: 'HK$',
    goals: [
      { id: 'g-1', name: '應急備用金', target: 30000, initial: 12000, deadline: todayISO(180), color: CHART_COLORS[0] },
      { id: 'g-2', name: '日本旅行基金', target: 15000, initial: 4500, deadline: todayISO(120), color: CHART_COLORS[1] }
    ],
    transactions: [
      { id: 't-1', type: 'income', amount: 18500, category: '薪金', note: '本月薪金', date: todayISO(-10), goalId: '' },
      { id: 't-2', type: 'expense', amount: 4200, category: '住屋／帳單', note: '租金與水電', date: todayISO(-9), goalId: '' },
      { id: 't-3', type: 'saving', amount: 3000, category: '儲錢', note: '每月固定儲蓄', date: todayISO(-8), goalId: 'g-1' },
      { id: 't-4', type: 'saving', amount: 2000, category: '儲錢', note: '撥入旅行基金', date: todayISO(-7), goalId: 'g-2' },
      { id: 't-5', type: 'expense', amount: 680, category: '飲食', note: '日常餐飲', date: todayISO(-4), goalId: '' },
      { id: 't-6', type: 'expense', amount: 320, category: '交通', note: '八達通增值', date: todayISO(-2), goalId: '' }
    ]
  };

  const state = {
    data: { currency: 'HK$', goals: [], transactions: [] },
    monthFilter: 'all',
    typeFilter: 'all',
    search: '',
    editingTxId: null,
    editingTxType: 'expense',
    editingGoalId: null,
    selectedGoalColor: CHART_COLORS[0]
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
          state.data = parsed;
          return;
        }
      }
      state.data = JSON.parse(JSON.stringify(DEFAULT_DATA));
      saveData();
    } catch (_) {
      state.data = JSON.parse(JSON.stringify(DEFAULT_DATA));
    }
  }

  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
    } catch (_) {
      document.getElementById('storage-hint').textContent = '儲存空間已滿，請先匯出 JSON 備份。';
    }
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
          <div class="progress-fill" style="width:${Math.round((b.val / maxVal) * 100)}%; background:${b.color}"></div>
        </div>
      </div>
    `).join('');

    const byCat = {};
    expenseList.forEach(t => {
      const k = t.category || '其他支出';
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
          <div style="font-weight:600; margin-bottom:4px;">還沒有儲錢目標</div>
          <div style="font-size:12px; color:var(--muted);">例如：旅行基金、應急備用金、買新電腦，系統會自動計算距離目標還差幾多。</div>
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
            <button data-edit-goal="${escapeHtml(goal.id)}" type="button" class="btn btn-sm" style="padding:3px 8px;">編輯</button>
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
      el.innerHTML = '<div style="padding:36px 16px; text-align:center; font-size:12px; color:var(--muted);">找不到符合的紀錄，點擊右上角「+ 新增紀錄」開始記帳。</div>';
      return;
    }

    el.innerHTML = list.map(tx => {
      const isIncome = tx.type === 'income';
      const isSaving = tx.type === 'saving';
      const color = isIncome ? 'var(--success)' : (isSaving ? 'var(--primary)' : 'var(--error)');
      const sign = isIncome ? '+' : (isSaving ? '★ ' : '−');
      const goal = isSaving ? state.data.goals.find(g => g.id === tx.goalId) : null;
      const sub = isSaving ? (goal ? `目標：${goal.name}` : '一般儲蓄') : (tx.category || (isIncome ? '收入' : '支出'));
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
    document.getElementById('currency-select').value = state.data.currency || 'HK$';
    renderMonthFilter();
    renderKPIs();
    renderGoals();
    renderTransactions();
  }

  // --- Modals ---
  function setTxTypeUI(type) {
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
      const cats = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
      document.getElementById('tx-category').innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    }
  }

  function openTxModal(type = 'expense', editId = null, presetGoalId = '') {
    state.editingTxId = editId;
    document.getElementById('modal-tx-title').textContent = editId ? '編輯紀錄' : '新增紀錄';
    const delBtn = document.getElementById('btn-delete-tx');
    if (editId) {
      const tx = state.data.transactions.find(t => t.id === editId);
      if (!tx) return;
      setTxTypeUI(tx.type);
      document.getElementById('tx-amount').value = tx.amount;
      document.getElementById('tx-date').value = tx.date || todayISO();
      document.getElementById('tx-note').value = tx.note || '';
      if (tx.type === 'saving') document.getElementById('tx-goal').value = tx.goalId || '';
      else document.getElementById('tx-category').value = tx.category || (tx.type === 'income' ? INCOME_CATS[0] : EXPENSE_CATS[0]);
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
  document.getElementById('currency-select').addEventListener('change', (e) => {
    state.data.currency = e.target.value;
    saveData();
    renderAll();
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
      category: type === 'saving' ? '儲錢' : document.getElementById('tx-category').value,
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
        state.data = parsed;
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
    openConfirm('清空所有資料', '這會移除目前所有收支紀錄與儲錢目標，讓你從零開始。確定要清空嗎？', () => {
      state.data = { currency: state.data.currency || 'HK$', goals: [], transactions: [] };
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

  ['modal-tx', 'modal-goal', 'modal-backup', 'modal-confirm'].forEach(id => {
    const el = document.getElementById(id);
    el.addEventListener('click', (e) => { if (e.target === el) el.classList.add('hidden'); });
  });

  initTheme();
  loadData();
  renderAll();
})();
