// Run with Playwright installed, or set PLAYWRIGHT_MODULE to its absolute path.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rm } from 'node:fs/promises';
import { createDemo } from '../scripts/demo.mjs';
import { startPreview } from '../scripts/preview.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const root = await createDemo();
const { server, url } = await startPreview({ root, port: 0 });
const amber = 'rgb(240, 169, 44)';

try {
  const page = await browser.newPage();
  const style = (selector, property) => page.locator(selector).first().evaluate(
    (element, name) => getComputedStyle(element)[name], property,
  );
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    const source = await page.locator('#news .pa-news-list > li').evaluateAll(items => items.map(item => item.outerHTML));
    assert.equal(source.length, 5);
    assert.deepEqual(
      await page.locator('.pa-hero + .pa-news-band li').evaluateAll(items => items.map(item => item.outerHTML)),
      source.slice(0, 3),
    );
    assert.equal(await page.locator('.pa-news-band').isVisible(), true);
    assert.equal((await style('.pa-news-band-list', 'gridTemplateColumns')).split(' ').length, width === 390 ? 1 : 3);
    assert.ok(await fits(), `homepage at ${width}px`);

    for (const [route, primary] of [
      ['/model/', '.model-hero .button-primary'],
      ['/talents/', '.talents-page main .button-primary'],
      ['/talents/sample-a/', '.profile-info .button-primary'],
      ['/casting/', '.casting-form .button-primary'],
    ]) {
      await page.goto(url + route);
      assert.ok(await fits(), `${route} at ${width}px`);
      assert.equal(await style('header', 'backgroundColor'), 'rgb(10, 10, 10)');
      assert.equal(await style('header .brand-mark', 'backgroundColor'), 'rgb(255, 255, 255)');
      assert.equal(await style('header .brand-mark', 'height'), '3px');
      assert.equal(await style('header .brand-name', 'textTransform'), 'uppercase');
      assert.equal(await style(primary, 'backgroundColor'), amber);
      assert.equal(await style(primary, 'color'), 'rgb(0, 0, 0)');
      if (route === '/model/') {
        const menu = page.locator('[data-menu-button]');
        await menu.click();
        assert.equal(await menu.getAttribute('aria-expanded'), 'true');
        assert.equal(await page.locator('[data-mobile-nav]').isVisible(), true);
        if (width === 390) assert.equal(await style('.yolo-mobile-actions a:last-child', 'backgroundColor'), amber);
        else assert.equal(await style('.desktop-nav a:last-child', 'backgroundColor'), amber);
        await menu.click();
        assert.equal(await page.locator('[data-mobile-nav]').isVisible(), false);
      } else {
        assert.equal(await style('.talents-nav-cta', 'backgroundColor'), amber);
      }
      if (route === '/talents/') assert.equal(await style('.talents-filters [aria-pressed="true"]', 'backgroundColor'), amber);
      if (route === '/talents/sample-a/') assert.equal(await page.locator('.talents-nav-cta').getAttribute('href'), '/casting/?model=sample-a');
    }

    await page.goto(url + '/history/');
    assert.equal(await style('.button-primary', 'backgroundColor'), 'rgb(23, 105, 224)');
    assert.equal(await style('header', 'backgroundColor'), 'rgba(247, 247, 243, 0.9)');
  }

  const noScript = await browser.newPage({ javaScriptEnabled: false });
  await noScript.goto(url);
  assert.equal(await noScript.locator('.pa-news-band').isVisible(), false);
  const fallback = noScript.locator('#news .pa-news-list > li');
  assert.equal(await fallback.count(), 5);
  for (const item of await fallback.all()) assert.equal(await item.isVisible(), true);
  console.log('News band, model chrome and history verified at 1440px and 390px.');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
  await rm(root, { recursive: true, force: true });
}
