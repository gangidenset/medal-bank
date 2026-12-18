// 画面の動き：カウントアップ・カードが順に出る・グラフが伸びる・保存の演出・目標達成の紙吹雪。
// 「動きを減らす」の設定では動かさない。
import { test, expect } from '@playwright/test';
import { openApp, store, totalMedals, tx } from './helpers.mjs';

const data = {
  stores: [store('a', '店舗A', 55, 3000)],
  transactions: [tx('t1', '2026-10-01', 'a', 500), tx('t2', '2026-09-10', 'a', -300)],
  settings: { targetMedals: 4000 },
};

const saveOneThousand = async (page) => {
  await page.getByTestId('record-button').click();
  await page.getByRole('button', { name: '+1,000', exact: true }).click();
  await page.getByTestId('save').click();
  await expect(page).toHaveURL(/#\/home$/);
};

test('保存すると増えた枚数が浮かび、目標を超えたら紙吹雪。数字は最後に正しい値になる', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openApp(page, { data });
  await expect(page.locator('.content.enter')).toHaveCount(1);
  await expect(totalMedals(page)).toHaveText('3,200枚');
  await saveOneThousand(page); // 3,200 → 4,200枚（目標 4,000枚を超える）
  await expect(page.locator('.float-delta')).toHaveText('+1,000枚');
  await expect(page.locator('.confetti')).toHaveCount(1);
  await expect(totalMedals(page)).toHaveText('4,200枚');
  await expect(page.locator('.confetti')).toHaveCount(0, { timeout: 5000 }); // しばらくすると消える
});

test('グラフは開いたときに伸びる（線を描く・棒が伸びる）', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openApp(page, { data, hash: '#/history/charts' });
  await expect(page.locator('[data-chart="medals"] svg.anim .chart-line')).toHaveAttribute('pathLength', '1');
  await expect(page.locator('[data-chart="monthly"] svg.anim')).toHaveCount(1);
  await expect(page.locator('[data-chart="usage"] svg.anim')).toHaveCount(1);
});

test('「動きを減らす」の設定では動かさない', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, { data });
  await expect(totalMedals(page)).toHaveText('3,200枚');
  await expect(page.locator('.content.enter')).toHaveCount(0);
  await saveOneThousand(page);
  await expect(totalMedals(page)).toHaveText('4,200枚');
  await expect(page.locator('.float-delta')).toHaveCount(0);
  await expect(page.locator('.confetti')).toHaveCount(0);
  await page.goto('/#/history/charts');
  await expect(page.locator('[data-chart="medals"] svg')).toBeVisible();
  await expect(page.locator('.chart-svg.anim')).toHaveCount(0);
});
