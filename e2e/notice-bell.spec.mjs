import { test, expect } from '@playwright/test';

function luminance(rgb) {
  const [r, g, b] = rgb.match(/[\d.]+/g).map(value => Number(value) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

async function expectReadable(dialog, selectors) {
  const colors = await dialog.evaluate((panel, selectorsToCheck) => {
    const background = getComputedStyle(panel).backgroundColor;
    return selectorsToCheck.flatMap(selector => [...panel.querySelectorAll(selector)].map(element => ({
      selector,
      text: element.textContent.trim(),
      foreground: getComputedStyle(element).color,
      background,
    })));
  }, selectors);
  for (const { selector, text, foreground, background } of colors) {
    const [dark, light] = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
    expect((light + 0.05) / (dark + 0.05), selector + ' contrast for "' + text + '"')
      .toBeGreaterThanOrEqual(4.5);
  }
}

for (const width of [390, 1280]) {
  test('notification panel contrast and behavior at width ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route(/supabase\.co|\/auth\/v1\/|\/rest\/v1\//i, route => route.abort());
    await page.goto('index.html');
    await page.getByRole('button', { name: 'ログインせずに使う' }).click();
    await expect(page).toHaveURL(/home\.html$/);
    await page.goto('profile.html');
    const trigger = page.getByRole('button', { name: /^通知/ });
    const profileTrigger = page.getByRole('button', { name: 'アカウント' });
    const icon = trigger.locator('svg');
    const dialog = page.getByRole('dialog', { name: 'お知らせ一覧' });
    await expect(trigger.locator('..')).toHaveClass(/tcHeaderActions/);
    await expect(profileTrigger.locator('..')).toHaveClass(/tcHeaderActions/);
    const buttonGeometry = await page.evaluate(() => {
      const bell = document.querySelector('#testCodeNoticeTrigger').getBoundingClientRect();
      const profile = document.querySelector('[data-profile-menu-trigger]').getBoundingClientRect();
      return {
        bellWidth: bell.width, profileWidth: profile.width,
        bellHeight: bell.height, profileHeight: profile.height,
        centerDelta: Math.abs((bell.top + bell.height / 2) - (profile.top + profile.height / 2)),
      };
    });
    expect(buttonGeometry.bellWidth).toBe(38);
    expect(buttonGeometry.profileWidth).toBe(38);
    expect(buttonGeometry.bellHeight).toBe(38);
    expect(buttonGeometry.profileHeight).toBe(38);
    expect(buttonGeometry.centerDelta).toBeLessThanOrEqual(0.5);
    await profileTrigger.click();
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(profileTrigger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(profileTrigger).toHaveAttribute('aria-expanded', 'false');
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

      await trigger.click();
      await expect(dialog.getByText('現在、お知らせはありません。')).toBeVisible();
      await expectReadable(dialog, ['.tcNoticeHeading strong', '.tcNoticeClose', '.tcNoticeEmpty']);
      const panelPosition = await dialog.evaluate(panel => {
        const rect = panel.getBoundingClientRect();
        return { top: rect.top, right: innerWidth - rect.right };
      });
      expect(panelPosition.top).toBe(width <= 600 ? 54 : 60);
      expect(panelPosition.right).toBe(12);
      await dialog.getByRole('button', { name: '閉じる' }).click();

      await page.evaluate(() => window.TestCodeNotices.report(
        'fixture', 'テスト通知', 'ダークモードでも読める通知本文のテストです。', 'profile.html'));
      await expect(trigger).toHaveAccessibleName('通知 1件');
      await expect(trigger.locator('.tcNoticeCount')).toHaveText('1');
      await trigger.click();
      await expect(dialog.getByText('ダークモードでも読める通知本文のテストです。')).toBeVisible();
      await expect(dialog.getByRole('link', { name: '確認する' })).toHaveAttribute('href', 'profile.html');
      await expectReadable(dialog, [
        '.tcNoticeHeading strong', '.tcNoticeClose', '.tcNoticeItem strong',
        '.tcNoticeItem p', '.tcNoticeItem a',
      ]);
      await dialog.getByRole('button', { name: '閉じる' }).click();
      await page.evaluate(() => window.TestCodeNotices.clear('fixture'));
    }
  });
}
