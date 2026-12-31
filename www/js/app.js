// 起動・画面の切り替え・入力とボタン操作の振り分け。
// 画面遷移は URL の #（ハッシュ）で行うので、GitHub Pages でも Capacitor（ネイティブアプリ）でもそのまま動く。

import {
  addDays, addMonths, applySign, dailySeries, dateStr, firstDate, forecast, goalProgress,
  monthOf, monthStats, monthlySeries, monthlyUsage, playMinutes, portfolio, roundYen, summarize, timeStr, typeLabel, workStats,
} from './calculation.js';
import { diagnose, guessMachineType } from './analysis.js';
import { GUIDES, guideKeyFor } from './guides.js';
import { ValidationError, createDataService } from './data.js';
import { createDefaultStorage } from './storage.js';
import { barChart, lineChart, stackedBarChart } from './chart.js';
import { confetti, countUp, enter, floatDelta, motionOK, pop } from './motion.js';
import { ask } from './dialog.js';
import { pendingNotices } from './notify.js';
import { limit } from './plan.js';
import * as ui from './ui.js';
import * as calc from './calc.js';
import { monthlyReview, reviewToNotify } from './review.js';

const VERSION = '1.8.0';
const STORAGE_LABELS = {
  indexeddb: 'この端末（IndexedDB）',
  localstorage: 'この端末（localStorage）',
  memory: '一時保存（閉じると消えます。プライベートブラウズを解除してください）',
};

const main = document.getElementById('main');
let data;
let draft = null;
let draftKey = '';
let preferStoreId = null;
let lastRoute = '';
let installPrompt = null;
const historyState = { month: monthOf(dateStr(new Date())), store: 'all' };
const chartState = { range: '3m' };
const diagState = { range: 'month' };

// ---- 画面 ----

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || 'home', id: parts[1] ?? null, from: parts[2] ?? null, key: parts.join('/') };
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function buildVM() {
  const today = dateStr(new Date());
  const method = data.settings.roundingMethod;
  const pf = portfolio(data.stores, data.transactions, method);
  const thisMonth = monthOf(today);
  const vm = {
    data, today, method, pf, thisMonth,
    month: monthStats(data.stores, data.transactions, thisMonth),
    goal: goalProgress(pf.totalMedals, data.settings.targetMedals),
    summarize: (txs) => summarize(data.stores, txs),
    work: (txs) => workStats(data.stores, txs),
    diagnosis: (range) => {
      const from = range === 'month' ? `${thisMonth}-01` : range === '3m' ? `${addMonths(thisMonth, -2)}-01` : undefined;
      return diagnose(data.stores, data.transactions, { from, to: today });
    },
  };
  return Object.defineProperties(vm, {
    fc: { get: () => forecast(data.stores, data.transactions, today, { method }) },
    notices: {
      get: () => pendingNotices({
        stores: data.stores, transactions: data.transactions, totalMedals: pf.totalMedals,
        targetMedals: data.settings.targetMedals, today,
        monthProfit: vm.month.profit,
        monthlyLossLimit: data.settings.monthlyLossLimit,
        weeklyHoursLimit: data.settings.weeklyHoursLimit,
      }),
    },
    machines: { get: () => [...new Set(data.transactions.map((t) => t.machine).filter(Boolean))].slice(0, 30) },
    reviewMonth: { get: () => reviewToNotify(data.transactions, thisMonth, data.settings.reviewSeenMonth) },
  });
}

function newDraft() {
  const now = new Date();
  const ids = data.stores.map((s) => s.id);
  // 前回使った店舗 → お気に入り（先頭に並んでいる）→ 最初の店舗
  const storeId = [preferStoreId, data.settings.lastStoreId].find((id) => id && ids.includes(id)) ?? ids[0] ?? null;
  preferStoreId = null;
  const d = {
    editId: null, storeId, medals: '', type: 'play', payout: '', investment: '',
    // 1回目（新しく記録を開いたとき）は開始時刻を今の時刻にし、終了時刻は空けておく
    date: dateStr(now), time: '', startTime: timeStr(now), expectedValue: '', machine: '', machineNumber: '', memo: '',
    machineType: '', games: '', high: '',
    inputMode: data.settings.recordInputMode, balanceAfter: '',
    detailOpen: data.settings.recordDetailOpen, startMedals: '', endMedals: '',
  };
  return d;
}

function draftFromTx(t) {
  const d = t.detail ?? {};
  const s = (v) => (v == null ? '' : String(v));
  const payout = d.payout ?? (t.cash > 0 ? t.cash : null);
  const investment = d.investment ?? (t.cash < 0 ? -t.cash : null);
  // 2回目（開始時刻だけ入っていて終了時刻がない記録を開いたとき）は、終了時刻を今の時刻にする。
  // 3回目以降は終了時刻が入っているので何もしない
  const unfinished = Boolean(d.startTime) && !t.time;
  return {
    editId: t.id, storeId: t.storeId, medals: String(t.medals), type: t.type,
    payout: s(payout), investment: s(investment), date: t.date, time: unfinished ? timeStr(new Date()) : t.time,
    startTime: d.startTime ?? '', expectedValue: s(d.expectedValue),
    machine: t.machine, machineNumber: t.machineNumber, memo: t.memo,
    machineType: t.machineType ?? '', games: s(d.games), high: s(d.high),
    inputMode: data.settings.recordInputMode, balanceAfter: '',
    detailOpen: unfinished || t.type !== 'exchange' && Boolean(t.machine || t.machineNumber || t.memo || t.cash || d.startMedals != null || d.startTime || d.expectedValue != null || d.games != null),
    // 以前の版の「開始時・終了時の貯メダル」は入力欄をなくしたが、編集しても値は残す
    startMedals: s(d.startMedals), endMedals: s(d.endMedals),
  };
}

function render() {
  const r = parseRoute();
  const vm = buildVM();
  let html;
  let tab = r.name;
  switch (r.name) {
    case 'record': {
      if (draftKey !== r.key || !draft) {
        const tx = r.id ? data.transaction(r.id) : null;
        if (r.id && !tx) return go('#/history');
        draft = tx ? draftFromTx(tx) : newDraft();
        draftKey = r.key;
      }
      if (draft.storeId && !data.store(draft.storeId)) draft.storeId = data.stores[0]?.id ?? null;
      html = ui.recordView(vm, draft);
      if (draft.editId) tab = 'history';
      break;
    }
    case 'history':
      if (r.id === 'charts') html = ui.chartsView(vm, chartState);
      else if (r.id === 'forecast') html = ui.forecastView(vm);
      else if (r.id === 'diagnosis') html = ui.diagnosisView(vm, diagState);
      else html = ui.historyView(vm, historyState);
      break;
    case 'review': {
      // #/review（月の指定なし）は先月。今月より先・記録より前の月には進めない
      const month = /^\d{4}-\d{2}$/.test(r.id ?? '') && r.id <= vm.thisMonth ? r.id : addMonths(vm.thisMonth, -1);
      const first = firstDate(data.stores, data.transactions);
      html = ui.reviewView(vm, monthlyReview(data.stores, data.transactions, month), { canPrev: Boolean(first) && month > monthOf(first) });
      tab = 'history';
      markReviewSeen(month);
      break;
    }
    case 'stores':
      html = ui.storesView(vm);
      break;
    case 'store': {
      const store = r.id && r.id !== 'new' ? data.store(r.id) : null;
      if (r.id !== 'new' && !store) return go('#/stores');
      html = ui.storeFormView(vm, store);
      tab = 'stores';
      break;
    }
    case 'settings':
      html = ui.settingsView(vm, {
        version: VERSION,
        storageLabel: STORAGE_LABELS[data.storageKind],
        standalone: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
        canInstall: Boolean(installPrompt),
        ios: /iPhone|iPad|iPod/.test(navigator.userAgent),
        guides: Object.entries(GUIDES).map(([key, g]) => [key, g.title]),
      });
      break;
    default:
      html = ui.homeView(vm);
      tab = 'home';
  }
  if (r.name !== 'record') draftKey = '';
  main.innerHTML = html;
  document.body.dataset.route = r.name;
  document.documentElement.dataset.route = r.name;
  for (const a of document.querySelectorAll('.nav a')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const entered = lastRoute !== r.key;
  if (entered) {
    window.scrollTo(0, 0);
    lastRoute = r.key;
  }
  mountCharts(vm, { animate: entered || chartAnimate });
  chartAnimate = false;
  if (entered) playMotion(r.name, vm);
}

// ---- 動き（motion.js）：画面を開いたときと、記録を保存したあと ----

let chartAnimate = false; // 期間を切り替えたときもグラフを描く動きを出す
let firstHome = true; // アプリを開いて最初のホームだけ、数字を 0 から数え上げる
let celebrate = null; // 保存した直後：{ before, delta, goalBefore }

function playMotion(name, vm) {
  if (!motionOK()) {
    celebrate = null;
    return;
  }
  enter(main);
  if (name === 'home') {
    const total = main.querySelector('[data-testid="total-medals"]');
    if (celebrate) {
      const c = celebrate;
      celebrate = null;
      countUp(total, { from: c.before, duration: 650 });
      if (c.delta) floatDelta(main.querySelector('.hero'), `${ui.signed(c.delta)}枚`, c.delta > 0);
      pop(total);
      if (c.goalBefore === false && vm.goal?.achieved) setTimeout(confetti, 300);
    } else if (firstHome) {
      for (const id of ['total-medals', 'total-yen', 'month-medals', 'month-profit']) countUp(main.querySelector(`[data-testid="${id}"]`));
    }
    firstHome = false;
  } else if (name === 'history' || name === 'review') {
    for (const el of main.querySelectorAll('.tile-val, .stat-grid strong')) countUp(el, { duration: 550 });
  }
}

function rerenderRecord() {
  main.innerHTML = ui.recordView(buildVM(), draft);
}

// ---- 新しいバージョンのお知らせ ----

function showUpdateBar() {
  if (document.getElementById('update-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'update-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<span>新しいバージョンがあります</span><button type="button" data-action="app-reload">更新</button>';
  document.body.append(bar);
}

// ---- 使い方ガイド ----

function openGuide(key) {
  closeGuide();
  const guide = GUIDES[key] ?? GUIDES.home;
  const el = document.createElement('div');
  el.id = 'guide-layer';
  el.innerHTML = ui.guideSheet(guide);
  document.body.append(el);
  document.documentElement.classList.add('sheet-open');
  el.querySelector('.sheet-head button')?.focus();
}

function closeGuide() {
  document.getElementById('guide-layer')?.remove();
  document.documentElement.classList.remove('sheet-open');
}

// ---- 月ごとのふり返り ----

/** ホームの「先月のふり返り」のお知らせは、見たら（閉じたら）出さない */
function markReviewSeen(month) {
  if (month < addMonths(monthOf(dateStr(new Date())), -1)) return;
  if (data.settings.reviewSeenMonth >= month) return;
  data.updateSettings({ reviewSeenMonth: month }, { silent: true }).catch(fail);
}

// ---- 電卓（記録画面の枚数入力） ----

let calcState = null;

function renderCalc() {
  let el = document.getElementById('calc-layer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'calc-layer';
    document.body.append(el);
    document.documentElement.classList.add('sheet-open');
    el.innerHTML = ui.calcSheet(calcState);
    return;
  }
  // 開いている間はシート自体を作り直さない（作り直すと出現アニメーションが毎回走ってしまう）
  const tpl = document.createElement('template');
  tpl.innerHTML = ui.calcSheet(calcState);
  const next = tpl.content.querySelector('.calc-body');
  const cur = el.querySelector('.calc-body');
  if (next && cur) cur.replaceWith(next);
  else el.innerHTML = tpl.innerHTML;
}

/** 式の最後に数を足す（演算子の後ならつなげ、数の後なら置き換える）。 */
function appendNumber(expr, v) {
  const n = calc.fromValue(v);
  return expr === '' || calc.OPS.includes(expr.at(-1)) ? expr + n : n;
}

function closeCalc() {
  calcState = null;
  document.getElementById('calc-layer')?.remove();
  if (!document.getElementById('guide-layer')) document.documentElement.classList.remove('sheet-open');
}

function mountCharts(vm, { animate = false } = {}) {
  animate = animate && motionOK();
  const hosts = Object.fromEntries([...main.querySelectorAll('[data-chart]')].map((h) => [h.dataset.chart, h]));
  if (!Object.keys(hosts).length) return;
  const range = ui.RANGES.find((x) => x.id === chartState.range);
  const to = vm.today;
  const first = firstDate(data.stores, data.transactions) ?? to;
  let from = range.days ? addDays(to, -(range.days - 1)) : first;
  if (from < first) from = first;
  if (from > to) from = to;
  const series = dailySeries(data.stores, data.transactions, { from, to, method: vm.method });
  const label = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  if (hosts.medals) {
    lineChart(hosts.medals, {
      points: series.map((p) => ({ label: label(p.date), value: p.medals })),
      format: (v) => `${ui.num(v)}枚`, ariaLabel: '貯メダル枚数の推移', animate,
    });
  }
  if (hosts.monthly) {
    barChart(hosts.monthly, {
      items: monthlySeries(data.stores, data.transactions, vm.thisMonth, 12).map((m) => ({
        label: ui.monthLabel(m.month), short: `${Number(m.month.slice(5))}月`, value: roundYen(m.profit, vm.method),
      })),
      format: (v) => `${ui.signed(v)}円`, ariaLabel: '月別収支', animate,
    });
  }
  if (hosts.usage) {
    const y = (v) => roundYen(v, vm.method);
    stackedBarChart(hosts.usage, {
      series: [{ name: '貯メダルの引き落とし', cls: 'medal' }, { name: '現金', cls: 'cash' }],
      items: monthlyUsage(data.stores, data.transactions, vm.thisMonth, 12).map((m) => ({
        label: ui.monthLabel(m.month), short: `${Number(m.month.slice(5))}月`, values: [y(m.medalYen), m.cash], m,
      })),
      format: (it) => `${it.short}：引き落とし ${ui.num(it.m.medals)}枚（${ui.yen(y(it.m.medalYen))}）・現金 ${ui.num(it.m.cash)}円`,
      ariaLabel: '月別の使った分（貯メダルの引き落とし・現金）', animate,
    });
  }
}

// ---- 通知（トースト） ----

let toastTimer;
let toastAction = null;
function toast(message, { actionLabel, onAction, error = false } = {}) {
  const el = document.getElementById('toast');
  el.className = `toast show${error ? ' error' : ''}`;
  el.querySelector('.toast-msg').textContent = message;
  const btn = el.querySelector('.toast-action');
  btn.hidden = !actionLabel;
  btn.textContent = actionLabel ?? '';
  toastAction = onAction ?? null;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; toastAction = null; }, actionLabel ? 5000 : 3000);
}

function fail(e) {
  if (e instanceof ValidationError) toast(e.message, { error: true });
  else {
    console.error(e);
    toast('保存できませんでした。もう一度お試しください。', { error: true });
  }
}

// ---- テーマ ----

function applyTheme() {
  const root = document.documentElement;
  const t = data.settings.theme;
  if (t === 'light' || t === 'dark') root.dataset.theme = t;
  else delete root.dataset.theme;
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]:not([media])')?.setAttribute('content', dark ? '#14161c' : '#f3f4f8');
}

// ---- 保存・読み込み ----

async function download(filename, content, type) {
  // Android アプリ（APK）の中ではダウンロードが使えないので、いったん保存してから共有シート（Google ドライブ・ファイルなど）に渡す
  // （@capacitor/core を読み込まずに使えるよう、ネイティブ側のプラグインを直接呼ぶ）
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.() && cap.nativePromise) {
    try {
      const { uri } = await cap.nativePromise('Filesystem', 'writeFile', { path: filename, data: content, directory: 'CACHE', encoding: 'utf8', recursive: true });
      await cap.nativePromise('Share', 'share', { title: filename, files: [uri], dialogTitle: '保存先を選ぶ' });
    } catch (e) {
      if (!/cancel/i.test(String(e?.message))) toast('保存できませんでした。もう一度お試しください。', { error: true });
    }
    return;
  }
  const blob = new Blob([content], { type });
  const file = typeof File === 'function' ? new File([blob], filename, { type }) : null;
  // iPhone のホーム画面アプリではダウンロードが使えないことがあるので、共有シート（「ファイルに保存」）を使う
  if (file && /iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function importFile(file) {
  try {
    const obj = JSON.parse(await file.text());
    const n = { stores: obj?.stores?.length ?? 0, transactions: obj?.transactions?.length ?? 0 };
    if (!await ask({
      title: 'バックアップから復元しますか？',
      message: `今のデータを、バックアップの内容（店舗 ${n.stores}件・記録 ${n.transactions}件）に置き換えます。今のデータは消えます。`,
      okLabel: '置き換える', icon: '📥', danger: true,
    })) return;
    const res = await data.importJSON(obj);
    applyTheme();
    toast(`復元しました（店舗 ${res.stores}件・記録 ${res.transactions}件）`);
    render();
  } catch (e) {
    if (e instanceof SyntaxError) toast('JSON ファイルを読み込めませんでした', { error: true });
    else fail(e);
  }
}

// ---- 操作 ----

const actions = {
  'pick-store': (el) => { draft.storeId = el.dataset.id; rerenderRecord(); },
  'pick-mtype': (el) => {
    // 同じものをもう一度タップすると自動判定に戻す
    draft.machineType = draft.machineType === el.dataset.id ? '' : el.dataset.id;
    updateTypeChips();
  },
  'diag-range': (el) => { diagState.range = el.dataset.id; render(); },
  'input-mode': (el) => {
    draft.inputMode = el.dataset.mode;
    data.updateSettings({ recordInputMode: draft.inputMode }, { silent: true }).catch(fail);
    rerenderRecord();
    document.getElementById(draft.inputMode === 'balance' ? 'rec-balance' : 'rec-medals')?.focus();
  },
  'clear-high': () => { draft.high = ''; rerenderRecord(); },
  // 開始時刻・終了時刻を今の時刻にする（入力欄に入れて、時給などのプレビューも更新する）
  'time-now': (el) => {
    const input = document.getElementById(el.dataset.target);
    if (!input) return;
    input.value = timeStr(new Date());
    input.dispatchEvent(new Event('input', { bubbles: true }));
  },
  'app-reload': () => location.reload(),
  guide: (el) => openGuide(el.dataset.key || guideKeyFor(parseRoute())),
  'guide-close': () => closeGuide(),
  'history-month': (el) => {
    historyState.month = el.dataset.month;
    go('#/history');
  },
  'review-dismiss': (el) => {
    markReviewSeen(el.dataset.month);
    el.closest('[data-testid="review-card"]')?.remove();
  },
  'calc-open': (el) => {
    if (!draft) return;
    const target = el.dataset.target;
    calcState = { target, expr: calc.fromValue(draft[target]), current: ui.balanceBefore(buildVM(), draft) };
    renderCalc();
  },
  'calc-key': (el) => {
    if (!calcState) return;
    const k = el.dataset.k;
    calcState.expr = k === 'cur' ? appendNumber(calcState.expr, el.dataset.v) : calc.press(calcState.expr, k);
    navigator.vibrate?.(5);
    renderCalc();
  },
  'calc-close': () => closeCalc(),
  'calc-apply': () => {
    if (!calcState || !draft) return;
    const v = calc.evaluateMedals(calcState.expr);
    if (v === null) return;
    if (calcState.target === 'balanceAfter') {
      if (v < 0) return;
      draft.balanceAfter = String(v);
    } else {
      draft.medals = String(applySign(draft.type, v));
    }
    closeCalc();
    rerenderRecord();
  },
  'pick-type': (el) => {
    draft.type = el.dataset.id;
    if (draft.medals !== '') draft.medals = String(applySign(draft.type, draft.medals));
    rerenderRecord();
  },
  'toggle-sign': () => {
    const n = Number(draft.medals) || 0;
    if (n) draft.medals = String(-n);
    rerenderRecord();
    document.getElementById('rec-medals')?.focus();
  },
  quick: (el) => {
    const n = (Number(draft.medals) || 0) + Number(el.dataset.v);
    draft.medals = String(applySign(draft.type, n));
    rerenderRecord();
  },
  'quick-clear': () => { draft.medals = ''; rerenderRecord(); },
  'delete-tx': async () => {
    const t = data.transaction(draft.editId);
    if (!await ask({
      title: 'この記録を削除しますか？',
      message: '削除した記録は元に戻せません。貯メダルの残高も、この記録の分だけ戻ります。',
      preview: t ? ui.txDeletePreview(t, data.store(t.storeId), data.settings.roundingMethod) : '',
      okLabel: '削除する', danger: true,
    })) return;
    await data.deleteTransaction(draft.editId);
    toast('記録を削除しました');
    go('#/history');
  },
  month: (el) => {
    const next = addMonths(historyState.month, Number(el.dataset.d));
    historyState.month = next > monthOf(dateStr(new Date())) ? historyState.month : next;
    render();
  },
  'month-now': () => { historyState.month = monthOf(dateStr(new Date())); render(); },
  range: (el) => { chartState.range = el.dataset.id; chartAnimate = true; render(); },
  'exchange-preset': (el) => {
    const input = document.getElementById('st-exchange');
    input.value = el.dataset.v;
    updateStorePreview();
  },
  'delete-store': async () => {
    const { id } = parseRoute();
    const store = data.store(id);
    const count = data.transactions.filter((t) => t.storeId === id).length;
    if (!await ask({
      title: `「${store.name}」を削除しますか？`,
      message: count ? `この店舗の記録 ${count}件も削除されます。元に戻せません。` : '元に戻せません。',
      preview: `<div class="ask-stat"><span>貯メダル</span><strong>${ui.num(data.balance(id))}枚</strong></div>`,
      okLabel: '削除する', danger: true,
    })) return;
    await data.deleteStore(id);
    toast('店舗を削除しました');
    go('#/stores');
  },
  'export-json': () => download(`medal-bank-backup-${dateStr(new Date())}.json`, JSON.stringify(data.exportJSON(), null, 2), 'application/json'),
  'export-csv': () => download(`medal-bank-history-${dateStr(new Date())}.csv`, data.exportCSV(), 'text/csv'),
  'import-json': () => document.getElementById('import-file').click(),
  install: async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    render();
  },
  reset: async () => {
    if (!await ask({
      title: 'すべてのデータを削除しますか？',
      message: `店舗 ${data.stores.length}件・記録 ${data.transactions.length}件をすべて削除します。元に戻せません。`,
      okLabel: '次へ', icon: '⚠️', danger: true,
    })) return;
    if (!await ask({
      title: '本当に削除しますか？',
      message: '先に「JSON で保存」でバックアップしておくことをおすすめします。',
      okLabel: 'すべて削除する', icon: '⚠️', danger: true,
    })) return;
    await data.reset();
    applyTheme();
    toast('すべてのデータを削除しました');
    go('#/home');
  },
};

function updateStorePreview() {
  const el = document.getElementById('store-preview');
  if (!el) return;
  el.innerHTML = ui.storePreview(document.getElementById('st-medals').value, document.getElementById('st-exchange').value, data.settings.roundingMethod);
}

const DRAFT_FIELDS = new Set(['medals', 'payout', 'investment', 'date', 'time', 'startTime', 'expectedValue', 'machine', 'machineNumber', 'memo', 'games', 'balanceAfter']);

function onInput(e) {
  const t = e.target;
  if (t.form?.id === 'record-form' && draft) {
    if (!DRAFT_FIELDS.has(t.name)) return;
    draft[t.name] = t.value;
    if (t.name === 'machine') updateTypeChips();
    const vm = buildVM();
    document.getElementById('rec-preview').innerHTML = ui.recordPreview(vm, draft);
    const work = document.getElementById('rec-work');
    if (work) work.innerHTML = ui.workPreview(vm, draft);
  } else if (t.form?.id === 'store-form') {
    updateStorePreview();
  }
}

/** 機種名を打つと、機種タイプの選択を自動判定に合わせて更新する */
function updateTypeChips() {
  const sel = draft.machineType || guessMachineType(draft.machine);
  for (const b of main.querySelectorAll('#rec-types .chip')) {
    const on = b.dataset.id === sel;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
}

async function onChange(e) {
  const t = e.target;
  try {
    if (t.name === 'theme') {
      await data.updateSettings({ theme: t.value });
      applyTheme();
    } else if (t.name === 'monthlyLossLimit' || t.name === 'weeklyHoursLimit') {
      const v = t.value === '' ? 0 : Number(t.value);
      if (!(v >= 0)) throw new ValidationError('0 以上の数を入力してください');
      await data.updateSettings({ [t.name]: v }, { silent: true });
      toast(t.name === 'monthlyLossLimit'
        ? (v ? `月の負けの上限を ${ui.num(v)}円 にしました` : '月の負けの上限を解除しました')
        : (v ? `1週間の稼働時間の目安を ${v}時間 にしました` : '稼働時間の目安を解除しました'));
    } else if (t.name === 'roundingMethod') {
      await data.updateSettings({ roundingMethod: t.value });
      toast('円換算の端数処理を変更しました');
    } else if (t.name === 'historyStore') {
      historyState.store = t.value;
      render();
    } else if (t.id === 'import-file' && t.files[0]) {
      await importFile(t.files[0]);
      t.value = '';
    }
  } catch (err) {
    fail(err);
  }
}

async function saveRecord() {
  const { medals, cash } = ui.draftValues(draft, ui.balanceBefore(buildVM(), draft));
  const n = (k) => (draft[k] === '' || draft[k] == null ? null : Number(draft[k]));
  const minutes = playMinutes(draft.startTime, draft.time);
  const detail = {
    startMedals: n('startMedals'),
    endMedals: n('endMedals'),
    investment: n('investment'),
    payout: n('payout'),
    expectedValue: n('expectedValue'),
    startTime: draft.startTime || null,
    minutes,
    games: n('games'),
    high: n('high'),
  };
  const input = {
    storeId: draft.storeId, type: draft.type, medals, cash, date: draft.date, time: draft.time,
    machine: draft.machine, machineNumber: draft.machineNumber, memo: draft.memo, detail,
    machineType: draft.machineType || guessMachineType(draft.machine),
  };
  if (draft.editId) {
    await data.updateTransaction(draft.editId, input);
    toast('記録を更新しました');
    go('#/history');
    return;
  }
  const before = buildVM();
  const rec = await data.addTransaction(input);
  celebrate = { before: before.pf.totalMedals, delta: rec.medals, goalBefore: before.goal ? before.goal.achieved : null };
  const store = data.store(rec.storeId);
  const what = rec.medals ? `${ui.signed(rec.medals)}枚` : `${ui.signed(rec.cash)}円`;
  const message = !rec.medals && !rec.cash
    ? `途中まで保存しました：${store.name}。打ち終わったら履歴から開いて、枚数・残高を入れてください`
    : `保存しました：${store.name} ${what}${rec.type !== 'play' ? `（${typeLabel(rec.type)}）` : ''}`;
  toast(message, {
    actionLabel: '元に戻す',
    onAction: async () => {
      await data.deleteTransaction(rec.id);
      toast('記録を取り消しました');
      render();
    },
  });
  draft = null;
  go('#/home');
}

async function saveStore(form) {
  const f = new FormData(form);
  const { id, from } = parseRoute();
  const input = {
    name: f.get('name'), lendingRate: f.get('lendingRate'), exchangeRate: f.get('exchangeRate'),
    favorite: f.get('favorite') === 'on', memo: f.get('memo'),
    replayLimit: f.get('replayLimit') ?? 0, replayFee: f.get('replayFee') ?? 0,
  };
  const medals = f.get('medals') === '' ? 0 : Number(f.get('medals'));
  if (!Number.isInteger(medals) || medals < 0) throw new ValidationError('貯メダルは 0 以上の整数で入力してください');
  if (id === 'new') {
    if (data.stores.length >= limit('maxStores')) throw new ValidationError(`登録できる店舗は${limit('maxStores')}店舗までです`);
    const rec = await data.addStore({ ...input, initialMedals: medals });
    toast(`「${rec.name}」を登録しました`);
    if (from === 'record' || data.stores.length === 1) {
      preferStoreId = rec.id;
      go('#/record');
    } else go('#/stores');
    return;
  }
  const rec = await data.updateStore(id, input);
  const diff = medals - data.balance(id);
  if (diff) {
    const now = new Date();
    await data.addTransaction({ storeId: id, type: 'other', medals: diff, cash: 0, date: dateStr(now), time: timeStr(now), memo: '残高を修正' });
  }
  toast(`「${rec.name}」を保存しました`);
  go('#/stores');
}

async function onSubmit(e) {
  e.preventDefault();
  const form = e.target;
  try {
    if (form.id === 'record-form') await saveRecord();
    else if (form.id === 'store-form') await saveStore(form);
    else if (form.id === 'goal-form') {
      const v = form.targetMedals.value;
      const n = v === '' ? 0 : Number(v);
      if (!Number.isInteger(n) || n < 0) throw new ValidationError('目標は 0 以上の整数で入力してください');
      await data.updateSettings({ targetMedals: n });
      toast(n ? `目標を ${ui.num(n)}枚 にしました` : '目標を解除しました');
      render();
    }
  } catch (err) {
    fail(err);
  }
}

// ---- 起動 ----

async function init() {
  data = createDataService(await createDefaultStorage());
  try {
    await data.load();
  } catch (e) {
    console.error(e);
    toast('データを読み込めませんでした', { error: true });
  }
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = actions[el.dataset.action];
    if (!fn) return;
    e.preventDefault();
    Promise.resolve(fn(el)).catch(fail);
  });
  document.querySelector('.toast-action').addEventListener('click', () => {
    const fn = toastAction;
    document.getElementById('toast').className = 'toast';
    toastAction = null;
    fn?.()?.catch?.(fail);
  });
  main.addEventListener('input', onInput);
  main.addEventListener('change', onChange);
  main.addEventListener('submit', onSubmit);
  main.addEventListener('toggle', (e) => {
    if (!e.target.matches?.('details.more') || !draft) return;
    draft.detailOpen = e.target.open;
    // 次回も同じ状態で開く（時給・期待値を毎回入れる人向け）
    if (data.settings.recordDetailOpen !== draft.detailOpen) data.updateSettings({ recordDetailOpen: draft.detailOpen }, { silent: true }).catch(fail);
  }, true);
  window.addEventListener('hashchange', () => { closeGuide(); closeCalc(); render(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeGuide(); closeCalc(); return; }
    // パソコンのキーボードでも電卓を使えるように
    if (!calcState) return;
    const k = { '-': '−', '*': '×', '/': '÷', Backspace: 'back', Enter: '=', Delete: 'C' }[e.key] ?? e.key;
    if (/^[0-9]$/.test(k) || calc.OPS.includes(k) || ['back', '=', 'C'].includes(k)) {
      e.preventDefault();
      calcState.expr = calc.press(calcState.expr, k);
      renderCalc();
    }
  });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (main.querySelector('[data-chart]')) mountCharts(buildVM()); }, 150);
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    if (parseRoute().name === 'settings') render();
  });

  render();
  const splash = document.getElementById('splash');
  splash?.classList.add('hide');
  setTimeout(() => splash?.remove(), 400);

  // オフライン対応（ネイティブアプリ版では不要なので登録しない）
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.Capacitor) {
    // 新しいバージョンが入ったら（2回目以降の起動のとき）「更新」ボタンを出す
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) showUpdateBar();
      hadController = true;
    });
    navigator.serviceWorker.register('./service-worker.js').then((reg) => {
      // 店で開きっぱなしでも、アプリに戻ってきたときに新しいバージョンを確認する
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    }).catch(() => {});
  }
}

init();
