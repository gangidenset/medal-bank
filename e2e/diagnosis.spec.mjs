// 立ち回り診断・実戦カウンター（小役カウンター＋設定推測）・続行/ヤメ判断
import { test, expect } from '@playwright/test';
import { nav, openApp, store, stored, tx } from './helpers.mjs';

const A = store('a', '店舗A', 50, 2800);
const sessions = [
  tx('t1', '2026-10-05', 'a', 1000, { machine: 'アイムジャグラーEX', detail: { startTime: '10:00', minutes: 300 } }),
  tx('t2', '2026-10-06', 'a', 1200, { machine: 'アイムジャグラーEX', detail: { startTime: '11:00', minutes: 300 } }),
  tx('t3', '2026-10-07', 'a', 900, { machine: 'マイジャグラーV', detail: { startTime: '13:00', minutes: 240 } }),
  tx('t4', '2026-10-03', 'a', -1500, { machine: 'スマスロ北斗の拳', detail: { startTime: '18:30', minutes: 180 } }),
  tx('t5', '2026-10-10', 'a', -1500, { machine: 'スマスロ北斗の拳', detail: { startTime: '19:00', minutes: 180 } }),
  tx('t6', '2026-10-17', 'a', -1300, { machine: 'スマスロ北斗の拳', detail: { startTime: '20:00', minutes: 120 } }),
];

test('立ち回り診断：勝率・平均収支・時給と、得意/苦手のコメント', async ({ page }) => {
  await openApp(page, { data: { stores: [A], transactions: sessions }, hash: '#/history/diagnosis' });
  await expect(page.getByTestId('diag-winrate')).toHaveText('50.0%');
  await expect(page.getByTestId('diag-avg')).toHaveText('-4,000円');
  await expect(page.getByTestId('diag-hourly')).toHaveText('-1,090円'); // -24,000円 ÷ 22時間
  const insights = page.getByTestId('diag-insights');
  await expect(insights).toContainText('あなたはスマスロよりAタイプの方が明らかに成績が良いです。');
  await expect(page.getByTestId('diag-profile')).toContainText(/あなたは『.+タイプ』です。/);
  await expect(insights).toContainText('土曜日の収支が −86,000円 です。');
  await expect(insights).toContainText('18時以降から打ち始めた場合の勝率が 0.0% です。');
  await expect(page.getByTestId('diag-type')).toContainText('Aタイプ');
  await expect(page.getByTestId('diag-type')).toContainText('+4,428'); // Aタイプの時給：62,000円 ÷ 14時間

  // 稼働時間の長さ別・大勝ち/大負け・連勝/連敗
  await expect(page.getByTestId('diag-length')).toContainText('2〜5時間');
  await expect(page.getByTestId('rec-best')).toHaveText('+24,000円');
  await expect(page.getByTestId('diag-records')).toContainText('10/6（火）・アイムジャグラーEX');
  await expect(page.getByTestId('rec-worst')).toHaveText('-30,000円');
  await expect(page.getByTestId('rec-win')).toHaveText('3連勝');
  await expect(page.getByTestId('rec-lose')).toHaveText('2連敗');
  await expect(page.getByTestId('diag-records')).toContainText('今 2連敗中');
  await expect(page.getByTestId('rec-drawdown')).toContainText('-56,000円');
});

test('機種タイプ・ゲーム数を記録でき、ジャグラーは機種名から自動でAタイプになる', async ({ page }) => {
  await openApp(page, { data: { stores: [A] }, hash: '#/record' });
  await page.getByText('詳しく入力').click();
  await page.locator('#rec-medals').fill('500');
  await page.getByLabel('機種名').fill('マイジャグラーV');
  await expect(page.locator('#rec-types').getByRole('button', { name: 'Aタイプ' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('ゲーム数').fill('3200');
  await page.getByTestId('save').click();
  const [t] = await stored(page, 'transactions');
  expect(t.machineType).toBe('a');
  expect(t.detail.games).toBe(3200);
});
