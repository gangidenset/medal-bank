// 立ち回り診断（純粋関数）：勝率・平均収支・時給を、機種タイプ・機種・曜日・打ち始めの時間帯・店舗ごとに集計し、
// 「どこで勝って、どこで負けているか」を文章にする。

import { medalsToYen, perHour } from './calculation.js';

export const MACHINE_TYPES = [
  { id: 'a', label: 'Aタイプ（ジャグラー等）', short: 'Aタイプ' },
  { id: 'smart', label: 'スマスロ', short: 'スマスロ' },
  { id: 'at', label: 'AT・ART機', short: 'AT・ART機' },
  { id: 'other', label: 'その他', short: 'その他' },
];
export const machineTypeLabel = (id) => MACHINE_TYPES.find((m) => m.id === id)?.short ?? '';

const A_TYPE = /ジャグラー|ハナハナ|ハナビ|花火|バーサス|ディスクアップ|アクロス|パルサー|クランキー|ネオプラネット|サンダーV/;

/** 機種名から機種タイプを推測する（分からなければ ''） */
export function guessMachineType(name) {
  const s = String(name ?? '').trim();
  if (!s) return '';
  if (/スマスロ/.test(s) || /^[LＬ]\s?[^a-zA-Zａ-ｚＡ-Ｚ]/.test(s)) return 'smart';
  if (A_TYPE.test(s)) return 'a';
  return '';
}
export const machineTypeOf = (t) => t.machineType || guessMachineType(t.machine) || 'other';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

export const BANDS = [
  { id: 'morning', label: '〜12時', phrase: '12時より前' },
  { id: 'day', label: '12〜18時', phrase: '12〜18時' },
  { id: 'night', label: '18時〜', phrase: '18時以降' },
];
const bandOf = (startTime) => {
  const h = Number(startTime.slice(0, 2));
  return h >= 18 ? 'night' : h >= 12 ? 'day' : 'morning';
};

/** 実戦カウンターで推定した「設定4以上の可能性」で分ける */
export const HIGH_BANDS = [
  { id: 'high', label: '設定4以上 60%以上' },
  { id: 'mid', label: '30〜60%' },
  { id: 'low', label: '30%未満' },
];
const highBandOf = (h) => (h == null ? null : h >= 60 ? 'high' : h >= 30 ? 'mid' : 'low');

/** 稼働時間の長さ（分）で分ける */
export const LENGTH_BANDS = [
  { id: 'short', label: '2時間未満', phrase: '2時間未満' },
  { id: 'mid', label: '2〜5時間', phrase: '2〜5時間' },
  { id: 'long', label: '5時間以上', phrase: '5時間以上' },
];
const lengthBandOf = (m) => (!(m > 0) ? null : m < 120 ? 'short' : m < 300 ? 'mid' : 'long');

/** 回したゲーム数で分ける */
export const GAME_BANDS = [
  { id: 'few', label: '1,000G未満', phrase: '1,000G未満' },
  { id: 'mid', label: '1,000〜3,000G', phrase: '1,000〜3,000G' },
  { id: 'many', label: '3,000G以上', phrase: '3,000G以上' },
];
const gameBandOf = (g) => (!(g > 0) ? null : g < 1000 ? 'few' : g < 3000 ? 'mid' : 'many');

/** やめた時刻（記録の時刻）で分ける */
export const END_BANDS = [
  { id: 'early', label: '20時まで', limit: '20時まで' },
  { id: 'late', label: '20〜22時', limit: '22時まで' },
  { id: 'close', label: '22時以降', limit: null },
];
const endBandOf = (time) => {
  if (!/^\d{2}:\d{2}$/.test(time ?? '')) return null;
  const h = Number(time.slice(0, 2));
  if (h < 6) return 'close'; // 日付をまたいだ
  return h < 20 ? 'early' : h < 22 ? 'late' : 'close';
};

/** 台番の末尾（数字で終わらない台番は null） */
const numberDigit = (n) => {
  const m = String(n ?? '').trim().match(/(\d)$/);
  return m ? Number(m[1]) : null;
};

/** 勝った日・負けた日の平均 */
function winLossBalance(items) {
  const wins = items.filter((i) => i.profit > 0.5);
  const losses = items.filter((i) => i.profit < -0.5);
  const avg = (l) => (l.length ? l.reduce((a, i) => a + i.profit, 0) / l.length : 0);
  return { wins: wins.length, losses: losses.length, avgWin: avg(wins), avgLoss: avg(losses) };
}

const orderBy = (bands) => (a, b) => bands.findIndex((x) => x.id === a.key) - bands.findIndex((x) => x.id === b.key);

/**
 * 大勝ち・大負け・連勝・連敗・一番の落ち込み（古い順に並べた稼働から）。
 * ±0 の稼働は連勝・連敗のどちらも止める。
 * drawdown：それまでの収支の累計の一番高いところから、その後どこまで下がったか。
 */
export function records(items) {
  const list = [...items].sort((a, b) => (a.t.date + (a.t.time || '')).localeCompare(b.t.date + (b.t.time || '')));
  if (!list.length) return null;
  let best = null;
  let worst = null;
  const streak = { win: 0, lose: 0, maxWin: 0, maxLose: 0, maxWinEnd: null, maxLoseEnd: null };
  let cum = 0;
  let peak = 0;
  let peakDate = null;
  const dd = { amount: 0, from: null, to: null };
  for (const i of list) {
    if (i.profit > 0.5 && (!best || i.profit > best.profit)) best = i;
    if (i.profit < -0.5 && (!worst || i.profit < worst.profit)) worst = i;
    if (i.profit > 0.5) { streak.win++; streak.lose = 0; } else if (i.profit < -0.5) { streak.lose++; streak.win = 0; } else { streak.win = 0; streak.lose = 0; }
    if (streak.win > streak.maxWin) { streak.maxWin = streak.win; streak.maxWinEnd = i.t.date; }
    if (streak.lose > streak.maxLose) { streak.maxLose = streak.lose; streak.maxLoseEnd = i.t.date; }
    cum += i.profit;
    if (cum > peak) { peak = cum; peakDate = i.t.date; }
    if (peak - cum > dd.amount) { dd.amount = peak - cum; dd.from = peakDate; dd.to = i.t.date; }
  }
  const pick = (i) => (i ? { date: i.t.date, machine: i.t.machine || '', profit: i.profit } : null);
  const now = streak.win ? { kind: 'win', count: streak.win } : streak.lose ? { kind: 'lose', count: streak.lose } : null;
  return {
    best: pick(best),
    worst: pick(worst),
    maxWin: streak.maxWin, maxWinEnd: streak.maxWinEnd,
    maxLose: streak.maxLose, maxLoseEnd: streak.maxLoseEnd,
    current: now,
    drawdown: dd,
  };
}

/** 遊技の記録（＝1回の稼働）だけを対象にする */
export const isSession = (t) => t.type === 'play';

function aggregate(items) {
  const a = { count: 0, wins: 0, losses: 0, profit: 0, minutes: 0, timedProfit: 0, games: 0, gamesCount: 0 };
  for (const i of items) {
    a.count++;
    if (i.profit > 0.5) a.wins++;
    else if (i.profit < -0.5) a.losses++;
    a.profit += i.profit;
    if (i.minutes > 0) {
      a.minutes += i.minutes;
      a.timedProfit += i.profit;
    }
    if (i.games > 0) {
      a.games += i.games;
      a.gamesCount++;
    }
  }
  a.winRate = a.count ? (a.wins / a.count) * 100 : 0;
  a.avgProfit = a.count ? a.profit / a.count : 0;
  a.hourly = perHour(a.timedProfit, a.minutes);
  return a;
}

function groupBy(items, keyFn, labelFn) {
  const map = new Map();
  for (const i of items) {
    const k = keyFn(i);
    if (k == null) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(i);
  }
  return [...map].map(([key, list]) => ({ key, label: labelFn(key), ...aggregate(list) }));
}

export const MIN_SAMPLES = 3;

/**
 * @param {{ from?: string, to?: string }} range 期間（'YYYY-MM-DD'、どちらも含む）
 */
export function diagnose(stores, transactions, { from = '0000-00-00', to = '9999-99-99' } = {}) {
  const storeMap = new Map(stores.map((s) => [s.id, s]));
  const items = transactions
    .filter((t) => isSession(t) && storeMap.has(t.storeId) && t.date >= from && t.date <= to)
    .map((t) => ({
      t,
      profit: medalsToYen(t.medals, storeMap.get(t.storeId).exchangeRate) + (t.cash || 0),
      minutes: t.detail?.minutes ?? 0,
      games: t.detail?.games ?? 0,
    }));
  const byProfit = (a, b) => b.profit - a.profit;
  const overall = aggregate(items);
  const byType = groupBy(items, (i) => machineTypeOf(i.t), machineTypeLabel).sort(byProfit);
  const byMachine = groupBy(items, (i) => i.t.machine || null, (k) => k).sort((a, b) => b.count - a.count || b.profit - a.profit);
  const byWeekday = groupBy(items, (i) => weekdayOf(i.t.date), (k) => `${WEEK[k]}曜`).sort((a, b) => ((a.key + 6) % 7) - ((b.key + 6) % 7));
  const byBand = groupBy(items, (i) => (i.t.detail?.startTime ? bandOf(i.t.detail.startTime) : null), (k) => BANDS.find((b) => b.id === k).label)
    .sort((a, b) => BANDS.findIndex((x) => x.id === a.key) - BANDS.findIndex((x) => x.id === b.key));
  const byStore = groupBy(items, (i) => i.t.storeId, (k) => storeMap.get(k).name).sort(byProfit);
  const byHigh = groupBy(items, (i) => highBandOf(i.t.detail?.high), (k) => HIGH_BANDS.find((b) => b.id === k).label)
    .sort((a, b) => HIGH_BANDS.findIndex((x) => x.id === a.key) - HIGH_BANDS.findIndex((x) => x.id === b.key));
  const byLength = groupBy(items, (i) => lengthBandOf(i.minutes), (k) => LENGTH_BANDS.find((b) => b.id === k).label).sort(orderBy(LENGTH_BANDS));
  const byGames = groupBy(items, (i) => gameBandOf(i.games), (k) => GAME_BANDS.find((b) => b.id === k).label).sort(orderBy(GAME_BANDS));
  const ev = items.filter((i) => i.t.detail?.expectedValue != null);
  const evSum = ev.reduce((a, i) => a + i.t.detail.expectedValue, 0);
  const evActual = ev.reduce((a, i) => a + i.profit, 0);
  // タイプ診断・次回のおすすめで使う（表には出さない）
  const byDigit = groupBy(items, (i) => numberDigit(i.t.machineNumber), (k) => `末尾${k}`);
  const byDayDigit = groupBy(items, (i) => Number(i.t.date.slice(8, 10)) % 10, (k) => `${k}のつく日`);
  const byEnd = groupBy(items, (i) => endBandOf(i.t.time), (k) => END_BANDS.find((b) => b.id === k).label).sort(orderBy(END_BANDS));
  const result = {
    overall, byType, byMachine, byWeekday, byBand, byStore, byHigh, byLength, byGames, byDigit, byDayDigit, byEnd,
    balance: winLossBalance(items),
    records: records(items), sessions: items.map((i) => i.t), ev: { count: ev.length, sum: evSum, actual: evActual },
  };
  result.insights = buildInsights(result);
  result.profile = buildProfile(result);
  result.advice = buildAdvice(result);
  return result;
}

// ---- タイプ診断・次回のおすすめ ----

export const PROFILE_MIN = 5; // タイプ診断に必要な稼働の回数
const BAND_SHORT = { morning: '午前', day: '昼', night: '夜' };

/**
 * 「得意な条件」の候補。全体の平均より 1回あたり 3,000円以上よく、プラスで、3回以上あるもの。
 * kind: どの切り口か（おすすめの言い回しに使う）
 */
function strengths(r) {
  const base = r.overall.avgProfit;
  const cands = [
    ...r.byDayDigit.map((g) => ({ ...g, kind: 'day', name: `${g.key}のつく日に強い`, todo: `${g.key}のつく日に打つ` })),
    ...r.byDigit.map((g) => ({ ...g, kind: 'digit', name: `末尾${g.key}に強い`, todo: `末尾${g.key}の台を狙う` })),
    ...r.byWeekday.map((g) => ({ ...g, kind: 'weekday', name: `${g.label}日に強い`, todo: `${g.label}日に打つ` })),
    ...r.byBand.map((g) => ({ ...g, kind: 'band', name: `${BAND_SHORT[g.key]}スタートに強い`, todo: `${BANDS.find((b) => b.id === g.key).phrase}から打ち始める` })),
    ...(r.byStore.length > 1 ? r.byStore.map((g) => ({ ...g, kind: 'store', name: `「${g.label}」に強い`, todo: `「${g.label}」で打つ` })) : []),
  ];
  return cands
    .filter((g) => g.count >= MIN_SAMPLES && g.profit > 0 && g.avgProfit - base >= 3000)
    .sort((a, b) => b.avgProfit - a.avgProfit);
}

/** 苦手な条件（1回平均がマイナスで、全体より 3,000円以上悪い） */
function weaknesses(r) {
  const base = r.overall.avgProfit;
  const cands = [
    ...r.byDayDigit.map((g) => ({ ...g, todo: `${g.key}のつく日は休む` })),
    ...r.byDigit.map((g) => ({ ...g, todo: `末尾${g.key}の台は避ける` })),
    ...r.byWeekday.map((g) => ({ ...g, todo: `${g.label}日は休む` })),
    ...r.byBand.map((g) => ({ ...g, todo: `${BANDS.find((b) => b.id === g.key).phrase}からは打ち始めない` })),
    ...(r.byStore.length > 1 ? r.byStore.map((g) => ({ ...g, todo: `「${g.label}」は控える` })) : []),
  ];
  return cands
    .filter((g) => g.count >= MIN_SAMPLES && g.avgProfit < 0 && base - g.avgProfit >= 3000)
    .sort((a, b) => a.avgProfit - b.avgProfit);
}

/** 打ち方（稼働時間・勝ち負けのバランス）から決まる「〇〇タイプ」 */
function style(r) {
  const { overall: o, balance: b } = r;
  const timed = r.byLength.reduce((a, g) => a + g.count, 0);
  const avgMin = timed >= MIN_SAMPLES ? o.minutes / timed : null;
  const out = [];
  if (b.wins >= 2 && b.losses >= 2) {
    const lossSize = -b.avgLoss;
    if (b.avgWin * 1.5 <= lossSize) {
      out.push({ name: 'コツコツ勝ってドカンと負ける', why: `勝った日の平均 ${yenText(b.avgWin)}／負けた日の平均 ${yenText(b.avgLoss)}` });
    } else if (lossSize * 1.5 <= b.avgWin && o.winRate < 50) {
      out.push({ name: '一撃で取り返す', why: `勝率 ${rateText(o.winRate)}・勝った日の平均 ${yenText(b.avgWin)}／負けた日の平均 ${yenText(b.avgLoss)}` });
    } else if (o.winRate >= 60) {
      out.push({ name: '安定して勝てる', why: `勝率 ${rateText(o.winRate)}（${o.wins}勝${o.losses}敗）` });
    }
  }
  if (avgMin != null) {
    const h = `1回平均 ${Math.floor(avgMin / 60)}時間${String(Math.round(avgMin % 60)).padStart(2, '0')}分`;
    if (avgMin < 150) out.push({ name: '短期決戦', why: h });
    else if (avgMin >= 300) out.push({ name: '長時間粘り', why: h });
  }
  return out;
}

/**
 * タイプ診断：「あなたは『7のつく日に強い短期決戦タイプ』です。」
 * 稼働が PROFILE_MIN 回未満なら null。
 */
export function buildProfile(r) {
  if (r.overall.count < PROFILE_MIN) return null;
  const s = strengths(r)[0];
  const st = style(r);
  // 長さのタイプ（短期決戦・長時間粘り）は「〇〇に強い」とつなげやすいので優先する
  const main = st.find((x) => x.name === '短期決戦' || x.name === '長時間粘り') ?? st[0];
  let type;
  if (s && main) type = `${s.name}${main.name}`;
  else if (s) type = s.name;
  else if (main) type = main.name;
  else type = r.overall.profit >= 0 ? 'バランス型' : '模索中';
  const reasons = [];
  if (s) reasons.push(`${s.label}：${s.count}回・勝率 ${rateText(s.winRate)}・1回平均 ${yenText(s.avgProfit)}（全体は ${yenText(r.overall.avgProfit)}）`);
  for (const x of st) reasons.push(`${x.name}：${x.why}`);
  if (!reasons.length) reasons.push(`${r.overall.count}回・勝率 ${rateText(r.overall.winRate)}・収支 ${yenText(r.overall.profit)}。はっきりした得意・苦手はまだ見えていません。`);
  return { type: `${type}タイプ`, text: `あなたは『${type}タイプ』です。`, reasons };
}

/** 次に打つときのおすすめ（最大 4つ）。{ text, why } */
export function buildAdvice(r) {
  if (r.overall.count < PROFILE_MIN) return [];
  const out = [];
  const seen = new Set();
  const add = (text, why) => {
    if (out.length < 4 && !seen.has(text)) {
      seen.add(text);
      out.push({ text, why });
    }
  };
  for (const g of strengths(r).slice(0, 2)) add(g.todo, `${g.label}：${g.count}回・1回平均 ${yenText(g.avgProfit)}`);
  // やめる時間：遅くまで打った日が負けていて、早くやめた日のほうが良い
  const ends = r.byEnd.filter((g) => g.count >= MIN_SAMPLES);
  if (ends.length >= 2) {
    const last = ends[ends.length - 1];
    const better = ends.slice(0, -1).sort((a, b) => b.avgProfit - a.avgProfit)[0];
    if (last.avgProfit < 0 && better.avgProfit > last.avgProfit) {
      add(`${END_BANDS.find((x) => x.id === better.key).limit}にやめる`, `${last.label}にやめた日：1回平均 ${yenText(last.avgProfit)}`);
    }
  }
  // 稼働時間：長く打った日が負けている
  const lens = r.byLength.filter((g) => g.count >= MIN_SAMPLES);
  if (lens.length >= 2 && lens[lens.length - 1].key === 'long' && lens[lens.length - 1].avgProfit < 0 && lens[0].avgProfit > lens[lens.length - 1].avgProfit) {
    add('5時間以内で切り上げる', `5時間以上打った日：1回平均 ${yenText(lens[lens.length - 1].avgProfit)}`);
  }
  // 負けが大きい：勝った日の平均くらいの負けで切り上げる
  const b = r.balance;
  if (b.wins >= 2 && b.losses >= 2 && b.avgWin * 1.5 <= -b.avgLoss) {
    const stop = Math.max(1000, Math.round(b.avgWin / 1000) * 1000);
    add(`負けが ${stop.toLocaleString('ja-JP')}円を超えたらやめる`, `負けた日の平均が ${yenText(b.avgLoss)} と、勝った日の平均（${yenText(b.avgWin)}）より大きいため`);
  }
  for (const g of weaknesses(r).slice(0, 2)) add(g.todo, `${g.label}：${g.count}回・1回平均 ${yenText(g.avgProfit)}`);
  return out;
}

const yenText = (v) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(Math.round(v)).toLocaleString('ja-JP')}円`;
const hourText = (g) => (g.hourly == null ? '' : `・時給 ${yenText(g.hourly)}`);
const rateText = (r) => `${(Math.round(r * 10) / 10).toFixed(1)}%`;

/** 診断のコメント。tone: good（得意）/ bad（苦手・注意）/ info */
export function buildInsights({ overall, byType, byMachine, byWeekday, byBand, byHigh = [], byLength = [], byGames = [], ev }) {
  const out = [];
  if (overall.count < MIN_SAMPLES) return out;
  const enough = (list) => list.filter((g) => g.count >= MIN_SAMPLES);

  const types = enough(byType);
  if (types.length >= 2) {
    const best = types[0];
    const worst = types[types.length - 1];
    if (best.profit > 0 && worst.profit < 0) {
      out.push({
        tone: 'info',
        text: `あなたは${worst.label}より${best.label}の方が明らかに成績が良いです。`,
        detail: `◎ ${best.label}：${yenText(best.profit)}（${best.count}回${hourText(best)}）／❌ ${worst.label}：${yenText(worst.profit)}（${worst.count}回${hourText(worst)}）`,
      });
    }
  }

  const machines = enough(byMachine).sort((a, b) => b.profit - a.profit);
  if (machines.length) {
    const best = machines[0];
    const worst = machines[machines.length - 1];
    if (best.profit > 0) out.push({ tone: 'good', text: `◎ 一番相性がいい機種は「${best.label}」です。`, detail: `${best.count}回・勝率 ${rateText(best.winRate)}・${yenText(best.profit)}${hourText(best)}` });
    if (worst.profit < 0) out.push({ tone: 'bad', text: `❌ 「${worst.label}」で ${yenText(worst.profit)} 負けています。`, detail: `${worst.count}回・勝率 ${rateText(worst.winRate)}${hourText(worst)}` });
  }

  const days = byWeekday.filter((g) => g.count >= 2).sort((a, b) => a.profit - b.profit);
  if (days.length && days[0].profit < 0) {
    out.push({ tone: 'bad', text: `${days[0].label}日の収支が ${yenText(days[0].profit)} です。`, detail: `${days[0].count}回・勝率 ${rateText(days[0].winRate)}` });
  }

  for (const b of enough(byBand)) {
    if (b.winRate <= overall.winRate - 15) {
      const phrase = BANDS.find((x) => x.id === b.key).phrase;
      out.push({ tone: 'bad', text: `${phrase}から打ち始めた場合の勝率が ${rateText(b.winRate)} です。`, detail: `全体の勝率は ${rateText(overall.winRate)}（${phrase}：${b.count}回・${yenText(b.profit)}）` });
    }
  }

  if (ev.count >= MIN_SAMPLES) {
    const avg = ev.sum / ev.count;
    if (avg < 0) {
      out.push({ tone: 'bad', text: '期待値がマイナスの台を打つことが多いです。', detail: `期待値の平均 ${yenText(avg)}/回（${ev.count}回）。打つ台選びを見直すと成績が上がります。` });
    } else {
      const diff = ev.actual - ev.sum;
      out.push({
        tone: diff >= 0 ? 'good' : 'info',
        text: diff >= 0 ? `期待値より ${yenText(diff)} 上振れています。` : `期待値より ${yenText(diff)} 下振れていますが、台選びはできています。`,
        detail: `期待値の合計 ${yenText(ev.sum)} → 実際 ${yenText(ev.actual)}（${ev.count}回）${diff < 0 ? '。期待値プラスの台を打ち続ければ収束していきます。' : ''}`,
      });
    }
  }

  // 実戦カウンターの推定（設定4以上の可能性）別
  const hi = byHigh.find((g) => g.key === 'high');
  const lo = byHigh.find((g) => g.key === 'low');
  if (hi && lo && hi.count >= 2 && lo.count >= 2 && lo.profit < 0 && hi.profit > lo.profit) {
    out.push({
      tone: 'info',
      text: `設定4以上の可能性が低い台で ${yenText(lo.profit)} 負けています。`,
      detail: `可能性が高い台：${yenText(hi.profit)}（${hi.count}回）／低い台：${yenText(lo.profit)}（${lo.count}回）。低い台は早めに見切ると成績が上がります。`,
    });
  }

  // 稼働時間・G数の長さ：長いほうで負け、短いほうで勝っているとき
  const lengthNote = (list, bands, unit) => {
    const ok = enough(list);
    if (ok.length < 2) return;
    const shortest = ok[0];
    const longest = ok[ok.length - 1];
    const phrase = (g) => bands.find((b) => b.id === g.key).phrase;
    if (longest.avgProfit < 0 && shortest.avgProfit > longest.avgProfit) {
      out.push({
        tone: 'bad',
        text: `${phrase(longest)}${unit}日は 1回平均 ${yenText(longest.avgProfit)} です。長く打つほど成績が下がっています。`,
        detail: `${phrase(shortest)}：平均 ${yenText(shortest.avgProfit)}（${shortest.count}回）／${phrase(longest)}：平均 ${yenText(longest.avgProfit)}（${longest.count}回）`,
      });
    } else if (longest.avgProfit > 0 && longest.avgProfit > shortest.avgProfit && shortest.avgProfit < 0) {
      out.push({
        tone: 'good',
        text: `${phrase(longest)}${unit}日のほうが成績が良いです。短く切り上げた日は 1回平均 ${yenText(shortest.avgProfit)} です。`,
        detail: `${phrase(shortest)}：${shortest.count}回／${phrase(longest)}：平均 ${yenText(longest.avgProfit)}（${longest.count}回）`,
      });
    }
  };
  lengthNote(byLength, LENGTH_BANDS, '打った');
  lengthNote(byGames, GAME_BANDS, '回した');

  if (overall.hourly != null && overall.minutes >= 600 && overall.hourly < 0) {
    out.push({ tone: 'bad', text: `時給換算が ${yenText(overall.hourly)} です。打つほど負けている状態です。`, detail: '打つ時間を減らすか、時給がプラスの機種・時間帯に絞ると負けが減ります。' });
  }
  return out;
}
