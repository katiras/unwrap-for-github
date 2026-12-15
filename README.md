<img src="extension/icons/icon-128.png" width="96" alt="">

# Unwrap for GitHub

A Chrome extension that stops line wrapping in GitHub diffs, Gist revisions included. Long lines stay on one line and
scroll sideways.

- **Split view** keeps GitHub's 50/50 layout. Each side scrolls on its own, with its own scrollbar pinned to the bottom
  of the window.
- **Unified view** keeps GitHub's layout; only the code scrolls.
- **Scroll** with the scrollbar, Shift + wheel or a trackpad anywhere over a file, or middle-click autoscroll: left and
  right scroll the side you clicked, up and down scroll the page.
- **Switch it off** with **Wrap lines** in GitHub's diff settings menu (the gear above the files), or with the toolbar
  button. It applies to every GitHub tab at once.

Line numbers, hunk headers and comment buttons stay where GitHub puts them. Works with Refined GitHub.

## Install

Needs Chrome 121 or later. Install it from the
[Chrome Web Store](https://chromewebstore.google.com/detail/unwrap-for-github/hindhdjebggcafamiljimclnjkccndpe).

To run it from this repository instead:

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Reload any open GitHub tabs.

## Privacy

The extension runs only on `github.com` and `gist.github.com`, sends nothing anywhere and has one permission, `storage`,
for its on/off setting. The setting follows your Chrome profile through Chrome sync, and a copy is kept in each site's
local storage (key `unwrap-for-github:enabled`) so pages open in the right state before Chrome answers.

## How it works

Every code line clips its own overflow and is moved by script, so that each column of a file scrolls as one. Only the
lines on or near the screen are moved, and lines are put in place as they scroll into view.

| File                              | Role                                               |
| --------------------------------- | -------------------------------------------------- |
| `extension/content/dom.js`        | GitHub's diff markup, code columns, page geometry  |
| `extension/content/settings.js`   | the on/off setting                                 |
| `extension/content/files.js`      | each file's columns: positions, ranges, scrollbars |
| `extension/content/scrolling.js`  | scrollbars, wheel and page scrolling               |
| `extension/content/autoscroll.js` | middle-click autoscroll                            |
| `extension/content/tracker.js`    | follows GitHub's changes to the page               |
| `extension/content/menu.js`       | the **Wrap lines** menu item                       |
| `extension/content/main.js`       | startup                                            |
| `extension/content/unwrap.css`    | all styles, active while `html.unwrap-on` is set   |
| `extension/background.js`         | the toolbar button and its badge                   |

Diff parts are found by GitHub's own markup: data attributes on pull requests (`data-diff-cell`, `data-diff-text-inner`)
and class names on commits (`diff-text-cell`, `diff-text-inner`), with GitHub's generated class names as a fallback.

## Development

```sh
npm install
npx playwright install chromium
npm test             # tests on real github.com pages, about a minute
npm run test:headed  # watch them run
npm run lint         # ESLint and Prettier
npm run format       # fix formatting
```

The tests run the real extension in Chromium on real, signed-out GitHub pages that never change: merged commits and pull
requests in public repositories, and an old gist, listed in `test/harness.js`. They cover every page where GitHub shows
a diff to signed-out visitors: commit pages in GitHub's current diff view, and pull requests, their single commits,
comparisons, review comments, gist revisions and wiki edits in the classic view. Any error the extension throws fails a
test. A run needs the network; CI runs them on a schedule and when started by hand, so a change in GitHub's markup
shows up as a failed run. Branded Chrome no longer loads unpacked extensions from the command line, so the tests use
Playwright's Chromium.

The current pull-request view needs a signed-in account, which the tests don't use: after GitHub changes it, check a
pull request by hand, with `scripts/inspect-diff.js` (below).

The icon is drawn in `assets/icon.svg`, with `assets/icon-16.svg` hand-tuned for 16 and 32px. `npm run icons` renders
the PNGs into `extension/icons/` and the store images into `assets/store/` (the Chrome Web Store promo tile and the
GitHub social preview), and prints the path of a preview sheet. `npm run screenshots` takes the store screenshots on
real GitHub pages, and `assets/store/listing.md` holds the store listing's text.

### When GitHub changes its markup

Paste `scripts/inspect-diff.js` into the DevTools console on a diff page. It copies a report to the clipboard: GitHub's
markup and column widths with and without the extension, which lines wrap, and what makes the page wider than the
window.

## Releasing

Bump `version` in `extension/manifest.json`, then push a matching tag:

```sh
git tag v1.0.1
git push origin v1.0.1
```

The release workflow checks that the tag matches the manifest, runs lint and the tests, makes a GitHub release with the
zip, then uploads the zip to the Chrome Web Store and submits it for review. Google's review decides when it goes live.

One-time setup:

1. Upload the first version by hand in the
   [developer dashboard](https://chrome.google.com/webstore/devconsole/): the API can only update an existing item.
   `assets/store/listing.md` has the listing's text.
2. In the [Google Cloud console](https://console.cloud.google.com/), create a project, enable the **Chrome Web Store
   API**, create a service account (it needs no roles) and add a JSON key to it.
3. In the developer dashboard's **Account** section, add the service account's email.
4. In the repository's **Settings → Secrets and variables → Actions**, add:
   - `CWS_SERVICE_ACCOUNT_KEY`: the key file's whole JSON
   - `CWS_PUBLISHER_ID`: from the dashboard's **Publisher → Settings**
   - `CWS_EXTENSION_ID`: the item's 32-letter ID, shown on its **Package** tab

Delete the downloaded key file once it is saved as a secret.

## License

[MIT](LICENSE)
