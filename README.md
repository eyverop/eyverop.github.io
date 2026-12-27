<p align="center">
  <img src="./.github/banner-en.png" alt="Eyver Gomez" width="100%">
</p>

<p align="center">
  <b>Personal portfolio of Eyver Gomez, a design-driven software engineer.</b><br>
  <i>A two-column index: the name and a pixel portrait on the left; the bio, contacts and the current project on the right. One static page in HTML, CSS and JavaScript.</i><br>
  <sub><a href="https://eyver.top/"><b>eyver.top</b></a></sub>
</p>

<p align="center">
  <a href="#what-it-is">What it is</a> ·
  <a href="#work">Work</a> ·
  <a href="#design">Design</a> ·
  <a href="#tech-stack">Tech stack</a> ·
  <a href="#run-it-locally">Run it locally</a>
</p>

<p align="center"><sub>English · <a href="README-ES.md">Español</a> · <a href="README-ZH.md">中文</a></sub></p>

<p align="center">
  <img src="./assets/screenshots/home.png" alt="Eyver Gomez: the name and pixel portrait on the left, the index on the right" width="900">
</p>

## What it is

The site is one static page with no build step and no framework. The index lists the published projects; each one opens below its own line, with its own clean URL. More projects will be added as they are published. The page title stays **EYVER GOMEZ** everywhere; only the URL changes.

| Section | Route |
| :-- | :-- |
| Monad | [`/p/monad`](https://eyver.top/p/monad/) |
| Talktype | [`/p/talktype`](https://eyver.top/p/talktype/) |
| Checkout | [`/p/checkout`](https://eyver.top/p/checkout/) |
| Keepit | [`/p/keepit`](https://eyver.top/p/keepit/) |
| Voice Studio | [`/p/voice-studio`](https://eyver.top/p/voice-studio/) |
| Offtune | [`/p/offtune`](https://eyver.top/p/offtune/) |
| Apple Rebuild | [`/p/apple-rebuild`](https://eyver.top/p/apple-rebuild/) |
| FaceGate | [`/p/facegate`](https://eyver.top/p/facegate/) |
| Editstyles | [`/p/editstyles`](https://eyver.top/p/editstyles/) |
| Telstar | [`/p/telstar`](https://eyver.top/p/telstar/) |
| Datini | [`/p/datini`](https://eyver.top/p/datini/) |
| Rialto | [`/p/rialto`](https://eyver.top/p/rialto/) |
| Skillset | [`/p/skillset`](https://eyver.top/p/skillset/) |
| Sereno | [`/p/sereno`](https://eyver.top/p/sereno/) |
| Bonpland | [`/p/bonpland`](https://eyver.top/p/bonpland/) |
| Fanlou | [`/p/fanlou`](https://eyver.top/p/fanlou/) |
| Profile | [`/about`](https://eyver.top/about) |
| Archive | [`/certificates`](https://eyver.top/certificates) |
| Contact | [`/contact`](https://eyver.top/contact) |

## Work

**[Monad](https://monad.lat).** An installable web app for strength coaches and their athletes: programming, competitions, nutrition and billing on the coach side, set and meal logging on the athlete side, offline.

**[Talktype](https://eyver.top/talktype/).** Local voice dictation for Windows, in Rust: press a key, speak, and the text lands wherever the cursor is, with no account or server.

**[Checkout](https://eyver.top/checkout/).** The till for a neighbourhood shop, on a phone: scan, charge, check that the transfer arrived and close the day, even offline.

**[Keepit](https://eyver.top/keepit/).** A Chrome extension that saves the video, the photo or the whole page you have open, in the original files and ordered by views, likes or date.

**[Voice Studio](https://voicestudioes.web.app/).** A voice studio that works like a chat: write the script, pick an ElevenLabs voice or one cloned in the browser, and keep every take with its subtitles.

**[Offtune](https://offtunefm.web.app/).** A web player that keeps the music on your computer and plays it offline, with synced lyrics and mixes by genre and mood.

**[Apple Rebuild](https://apple-rebuild.eyverop.workers.dev/).** An unofficial study of apple.com rebuilt from scratch in React and TypeScript: 22 pages with scroll-driven scenes. Access by request; not affiliated with Apple.

**[FaceGate](https://eyver.top/facegate/).** Face access control for a gym turnstile: it recognizes each member, checks that a live person is there and opens only when the plan is paid.

**[Editstyles](https://eyver.top/editstyles/).** A catalogue of 80 video editing styles with a moving sample for each one: filter by type and feeling, copy one as a prompt or blend three.

**[Telstar](https://eyver.top/telstar/).** A Google Colab GPU for every Claude Code project, installed with one line: Claude sends the heavy work there, and a 10-second video comes back in 27 seconds with the machine already on.

**[Datini](https://datini.eyverop.workers.dev/).** A browser tool that turns bank statement PDFs into Excel and checks them to the cent: when the balance does not add up, it points to the row and suggests the fix. The file never leaves the computer.

**[Rialto](https://rialto.eyverop.workers.dev/).** For stores that ship cash on delivery in Colombia: it estimates which orders may come back, shows what each return costs and says whether to ship, confirm or ask for a deposit.

**[Skillset](https://eyver.top/p/skillset/).** The 15 Claude Code skills used to make these projects: 47 interface styles, videos drawn in HTML, voice and sound, animation, security and releases. The repository is private.

**[Sereno](https://serenoya.web.app/).** The night at a sports venue seen from above: live 3D courts coloured by state, bookings, bills, waitlist and till, with a side for players to book in their area.

**[Bonpland](https://github.com/eyverop/bonpland).** One line in the terminal gives Ubuntu the look of macOS 27 Golden Gate: theme, Liquid Glass, dock, a notes app and a photo editor with local AI, with a copy of the old settings to go back. Tested on five Ubuntu versions.

**[Fanlou](https://fanlou.web.app).** A restaurant point of sale: floor, kitchen, bar, till and deliveries on one live order, with a QR menu on each table and a full demo that needs no account.

<p align="center">
  <img src="./assets/screenshots/work.png" alt="Monad open below its line in the index" width="900">
</p>

## Design

Inter Medium at one size, black on white, a grey for secondary text and one blue accent, `#1F1FFF`, for links and the open entry. Two equal columns with a 12 px gutter, like a folded sheet. No cards, shadows or icons; motion only to open and close an entry.

<p align="center">
  <img src="./assets/screenshots/contact.png" alt="Contact section open in the index" width="900">
</p>

## Tech stack

| Layer | Choice |
| --- | --- |
| Page | HTML, CSS and JavaScript in one `index.html`, no build |
| Routes | a copy of `index.html` in each route folder, plus `404.html` |
| Contact | Formspree form with inline status |
| Hosting | GitHub Pages from `main` |

## Run it locally

On Windows, double-click **`start.bat`**: it serves the folder at `http://127.0.0.1:5500/` and opens the browser, using Python if installed and Node.js otherwise.

```sh
git clone https://github.com/eyverop/eyverop.github.io.git
cd eyverop.github.io
python -m http.server 5500
```

After editing `index.html`, copy it to every route folder so each clean URL serves the same page.

## Deployment

GitHub Pages publishes `main`; every push updates [eyver.top](https://eyver.top/).

## Credits

Made by **eyverop** ([@eyverop](https://github.com/eyverop)). The Monad films use sample data.

## Brand

<p align="center">
  <img src="./marca/imagenes/marca-en.png" alt="Brand guidelines: cover and colour" width="900">
</p>

<p align="center">
  <a href="./marca/manual/manual-en.pdf"><b>Brand guidelines (PDF)</b></a> · <a href="./marca/logo">Wordmark and portrait</a> · <a href="./marca/tokens.css">Tokens</a>
</p>
