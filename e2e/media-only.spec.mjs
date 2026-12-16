import { test, expect } from '@playwright/test';

const retired = ['images.html', 'drive-gallery.html', 'statutes.html', 'definition-cards.html', 'game/index.html', 'fsrs-trainer/index.html'];

test('old direct bookmarks no longer open retired features', async ({ request }) => {
  for (const path of retired) {
    const response = await request.get(path + '?from=old-bookmark');
    expect(response.status(), path).toBe(404);
  }
});

test('legacy FSRS worker retires in Chromium without removing local storage', async ({ page }) => {
  await page.route('**/*', route =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.goto('index.html');
  const result = await page.evaluate(async () => {
    const key = 'media-only-worker-test-sentinel';
    localStorage.setItem(key, 'retain');
    const registration = await navigator.serviceWorker.register('/fsrs-trainer/coi-sw.js');
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (worker && !['activated', 'redundant'].includes(worker.state)) {
      await new Promise(resolve => {
        const onState = () => {
          if (['activated', 'redundant'].includes(worker.state)) {
            worker.removeEventListener('statechange', onState);
            resolve();
          }
        };
        worker.addEventListener('statechange', onState);
        onState();
      });
    }
    return localStorage.getItem(key);
  });
  expect(result).toBe('retain');
  await expect.poll(() => page.evaluate(async () => {
    const regs = await navigator.serviceWorker.getRegistrations();
    return regs.some(r => new URL(r.scope).pathname === '/fsrs-trainer/');
  })).toBe(false);
});
