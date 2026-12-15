# Chrome Web Store listing

What to enter in the developer dashboard, tab by tab. The images are in this folder; `npm run icons` and
`npm run screenshots` make them again.

## Package

The first version is uploaded by hand; the release workflow uploads the later ones (see the README's "Releasing").
Zip the contents of `extension/`, so that `manifest.json` is at the zip's root:

```powershell
Compress-Archive -Path extension\* -DestinationPath unwrap-for-github-1.0.0.zip
```

## Store listing

**Name and summary** come from `manifest.json`.

**Description** (plain text, paste as it is):

```text
GitHub wraps long lines in diffs: one changed line can fill half the screen, and the two sides of a split diff drift apart. Unwrap for GitHub keeps every line on one line and lets the code scroll sideways instead.

• Split view keeps GitHub's 50/50 layout. Each side scrolls on its own, with its own scrollbar pinned to the bottom of the window.
• Unified view keeps GitHub's layout; only the code scrolls.
• Scroll with the scrollbar, Shift + mouse wheel, a trackpad or middle-click autoscroll.
• Line numbers, hunk headers and comment buttons stay where GitHub puts them.
• Works on pull requests, commits, comparisons, review comments, wiki edits and Gist revisions.
• Switch it off with "Wrap lines" in GitHub's diff settings menu, or with the toolbar button. It applies to every GitHub tab at once.

Privacy: it runs only on github.com and gist.github.com, collects nothing and sends nothing anywhere. Its one permission, storage, keeps its on/off setting.

Free and open source, MIT license.
```

**Category:** Developer Tools. **Language:** English.

**Graphic assets:**

| Field                     | File                                                  |
| ------------------------- | ----------------------------------------------------- |
| Store icon, 128×128       | `extension/icons/icon-128.png`                        |
| Screenshots, 1280×800     | `screenshot-1-split.png` … `screenshot-3-unified.png` |
| Small promo tile, 440×280 | `promo-440x280.png`                                   |

**Homepage URL and support URL:** the repository's address and its issues page.

## Privacy practices

**Single purpose:**

```text
Keeps long lines in GitHub diffs on one line, scrolling sideways, instead of wrapping them.
```

**Permission justifications:**

| Permission                                    | Justification                                                                                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `storage`                                     | Keeps the on/off setting, so that it applies in every GitHub tab and follows the user's Chrome profile.                                                                              |
| Host permission (github.com, gist.github.com) | Restyles the diffs on these sites' pages: keeps long lines on one line and adds sideways scrollbars. It reads nothing from the pages beyond their layout and sends nothing anywhere. |

**Remote code:** No, I am not using remote code.

**Data usage:** tick none of the data types, then tick all three certifications.

**Privacy policy URL:** not required, since it handles no user data. If the form asks anyway, give the README's
Privacy section.

## Distribution

Free, public, all regions.

**Test instructions** (for the reviewer):

```text
No account needed. Open https://github.com/github/docs/commit/72949993e4b5453630db1d8feb226f71caf1502d: long lines stay on one line and scroll sideways with the scrollbar under each file. Choose Split in the gear menu above the files: each side scrolls on its own. "Wrap lines" in the same menu switches the extension off and on.
```
