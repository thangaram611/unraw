# unraw

**Un-raw your GitHub HTML files.** One click renders any `.html` file on GitHub as a working page, scripts, styles and fonts included. Works on private repositories you can read, on any branch. No tokens. Your file goes from GitHub to your browser and nowhere else.

Install page: **https://thangaram611.github.io/unraw/**

![One click: the unraw button beside Raw opens the rendered page in a new tab](docs/media/demo.gif)

## Why unraw exists

GitHub shows HTML files as source. Every existing way around that either works only on public repositories, or makes your private file pass through a third party:

- The **Github Html Preview** Chrome extension sends your GitHub token (a personal access token, or an OAuth grant with full `repo` scope) to the author's server, which fetches your file and renders it on the author's domain.
- The **GitHub Preview** userscript resolves the short-lived tokenised link GitHub issues for a private file and passes that link, as a URL parameter, to the author's website, which then loads your file. The link to your private file ends up in that site's address bar, history and hosting logs.
- **htmlpreview** and its forks proxy the raw file and cannot read private repositories at all.

unraw was written from scratch with one rule: **the file may not leave your browser.** It fetches the file the way the **Raw** button does, with your own GitHub session, and hands it to a viewer page inside your browser. The viewer is one static page, served by GitHub Pages from this repository; the file reaches it from the GitHub tab, inside your browser, and is never uploaded. There is no token to paste and no account to create. The userscript is about 120 lines and [the viewer](docs/view.html) about 55; read them.

| | unraw | Github Html Preview (extension) | GitHub Preview (userscript) | htmlpreview |
| --- | --- | --- | --- | --- |
| Private repositories | Yes, with your existing GitHub login | Yes, with your token | Yes | No |
| Where the page renders | Your browser, on a static viewer page | Author's domain | Author's website | htmlpreview.github.io |
| What leaves your browser | Nothing about your file beyond GitHub's own Raw request | Your token and your file, via the author's server | A tokenised link to your private file, to the author's site | The public file |
| Account or token needed | None | Token or OAuth grant | None | None |
| Works with nothing installed | Yes (bookmarklet) | No | No | No |
| Licence | MIT | MIT | GPL-3.0 | Public domain |

The other tools are honest projects and some predate this one; the idea of a button beside **Raw** is theirs. The privacy design is the reason unraw exists, and anything that would send your file or a token to a server will not be added to it.

## Install

Two ways, pick one:

1. **Bookmarklet, nothing to install.** Go to **https://thangaram611.github.io/unraw/** and drag the button to your bookmarks bar. Works in Chrome, Edge, Brave, Firefox, Safari and Opera. (A bookmarklet is a bookmark that holds a tiny program; the page shows the code and a copy fallback for phones. A bookmark does not update itself: if you added it before version 1.1, drag it again.)
2. **Userscript**, for an **unraw** button on the page itself. Install a manager once (Chrome, Edge, Brave, Opera, Firefox: [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/); Safari on Mac, iPhone, iPad: [Userscripts](https://apps.apple.com/app/userscripts/id1463298887)), then install from either source:
   - Greasy Fork: https://greasyfork.org/scripts/600316-unraw (updates handled by Greasy Fork)
   - GitHub: https://raw.githubusercontent.com/thangaram611/unraw/main/unraw.user.js (updates via `@updateURL`)

   Your manager opens an install dialog showing the full source. Read it.

A browser extension is not planned: these two cover every browser. Open an issue if you need one.

## Use

Open any `.html` file on GitHub. With the userscript, an **unraw** button appears next to **Raw**; with the bookmarklet, click the bookmark. Either way the rendered page opens in a new tab. Works on every branch, commit and tag, and in every repository your account can read.

![The unraw button beside Raw on a GitHub file page](docs/media/button.png)

## How it works

1. On a file page (`github.com/<owner>/<repo>/blob/<ref>/<path>.html`) the script adds the button.
2. On click it fetches the same path with `/blob/` replaced by `/raw/`. GitHub serves it with your own session; for private files that is a short-lived redirect to `raw.githubusercontent.com`.
3. It opens the viewer, `https://thangaram611.github.io/unraw/view.html`, in a new tab. When the viewer says it is ready, the GitHub tab hands it the text with `postMessage`, addressed to the viewer's site only.
4. The viewer writes the text into its own tab. From there it is an ordinary page: its scripts run, and it can load fonts, styles and libraries from anywhere.

Why not render on github.com itself, as unraw 1.0 did with a `blob:` URL? Such a page inherits GitHub's Content Security Policy: its scripts do not run, and fonts, styles and images load from GitHub's own hosts only. It also shares github.com's origin, so that policy was the one thing standing between a previewed file and your GitHub session. On the viewer's site the browser's same-origin rule does that job, and the page works.

## Privacy

- unraw makes two requests: the one GitHub makes for **Raw**, and one for the viewer page. The viewer is a static file, and it is asked for without a referrer, so that request does not say which file you are reading.
- The file reaches the viewer through `postMessage`, inside your browser. No token is typed, stored or sent, and unraw has no server of its own to log anything.
- The preview runs on `thangaram611.github.io`, not on github.com. It has no more access to GitHub than any other website, and no handle on the tab it came from.
- The viewer keeps a copy of the file in that tab's `sessionStorage`, so that reload works. It goes when the tab closes.
- The preview is a live page. What it references (fonts, scripts, images) your browser fetches, and its scripts can do what any web page's scripts can. Preview files you would be willing to open as a web page.

## Limitations

- Pages that reference **relative** files (`./style.css`, `img/x.png`) render without them, because the page no longer sits next to them. Everything inline works, and so does anything referenced by a full `https://` address.
- The file is read as UTF-8.
- All previews run on one site and share its `localStorage`: a page you preview can read what another previewed page stored there.
- A file larger than 5 MB renders, but cannot be reloaded; open it again from GitHub.
- GitHub changes its page layout now and then. If the button disappears, the bookmarklet still works; open an issue.

## Development

`pnpm install`, then `pnpm test`. The tests drive Chromium, Firefox and WebKit through Playwright (`pnpm exec playwright-core install` fetches them) against a github.com served from memory, so they need no network. `UNRAW_LIVE=predeploy pnpm test` adds a run on the real github.com with the viewer from your checkout, and `pnpm test:live` one with the deployed viewer.

## Credits

- [Github Html Preview](https://github.com/dohyeon5626/github-html-preview-extension) by dohyeon5626 (MIT)
- [GitHub Preview (UserScript)](https://greasyfork.org/scripts/577730) by PRO-2684 (GPL-3.0)
- [htmlpreview](https://htmlpreview.github.io/)

## License

[MIT](LICENSE)
