import { test, expect } from '@playwright/test';

function luminance(rgb) {
  const [r, g, b] = rgb.match(/[\d.]+/g).map(value => Number(value) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

for (const width of [390, 1280]) {
  test('notification bell, badge and dialog at width ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route(/supabase\.co|\/auth\/v1\/|\/rest\/v1\//i, route => route.abort());
    await page.goto('index.html');
    await page.getByRole('button', { name: 'ログインせずに使う' }).click();
    await expect(page).toHaveURL(/home\.html$/);
    await page.goto('profile.html');
    const trigger = page.getByRole('button', { name: /^通知/ });
    const icon = trigger.locator('svg');
    for (const theme of ['light', 'dark']) {
      await page.locator('#profileThemeLight').setChecked(theme === 'light');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(trigger).toHaveAccessibleName('通知');
      await expect(icon).toBeVisible();
      await expect(trigger.locator('.tcNoticeCount')).toBeHidden();
      const [stroke, background] = await icon.evaluate(svg => [
        getComputedStyle(svg).stroke, getComputedStyle(svg.parentElement).backgroundColor,
      ]);
      const [dark, light] = [luminance(stroke), luminance(background)].sort((a, b) => a - b);
      expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(3);
    }
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'お知らせ一覧' });
    await expect(dialog.getByText('現在、お知らせはありません。')).toBeVisible();
    await dialog.getByRole('button', { name: '閉じる' }).click();
    await page.evaluate(() => window.TestCodeNotices.report('fixture', 'テスト通知', '', 'profile.html'));
    await expect(trigger).toHaveAccessibleName('通知 1件');
    await expect(trigger.locator('.tcNoticeCount')).toHaveText('1');
    await trigger.click();
    await expect(dialog.getByRole('link', { name: '確認する' })).toHaveAttribute('href', 'profile.html');
  });
}
