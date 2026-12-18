# Fovea

A mobile-first speed-reading app. Scan or search for a book, bring in its real text (a free public-domain copy, your own file, or photos of the pages), and read it one word at a time (RSVP) at 50–1,500 words per minute.

Everything runs in the browser. There is no account and no server: your library, reading progress and statistics stay on your device (IndexedDB), and the app keeps working offline once it has loaded. It can be installed to the home screen as a PWA.

## Features

- **Add a book** by scanning its ISBN barcode with the camera, typing the ISBN, or searching by title and author (Open Library and Google Books).
- **Only the real text.** Fovea looks for a free, legal copy of the full book: Project Gutenberg texts and public-domain scans on the Internet Archive. When there isn't one, you upload your own copy (EPUB, PDF or TXT) or photograph the pages and Fovea reads them with on-device OCR. It never puts a summary in place of the book.
- **RSVP reader**: play and pause, back or forward 10 seconds, restart the chapter, jump anywhere, font size, highlighted focus letter (ORP), light, dark and sepia themes, full screen, and longer pauses at punctuation, paragraphs and long words. Speed changes take effect at once. Reading pauses when you switch apps or lock the screen.
- **Text mode** with chapters, search and bookmarks; start speed reading from any word.
- **Library** with covers, progress, time left and last opened; collections, search, sort, rename and delete; a details page with *Continue reading*.
- **Speed test**: starts at 200 WPM, asks multiple-choice questions after each passage, and finds the fastest speed at which you still get at least 80% right. One tap applies it to all your books.
- **Statistics**: daily reading time, speed over time, words read, books finished, highest tested speed and time saved.
- **Progress** is saved continuously, when you pause and when you leave; a book reopens at the exact word.
- A public-domain sample book, *Alice's Adventures in Wonderland*, is added on first launch.

## Requirements

Node.js 20.9 or newer (the project is developed on Node 24) and npm.

## Run it locally

```bash
npm install
npm run dev
```

Then open <http://localhost:3000>. The camera only works on `localhost` or over HTTPS.

Offline support (the service worker) is only active in a production build. To try one:

```bash
npm run build     # writes the static site to out/
npm run preview   # serves out/ at http://localhost:4173/
```

Both `dev` and `build` first copy the OCR and PDF engines from `node_modules` into `public/vendor/`, so the app never loads code from a CDN.

## Tests

```bash
npm test                          # unit tests (Vitest)
npm run lint
npm run typecheck
npx playwright install chromium   # once, for the end-to-end tests
npm run e2e                       # end-to-end tests (Playwright)
```

The end-to-end tests build the site under `/fovea/`, the way GitHub Pages serves a project site, and use it in a phone-sized Chromium:

- the barcode scanner, with a fake camera showing a generated ISBN barcode;
- ISBN checks, a lookup while offline, importing a text file and rejecting a file that can't be read;
- the reading engine's timing at 300 and 900 WPM on a fake clock, and resuming at the exact word after a reload;
- a full speed test, including a failed round.

The book APIs are mocked, so the tests don't need the internet.

## Deploy to GitHub Pages

1. Create a repository on GitHub and push this project to its `main` branch. On GitHub's free plan, Pages needs a **public** repository.
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main`, or run the workflow from the **Actions** tab. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) lints, type-checks, runs the unit tests, builds, and publishes the site at `https://<user>.github.io/<repo>/`.

The workflow asks GitHub for the site's base path, so the same setup works for a project site (`/<repo>/`), a user site (`<user>.github.io`) and a custom domain.

To build for a sub-path yourself, for example to host `out/` somewhere else:

```bash
BASE_PATH=/fovea npm run build
BASE_PATH=/fovea npm run preview   # http://localhost:4173/fovea/
```

In PowerShell, set the variable first: `$env:BASE_PATH = "/fovea"; npm run build`.

### Optional: a Google Books API key

Lookups use Open Library and Google Books. Google often refuses requests that come without an API key, and Fovea then relies on Open Library alone. To use Google Books reliably:

- locally, create `.env.local` containing `NEXT_PUBLIC_GOOGLE_BOOKS_API_KEY=<your key>`;
- on GitHub, add a repository secret named `GOOGLE_BOOKS_API_KEY`.

Like every key in a browser-only app, it is visible in the published JavaScript, so restrict it in Google Cloud to the Books API and to your site's address.

## Project layout

- `src/app/` – the routes. The site is a static export, so pages that need an id use a query string: `/book/?id=…`, `/read/?id=…`, `/add/?method=…`.
- `src/features/` – one folder per area: `add`, `import` (barcode, ISBN lookup, file parsing, OCR, finding free text), `library`, `book`, `reader` (the RSVP engine is in `reader/engine/`), `speedtest`, `stats` and `settings`.
- `src/lib/db/` – the IndexedDB database (Dexie). All storage goes through it, so it is the place to add cloud sync later.
- `scripts/` – copy the OCR and PDF engines, generate the service worker after the build, and serve `out/` locally.
- `e2e/` – the Playwright tests.

## Privacy

Books, progress, statistics and settings are stored only in this browser; **Settings → Delete all data** removes them. The app contacts the book catalogues (Open Library, the Internet Archive and Google Books) only when you look up a book or download its text. File parsing and OCR run on your device.

## Known limits

- DRM-protected EPUB and PDF files can't be read.
- A scanned PDF has no text layer; photograph the pages with **Scan pages** instead.
- OCR quality depends on the photos: flat, well-lit pages work best.
- The speed test climbs 100 WPM per passed round for at most 8 rounds, so the highest speed it can recommend is 900 WPM. You can still set any speed up to 1,500 WPM yourself.
- Fovea asks the browser to keep its data, but a browser can still clear a site's storage when the device runs out of space. Installing the app to the home screen makes that less likely.
