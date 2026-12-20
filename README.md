# A4 Notes

Minimal A4 handwritten notes application. Open `index.html` in a browser to draw on fixed A4 pages.

This repository keeps the editable project source in the root. A ZIP archive of the initial prototype is available in `releases/a4-notes-mvp.zip`.

## Features

- Draw on A4-sized pages with a mouse, pen or touch.
- Erase, undo, add a page, save locally in your browser.
- Import and export notes as editable JSON files.

## Privacy and sync

Notes live in **your browser's local storage**, not in GitHub or Notion. Export regularly until cloud sync is implemented. No secrets or credentials are bundled.

## Publishing

A workflow in `.github/workflows/pages.yml` deploys the static web app to GitHub Pages when Pages has been enabled with **GitHub Actions** as the source in **Settings → Pages**. On a private repo, GitHub Pages eligibility depends on your GitHub plan, and a published Pages site is normally public even when its source repository is private.

## Roadmap

1. Improve handwriting and undo behavior.
2. Add A4-page PNG previews.
3. Connect Notion note pages to the previews.
4. Secure GitHub synchronization for editable drawings.
