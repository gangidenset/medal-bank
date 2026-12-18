// 確認ダイアログ（ブラウザ標準の confirm の代わり）。アプリのデザインに合わせた、画面中央のカード。
// const ok = await ask({ title, message, preview, okLabel, danger }) → はい = true、キャンセル・背景タップ・Esc = false

let open = null;

/**
 * @param {object} o
 * @param {string} o.title 見出し
 * @param {string} [o.message] 説明（文字のみ。改行は \n）
 * @param {string} [o.preview] 消える内容などを見せる HTML（呼び出し側でエスケープ済みのもの）
 * @param {string} [o.okLabel] はいのボタン
 * @param {string} [o.cancelLabel] キャンセルのボタン
 * @param {boolean} [o.danger] 削除など元に戻せない操作（赤いボタン・ゴミ箱のアイコン）
 * @param {string} [o.icon] 見出しの上のアイコン（絵文字）
 */
export function ask({ title, message = '', preview = '', okLabel = 'OK', cancelLabel = 'キャンセル', danger = false, icon = '' }) {
  open?.(false);
  return new Promise((resolve) => {
    const layer = document.createElement('div');
    layer.className = 'ask-layer';
    layer.dataset.testid = 'ask';
    layer.innerHTML = `
      <div class="ask-backdrop"></div>
      <section class="ask${danger ? ' danger' : ''}" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-msg">
        <div class="ask-icon" aria-hidden="true">${icon || (danger ? '🗑️' : '❓')}</div>
        <h2 id="ask-title"></h2>
        <p id="ask-msg" class="ask-msg"></p>
        ${preview ? `<div class="ask-preview">${preview}</div>` : ''}
        <div class="ask-actions">
          <button type="button" class="ask-cancel" data-testid="ask-cancel"></button>
          <button type="button" class="ask-ok" data-testid="ask-ok"></button>
        </div>
      </section>`;
    layer.querySelector('#ask-title').textContent = title;
    const msg = layer.querySelector('#ask-msg');
    if (message) msg.textContent = message;
    else msg.remove();
    layer.querySelector('.ask-cancel').textContent = cancelLabel;
    layer.querySelector('.ask-ok').textContent = okLabel;

    const before = document.activeElement;
    const done = (ok) => {
      if (open !== done) return;
      open = null;
      document.removeEventListener('keydown', onKey, true);
      document.documentElement.classList.remove('ask-open');
      // 消えていく間は、画面の読み上げや操作の対象から外す（続けて次のダイアログを出せるように）
      layer.classList.add('closing');
      layer.inert = true;
      layer.setAttribute('aria-hidden', 'true');
      for (const n of layer.querySelectorAll('[role], [data-testid]')) {
        n.removeAttribute('role');
        n.removeAttribute('data-testid');
      }
      delete layer.dataset.testid;
      const remove = () => layer.remove();
      layer.addEventListener('animationend', remove, { once: true });
      setTimeout(remove, 250); // 動きを減らす設定などで animationend が来ないとき
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
      resolve(ok);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        done(false);
      } else if (e.key === 'Tab') {
        // フォーカスをダイアログの中だけで回す
        const btns = [...layer.querySelectorAll('button')];
        const i = btns.indexOf(document.activeElement);
        e.preventDefault();
        btns[(i + (e.shiftKey ? btns.length - 1 : 1)) % btns.length].focus();
      }
    };
    layer.querySelector('.ask-backdrop').addEventListener('click', () => done(false));
    layer.querySelector('.ask-cancel').addEventListener('click', () => done(false));
    layer.querySelector('.ask-ok').addEventListener('click', () => done(true));
    document.addEventListener('keydown', onKey, true);
    open = done;
    document.body.append(layer);
    document.documentElement.classList.add('ask-open');
    // 削除のときは誤って消さないよう、キャンセルにフォーカスを置く
    layer.querySelector(danger ? '.ask-cancel' : '.ask-ok').focus({ preventScroll: true });
  });
}
