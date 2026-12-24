// End-to-end checks, run in Chromium, Firefox and WebKit.
//
//   pnpm test                       github.com, the viewer and the CDN are served from memory: no network.
//   UNRAW_LIVE=predeploy pnpm test  also the real github.com, with the viewer taken from this checkout.
//   UNRAW_LIVE=1 pnpm test          also the real github.com and the deployed viewer.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright-core';

const root = new URL('..', import.meta.url);
const read = (path, encoding) => readFileSync(new URL(path, root), encoding);
const userscript = () => read('unraw.user.js', 'utf8');

const SITE = 'https://thangaram611.github.io/unraw/';
const VIEWER_ORIGIN = new URL(SITE).origin;
const LIVE = process.env.UNRAW_LIVE;
const TYPES = { html: 'text/html; charset=utf-8', png: 'image/png', gif: 'image/gif' };

// What GitHub's policy comes down to for a page opened from github.com: no inline script, nothing from elsewhere.
const GITHUB_LIKE_CSP =
  "default-src 'none'; script-src github.githubassets.com; style-src 'unsafe-inline'; img-src 'self' data:; " +
  "connect-src 'self' raw.githubusercontent.com; base-uri 'self'";

const FILE_PAGE =
  '<!doctype html><meta charset="utf-8"><title>a file page</title>' +
  '<div><div class="group"><a data-testid="raw-button" data-size="small" class="btn" href="#">Raw</a></div></div>';

// The previewed file. It has no <meta charset> on purpose.
const DOCUMENT = `<!doctype html>
<title>fixture</title>
<link rel="stylesheet" href="https://cdn.test/style.css">
<p id="text">Résumé ✓ 日本語</p>
<a id="jump" href="#end">jump</a>
<p id="end" style="margin-top:3000px">end</p>
<script src="https://cdn.test/lib.js"></script>
<script>
  window.ran = { inline: true, lib: window.lib === true };
  document.addEventListener('DOMContentLoaded', () => { window.ran.domContentLoaded = true; });
  window.addEventListener('load', () => { window.ran.load = true; });
  localStorage.setItem('unraw-test', 'kept');
  window.ran.storage = localStorage.getItem('unraw-test');
</script>`;

const serveDocs = context =>
  context.route(`${SITE}**`, route => {
    const path = new URL(route.request().url()).pathname.replace('/unraw/', '') || 'index.html';
    route.fulfill({ contentType: TYPES[path.split('.').pop()], body: read(`docs/${path}`) });
  });

// A browser context in which github.com answers from memory. `seen` records what was asked of it and of the viewer.
const fakeGitHub = async (browser, raw = { status: 200, body: DOCUMENT }) => {
  const seen = { raw: [], viewer: [] };
  const context = await browser.newContext();
  context.setDefaultTimeout(8000);
  await context.route('https://github.com/**', route => {
    const { pathname } = new URL(route.request().url());
    if (/^\/[^/]+\/[^/]+\/raw\//.test(pathname)) {
      seen.raw.push(pathname);
      return route.fulfill({ status: raw.status, contentType: 'text/plain; charset=utf-8', body: raw.body });
    }
    return route.fulfill({
      contentType: TYPES.html,
      // github.com sends this to signed-out visitors: by default the full address goes out as the referrer.
      headers: { 'content-security-policy': GITHUB_LIKE_CSP, 'referrer-policy': 'no-referrer-when-downgrade' },
      body: FILE_PAGE,
    });
  });
  await serveDocs(context);
  context.on('request', request => {
    if (request.url() === `${SITE}view.html`) seen.viewer.push(request.headers());
  });
  await context.route('https://cdn.test/**', route =>
    route.request().url().endsWith('.css')
      ? route.fulfill({ contentType: 'text/css', body: '#text { color: rgb(1, 2, 3) }' })
      : route.fulfill({ contentType: 'text/javascript', body: 'window.lib = true' }),
  );
  return { context, seen };
};

// page.evaluate goes through the debugger, so the page's CSP does not stop the injection (a script tag would be).
const install = async (page, url) => {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('a[data-testid="raw-button"]');
  await page.evaluate(userscript());
  await page.waitForSelector('#unraw-preview-button');
};

const click = async (context, page, selector) => {
  const [tab] = await Promise.all([context.waitForEvent('page'), page.click(selector)]);
  return tab;
};

const rendered = tab => tab.waitForFunction(() => window.ran?.load === true);

// What the fixture looks like when it is the page, whole and alone.
const pageState = tab =>
  tab.evaluate(() => ({
    origin: location.origin,
    opener: window.opener,
    ran: window.ran,
    text: document.getElementById('text').textContent,
    color: getComputedStyle(document.getElementById('text')).color,
    mode: document.compatMode,
    title: document.title,
    titles: document.querySelectorAll('title').length,
    viewerLeftovers: document.querySelectorAll('#status').length,
  }));
const WORKING_PAGE = {
  origin: VIEWER_ORIGIN,
  opener: null,
  ran: { inline: true, lib: true, domContentLoaded: true, load: true, storage: 'kept' },
  text: 'Résumé ✓ 日本語',
  color: 'rgb(1, 2, 3)',
  mode: 'CSS1Compat',
  title: 'fixture',
  titles: 1,
  viewerLeftovers: 0,
};

for (const engine of [chromium, firefox, webkit]) {
  describe(engine.name(), () => {
    let browser;
    before(async () => { browser = await engine.launch(); });
    after(() => browser.close());

    test('the file renders as a working page, away from github.com', async () => {
      const { context, seen } = await fakeGitHub(browser);
      const page = await context.newPage();
      await install(page, 'https://github.com/o/r/blob/main/dir/page.html');
      const tab = await click(context, page, '#unraw-preview-button');
      await rendered(tab);

      assert.deepEqual(seen.raw, ['/o/r/raw/main/dir/page.html']);
      assert.deepEqual(await pageState(tab), WORKING_PAGE);
      assert.equal(seen.viewer[0].referer, undefined, 'the viewer request must not say which file is being read');

      await tab.click('#jump');
      assert.equal(await tab.evaluate(() => location.hash + (window.ran?.inline ? ' same document' : ' reloaded')), '#end same document');
      await context.close();
    });

    test('the preview survives a reload after the GitHub tab is closed', async () => {
      const { context } = await fakeGitHub(browser);
      const page = await context.newPage();
      await install(page, 'https://github.com/o/r/blob/main/page.html');
      const tab = await click(context, page, '#unraw-preview-button');
      await rendered(tab);
      await page.close();
      await tab.reload();
      await rendered(tab);
      assert.deepEqual(await pageState(tab), WORKING_PAGE, 'a reloaded preview is the same page, not the file poured into the viewer');
      await context.close();
    });

    test('a repository named "blob" is read from the right path', async () => {
      const { context, seen } = await fakeGitHub(browser);
      const page = await context.newPage();
      await install(page, 'https://github.com/o/blob/blob/main/page.html');
      const tab = await click(context, page, '#unraw-preview-button');
      await rendered(tab);
      assert.deepEqual(seen.raw, ['/o/blob/raw/main/page.html']);
      await context.close();
    });

    test("GitHub's refusal is shown instead of a page", async () => {
      const { context } = await fakeGitHub(browser, { status: 404, body: 'Not Found' });
      const page = await context.newPage();
      await install(page, 'https://github.com/o/r/blob/main/page.html');
      const tab = await click(context, page, '#unraw-preview-button');
      await tab.waitForFunction(() => document.body?.textContent.includes('GitHub answered 404'));
      await context.close();
    });

    test('the bookmarklet from the install page does the same, and refuses other pages', async () => {
      const { context, seen } = await fakeGitHub(browser);
      const page = await context.newPage();
      await page.goto(SITE);
      const href = await page.getAttribute('#bookmarklet', 'href');
      assert.match(href, /^javascript:/);
      // A browser runs a bookmark's javascript: URL by percent-decoding what follows the scheme.
      const body = decodeURIComponent(href.slice('javascript:'.length));
      const arm = async url => {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await page.evaluate(`window.bookmarklet = function () { ${body} }`);
        await page.evaluate(() => {
          const button = document.createElement('button');
          button.id = 'bookmark';
          button.textContent = 'bookmark';
          button.addEventListener('click', () => window.bookmarklet());
          document.body.appendChild(button);
        });
      };

      await arm('https://github.com/o/blob/blob/main/page.html');
      const tab = await click(context, page, '#bookmark');
      await rendered(tab);
      assert.deepEqual(seen.raw, ['/o/blob/raw/main/page.html']);
      assert.equal(await tab.evaluate(() => `${location.origin} ${window.opener}`), `${VIEWER_ORIGIN} null`);
      assert.equal(seen.viewer[0].referer, undefined);

      await arm('https://github.com/o/r/blob/main/README.md');
      let said;
      page.once('dialog', dialog => { said = dialog.message(); dialog.dismiss(); });
      await page.click('#bookmark');
      assert.match(said, /open an \.html file page on GitHub/);
      await context.close();
    });

    test('on the real github.com: button, preview, and client-side navigation', { skip: !LIVE }, async () => {
      const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
      context.setDefaultTimeout(30000);
      if (LIVE === 'predeploy') await serveDocs(context);
      const page = await context.newPage();
      await install(page, 'https://github.com/thangaram611/unraw/blob/main/docs/index.html');
      assert.equal(
        await page.evaluate(() => document.getElementById('unraw-preview-button').offsetHeight),
        await page.evaluate(() => document.querySelector('a[data-testid="raw-button"]').offsetHeight),
        'the button is as tall as Raw',
      );

      // The previewed file is the install page: its own script fills #code, and its picture is on another host.
      const tab = await click(context, page, '#unraw-preview-button');
      await tab.waitForFunction(() => document.getElementById('code')?.value.startsWith('javascript:'));
      await tab.waitForFunction(() => document.querySelector('img.demo')?.naturalWidth > 0);
      assert.equal(await tab.evaluate(() => `${location.origin} ${window.opener}`), `${VIEWER_ORIGIN} null`);

      await page.goto('https://github.com/thangaram611/unraw/tree/main/docs', { waitUntil: 'domcontentloaded' });
      await page.evaluate(userscript());
      await page.click('a[href$="/blob/main/docs/index.html"]:visible >> nth=0');
      await page.waitForSelector('#unraw-preview-button');
      await page.goBack();
      await page.waitForSelector('#unraw-preview-button', { state: 'detached' });
      await context.close();
    });
  });
}
