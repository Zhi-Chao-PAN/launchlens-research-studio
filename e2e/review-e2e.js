// Review E2E — run against an existing loopback server, then disconnect the browser.
const assert = require('node:assert/strict');
const { readFile, mkdir } = require('node:fs/promises');
const { chromium } = require('playwright-core');

async function main() {
  const port = Number(process.env.E2E_PORT || 3020);
  assert(Number.isInteger(port) && port > 0 && port < 65536);
  const base = 'http://127.0.0.1:' + port;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
  try {
    await mkdir('screenshots', { recursive: true });
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 960 } });
    const outside = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      outside.push(url.hostname);
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/review', { waitUntil: 'networkidle' });
    await context.setOffline(true);
    const button = name => page.getByRole('button', { name, exact: true });
    const upload = buffer => page.locator('input[type=file]').setInputFiles({
      name: 'fixture.json', mimeType: 'application/json', buffer,
    });
    const download = async name => {
      const event = page.waitForEvent('download');
      await button(name).click();
      return readFile(await (await event).path());
    };
    const noOverflow = async () => assert.equal(await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth &&
      [...document.querySelectorAll('article,fieldset')].every(node => node.scrollWidth <= node.clientWidth + 1)
    ), true);
    await page.screenshot({ path: 'screenshots/review-desktop.png', fullPage: true });
    await noOverflow();
    await page.getByLabel('Show findings').selectOption('gaps');
    await page.getByRole('searchbox').fill('interviewees');
    await page.getByText(/Seven of twelve/).waitFor();
    await page.getByText(/No matching source/).waitFor();
    const note = 'Ask the pilot coordinator for an anonymized count.';
    await page.locator('textarea').fill(note);
    await page.getByLabel('Your review').selectOption('followUp');
    const json = await download('Save review JSON');
    const sheet = JSON.parse(json.toString());
    assert.equal(sheet.rows[3].note, note);
    assert.equal(sheet.rows[3].status, 'followUp');
    const tasks = await download('Download open tasks');
    assert(tasks.toString().includes(note));
    await upload(Buffer.from('{invalid'));
    await page.getByText(/Cannot read/).waitFor();
    assert.equal(await page.locator('textarea').inputValue(), note);
    await upload(json);
    await page.getByLabel('Show findings').selectOption('followUp');
    assert.equal(await page.locator('textarea').inputValue(), note);
    assert.equal(await page.getByLabel('Your review').inputValue(), 'followUp');
    await page.getByLabel('Your review').selectOption('checked');
    assert(!(await download('Download open tasks')).toString().includes(note));
    await download('Save review JSON');
    await page.locator('#language-switcher').selectOption('zh-CN');
    await button('载入样例').click();
    await page.getByText('社区工具站值得延长取件时间吗？').waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByLabel('选择结论').selectOption('/painPoints/0');
    await page.getByText(/12 位受访者/).waitFor();
    await page.locator('nav button').click();
    await page.locator('html[data-theme="dark"]').waitFor();
    await noOverflow();
    await page.screenshot({ path: 'screenshots/review-mobile.png', fullPage: true });
    await page.setViewportSize({ width: 320, height: 720 });
    await noOverflow();
    const browserData = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
    assert(!browserData.includes(note));
    assert.deepEqual(outside, []);
    assert.deepEqual(errors, []);
    console.log('Offline search, gaps, review download, recovery, resume, tasks, EN/ZH, theme, phone widths and storage checks passed.');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
