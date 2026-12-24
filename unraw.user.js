// ==UserScript==
// @name         unraw
// @namespace    https://github.com/thangaram611/unraw
// @version      1.1.0
// @description  Un-raw your GitHub HTML files: one click renders any .html file on GitHub as a working page, scripts and styles included. Works on private repositories you can read, on any branch. No tokens; your file goes from GitHub to your browser and nowhere else.
// @author       thangaram611
// @license      MIT
// @homepageURL  https://github.com/thangaram611/unraw
// @supportURL   https://github.com/thangaram611/unraw/issues
// @updateURL    https://raw.githubusercontent.com/thangaram611/unraw/main/unraw.user.js
// @downloadURL  https://raw.githubusercontent.com/thangaram611/unraw/main/unraw.user.js
// @match        https://github.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

/*
 * How it works:
 *   1. On a file page like github.com/<owner>/<repo>/blob/<ref>/<path>.html, add an "unraw" button beside "Raw".
 *   2. On click, fetch the same path with /blob/ replaced by /raw/. GitHub answers with your own session,
 *      so private files you can read are returned (via a short-lived redirect to raw.githubusercontent.com).
 *   3. Open the viewer, a static page on GitHub Pages (docs/view.html in this repository), in a new tab and
 *      hand it the text with postMessage. The viewer writes the text into its own tab.
 *
 * Why a viewer: a page opened from github.com inherits GitHub's Content Security Policy, which stops its
 * scripts, fonts and styles, and shares github.com's origin. On the viewer's site the file runs like any
 * web page and has no access to your GitHub session.
 *
 * The file goes from GitHub to this tab to the viewer's tab. It is never sent to a server.
 */
(() => {
  'use strict';

  const BUTTON_ID = 'unraw-preview-button';
  const VIEWER = 'https://thangaram611.github.io/unraw/view.html';
  const VIEWER_ORIGIN = new URL(VIEWER).origin;
  const FILE_PAGE = /^(\/[^/]+\/[^/]+)\/blob\/(.+\.html?)$/i;

  const isHtmlBlobPage = () => FILE_PAGE.test(location.pathname);

  const rawPath = () => location.pathname.replace(FILE_PAGE, '$1/raw/$2');

  const open = () => {
    // Open the tab synchronously, inside the click, so popup blockers allow it.
    const tab = window.open('', '_blank');
    if (!tab) return;
    // Send it to the viewer from the inside. A request that starts in a blank page carries no referrer,
    // so asking for the viewer does not say which file you are reading.
    const link = tab.document.createElement('a');
    link.href = VIEWER;
    tab.document.body.appendChild(link);
    link.click();

    const file = fetch(rawPath(), { credentials: 'same-origin' })
      .then(response => {
        if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
        return response.text();
      })
      .then(html => ({ html }), error => ({ error: String(error.message || error) }));

    // The viewer says when it is ready. Answer that tab, once, and only while it is still the viewer.
    const answer = async event => {
      if (event.source !== tab || event.origin !== VIEWER_ORIGIN || event.data !== 'unraw:ready') return;
      window.removeEventListener('message', answer);
      tab.postMessage({ unraw: await file }, VIEWER_ORIGIN);
    };
    window.addEventListener('message', answer);
  };

  const insertButton = () => {
    if (!isHtmlBlobPage()) {
      document.getElementById(BUTTON_ID)?.parentElement?.remove();
      return;
    }
    if (document.getElementById(BUTTON_ID)) return;

    const raw = document.querySelector('a[data-testid="raw-button"]');
    if (!raw) return;
    const group = raw.parentElement;
    if (!group || !group.parentElement) return;

    // Clone the Raw button's look so the new one matches GitHub's current styling.
    const wrapper = document.createElement('div');
    wrapper.className = group.className;
    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.className = raw.className;
    // GitHub sizes its buttons through data attributes, not only classes; copy them so the
    // new button is the same height as Raw and sits flush in the group.
    for (const { name, value } of raw.attributes) {
      if (name.startsWith('data-') && name !== 'data-testid') button.setAttribute(name, value);
    }
    button.textContent = 'unraw';
    button.title = 'unraw: render this HTML file in a new tab (the file is not sent to any server)';
    button.addEventListener('click', event => {
      event.currentTarget.blur(); // no lingering focus ring after the new tab opens
      open();
    });
    wrapper.appendChild(button);
    group.parentElement.insertBefore(wrapper, group);
  };

  // GitHub navigates without full page loads, so watch for the file view being (re)rendered.
  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      insertButton();
    });
  };

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('popstate', schedule);
  document.addEventListener('turbo:load', schedule);
  schedule();
})();
