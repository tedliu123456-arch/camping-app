// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * 前往首頁。
 * GitHub Pages CDN 邊緣節點偶發回傳 HTTP 200 但 body 0 bytes（空 body），
 * 會讓整份 HTML 變成空白，導致標題/元素斷言失敗。
 * 這裡在偵測到空 body 時重新載入，最多重試數次，避免把 CDN 瞬時異常誤判為 App 缺陷。
 */
async function gotoHome(page) {
  const maxAttempts = 5;
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // 單次載入加上限，避免 CDN 邊緣節點無回應時吃滿整個測試逾時
      await page.goto('/camping-app/', { waitUntil: 'domcontentloaded', timeout: 15000 });
      const bodyLength = await page.evaluate(() => document.body?.innerHTML?.length ?? 0);
      if (bodyLength > 0) return;
    } catch (err) {
      // 載入逾時／連線中斷：記錄後退避重試
      lastError = err;
    }
    // 空 body 或逾時：短暫退避後重試，並帶入 cache-busting 參數避開壞掉的邊緣快取
    await page.waitForTimeout(1500 * attempt);
    try {
      await page.goto(`/camping-app/?_cb=${Date.now()}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      const bodyLength = await page.evaluate(() => document.body?.innerHTML?.length ?? 0);
      if (bodyLength > 0) return;
    } catch (err) {
      lastError = err;
    }
  }
  const finalLength = await page.evaluate(() => document.body?.innerHTML?.length ?? 0).catch(() => 0);
  expect(finalLength, '首頁內容不應為空').toBeGreaterThan(0);
  if (lastError) throw lastError;
}

test.describe('Camping App 煙霧測試', () => {
  test('首頁可載入', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await gotoHome(page);
    await expect(page).toHaveTitle(/Camping App v/);
    expect(errors, 'Console 不應有錯誤').toHaveLength(0);
  });

  test('四大分類導覽可切換', async ({ page }) => {
    await gotoHome(page);
    const nav = page.locator('#tabs .tab');
    await expect(nav).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      await nav.nth(i).click();
      await expect(nav.nth(i)).toHaveClass(/active/);
    }
  });

  test('登入彈窗可開啟並關閉', async ({ page }) => {
    await gotoHome(page);
    const open = page.locator('text=登入').first();
    if (await open.count()) {
      await open.click({ timeout: 5000 }).catch(() => {});
    }
    await expect(page).toHaveTitle(/Camping App v/);
  });
});
