// v1.6：残高で入力・小役カウンターから記録への引き継ぎ・再プレイの上限/手数料・遊びすぎ防止
import { test, expect } from '@playwright/test';
import { nav, openApp, store, stored, totalMedals, tx } from './helpers.mjs';

const A = store('a', '店舗A', 50, 3000);

test('残高で入力：保存後の残高を入れると増減が自動で計算され、入力方法は次回も続く', async ({ page }) => {
  await openApp(page, { data: { stores: [A] }, hash: '#/record' });
  await page.getByRole('button', { name: '残高で入力' }).click();
  await page.getByLabel('保存後の貯メダル残高（レシート・台の表示）').fill('4200');
  await expect(page.getByTestId('preview-diff')).toHaveText('+1,200枚');
  await expect(page.getByTestId('preview-after')).toHaveText('4,200枚');
  await page.getByTestId('save').click();
  await expect(totalMedals(page)).toHaveText('4,200枚');
  const [t] = await stored(page, 'transactions');
  expect(t.medals).toBe(1200);

  // 次の記録も「残高で入力」で始まる。減ったときはマイナスになる
  await nav(page, '記録');
  await expect(page.getByRole('button', { name: '残高で入力' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('保存後の貯メダル残高（レシート・台の表示）').fill('3900');
  await expect(page.getByTestId('preview-diff')).toHaveText('-300枚');
  await page.getByTestId('save').click();
  await expect(totalMedals(page)).toHaveText('3,900枚');
});

test('残高が空のままでも保存できる（増減 0 枚）', async ({ page }) => {
  await openApp(page, { data: { stores: [A] }, hash: '#/record' });
  await page.getByRole('button', { name: '残高で入力' }).click();
  await page.getByTestId('save').click();
  await expect(page.locator('#toast')).toContainText('保存しました');
});

test('小役カウンター・続行ヤメ判断はホームになく、以前の推定つきの記録は成績と一緒に残る', async ({ page }) => {
  await openApp(page, { data: { stores: [A], transactions: [tx('t1', '2026-10-10', 'a', 800, { detail: { games: 3000, high: 79 } })] } });
  await expect(page.locator('#main')).not.toContainText(/小役|ヤメ/);
  // 古いショートカットから開いてもホームになる
  for (const hash of ['#/judge', '#/counter', '#/spec/im-ex']) {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await expect(page.getByTestId('record-button')).toBeVisible();
  }
  await page.evaluate(() => { location.hash = '#/history/diagnosis'; });
  await expect(page.getByTestId('diag-high')).toBeVisible();
  const m = await (await page.request.get('/manifest.json')).json();
  expect(m.shortcuts.map((x) => x.name)).toEqual(['貯メダルを記録', '履歴を見る']);
});

test('再プレイの上限・手数料：店舗に登録すると、店舗カードに出る', async ({ page }) => {
  await openApp(page, { data: { stores: [A], settings: { lastStoreId: 'a' } }, hash: '#/store/a', now: new Date('2026-10-20T15:00:00+09:00') });
  await page.getByLabel('再プレイ上限（任意）').fill('2500');
  await page.getByLabel('再プレイ手数料（任意）').fill('10');
  await page.getByTestId('save-store').click();
  await expect(page.getByTestId('store-replay')).toHaveText('再プレイ 上限 2,500枚/日・手数料 10%');
});

test('遊びすぎ防止：月の負けの上限に達するとホームでお知らせ', async ({ page }) => {
  await openApp(page, {
    data: { stores: [A], transactions: [tx('t1', '2026-10-10', 'a', -700)], settings: { lastStoreId: 'a' } },
    hash: '#/settings',
    now: new Date('2026-10-20T15:00:00+09:00'),
  });
  await page.getByLabel('月の負けの上限').fill('10000');
  await page.getByLabel('月の負けの上限').blur();
  await expect(page.locator('#toast')).toContainText('月の負けの上限を 10,000円 にしました');
  await nav(page, 'ホーム');
  await expect(page.getByTestId('notice-monthLimit')).toContainText('今月の負けが上限（10,000円）に達しました');
});

test('打つ前に開始時刻・台番号だけ保存し、打ち終わったら履歴から残高を入れる', async ({ page }) => {
  await openApp(page, { data: { stores: [A] }, hash: '#/record', now: new Date('2026-10-20T15:00:00+09:00') });
  await page.getByRole('button', { name: '残高で入力' }).click();
  await page.locator('details.more summary').click();
  // 1回目：開始時刻は今の時刻が入り、終了時刻は空
  await expect(page.getByLabel('開始時刻')).toHaveValue('15:00');
  await expect(page.getByLabel('終了時刻')).toHaveValue('');
  await page.getByLabel('台番号').fill('290');
  await page.getByTestId('save').click();
  await expect(page.locator('#toast')).toContainText('途中まで保存しました');
  let [t] = await stored(page, 'transactions');
  expect(t).toMatchObject({ medals: 0, cash: 0, machineNumber: '290', detail: { startTime: '15:00' } });

  // 打ち終わったら履歴から開く：残高で入力のまま、終了時刻は今の時刻になる
  await page.clock.setFixedTime(new Date('2026-10-20T19:30:00+09:00'));
  await page.goto('/#/history');
  await page.getByTestId('tx-card').click();
  await expect(page.getByRole('button', { name: '残高で入力' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('終了時刻')).toHaveValue('19:30');
  await expect(page.getByLabel('台番号')).toHaveValue('290');
  await page.getByLabel('保存後の貯メダル残高（レシート・台の表示）').fill('4200');
  await expect(page.getByTestId('preview-diff')).toHaveText('+1,200枚');
  await page.getByTestId('save').click();
  [t] = await stored(page, 'transactions');
  expect(t).toMatchObject({ medals: 1200, time: '19:30', machineNumber: '290', detail: { startTime: '15:00', minutes: 270 } });

  // 3回目以降：終了時刻が入っているので、開き直しても時刻は変わらない
  await page.clock.setFixedTime(new Date('2026-10-20T22:00:00+09:00'));
  await page.goto('/#/history');
  await page.getByTestId('tx-card').click();
  await expect(page.getByLabel('開始時刻')).toHaveValue('15:00');
  await expect(page.getByLabel('終了時刻')).toHaveValue('19:30');
});

test('記録の編集を残高で入力に切り替えても、残高が空なら枚数は変わらない', async ({ page }) => {
  await openApp(page, { data: { stores: [A], transactions: [tx('t1', '2026-10-20', 'a', 500)] }, hash: '#/record/t1' });
  await page.getByRole('button', { name: '残高で入力' }).click();
  await expect(page.getByLabel('保存後の貯メダル残高（レシート・台の表示）')).toHaveAttribute('placeholder', '3500');
  await page.getByTestId('save').click();
  const [t] = await stored(page, 'transactions');
  expect(t.medals).toBe(500);
});

test('「今の時刻」ボタンで開始時刻・終了時刻を今の時刻にできる', async ({ page }) => {
  await openApp(page, { data: { stores: [A] }, hash: '#/record', now: new Date('2026-10-20T15:05:00+09:00') });
  await page.locator('details.more summary').click();
  await page.getByLabel('開始時刻').fill('');
  await page.getByRole('button', { name: '今の時刻を開始に入れる' }).click();
  await expect(page.getByLabel('開始時刻')).toHaveValue('15:05');
  await page.clock.setFixedTime(new Date('2026-10-20T18:35:00+09:00'));
  await page.getByRole('button', { name: '今の時刻を終了に入れる' }).click();
  await expect(page.getByLabel('終了時刻')).toHaveValue('18:35');
  await expect(page.getByTestId('work-duration')).toHaveText('3時間30分');
  await page.getByTestId('save').click();
  const [t] = await stored(page, 'transactions');
  expect(t).toMatchObject({ time: '18:35', detail: { startTime: '15:05', minutes: 210 } });
});
