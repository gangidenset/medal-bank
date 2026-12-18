// 画面の動き（外部ライブラリなし）：数字のカウントアップ・カードが順に出る・保存したときの演出・紙吹雪。
// 端末の設定で「動きを減らす」がオンのときは、どれも動かさずにそのまま表示する。

export const motionOK = () => typeof matchMedia === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;

const easeOut = (x) => 1 - (1 - x) ** 3;
const NUM_RE = /(\d[\d,]*)/;

/** 要素の中で最初に数字を含む文字（テキストノード） */
function numberNode(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (NUM_RE.test(n.nodeValue)) return n;
  return null;
}

/**
 * 数字を from から今の値まで数え上げる。表示の形（+・−・約・カンマ・単位）はそのまま。
 * from を省くと 0 から。
 */
export function countUp(el, { from = 0, duration = 700 } = {}) {
  if (!el || !motionOK()) return;
  const node = numberNode(el);
  if (!node) return;
  const text = node.nodeValue;
  const m = text.match(NUM_RE);
  const to = Number(m[1].replace(/,/g, ''));
  const start = Math.abs(from);
  if (!Number.isFinite(to) || start === to) return;
  const head = text.slice(0, m.index);
  const tail = text.slice(m.index + m[1].length);
  const t0 = performance.now();
  const step = (now) => {
    if (!node.isConnected) return;
    const p = Math.min(1, (now - t0) / duration);
    const v = Math.round(start + (to - start) * easeOut(p));
    node.nodeValue = `${head}${v.toLocaleString('ja-JP')}${tail}`;
    if (p < 1) requestAnimationFrame(step);
    else node.nodeValue = text;
  };
  node.nodeValue = `${head}${start.toLocaleString('ja-JP')}${tail}`;
  requestAnimationFrame(step);
}

/** 画面を開いたとき、カードを上から順にふわっと出す */
export function enter(root) {
  if (!motionOK()) return;
  const content = root.querySelector('.content');
  if (!content) return;
  content.classList.remove('enter');
  void content.offsetWidth; // 同じ画面でもアニメーションをやり直す
  content.classList.add('enter');
}

/** 増えた（減った）枚数を、数字の上にポンと出して消す */
export function floatDelta(host, text, positive) {
  if (!host || !motionOK()) return;
  const badge = document.createElement('span');
  badge.className = `float-delta ${positive ? 'pos' : 'neg'}`;
  badge.textContent = text;
  badge.setAttribute('aria-hidden', 'true');
  host.append(badge);
  badge.addEventListener('animationend', () => badge.remove());
}

/** 小さく弾ませる */
export function pop(el) {
  if (!el || !motionOK()) return;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}

const CONFETTI_COLORS = ['#4338ca', '#b7860b', '#0f7a3d', '#e24d8b', '#257de0', '#f47230'];

/** 目標達成の紙吹雪 */
export function confetti() {
  if (!motionOK()) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 36; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    p.style.animationDelay = `${Math.random() * 0.4}s`;
    p.style.animationDuration = `${1.4 + Math.random() * 0.9}s`;
    p.style.setProperty('--drift', `${(Math.random() - 0.5) * 120}px`);
    p.style.setProperty('--spin', `${(Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540)}deg`);
    box.append(p);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 2600);
}
