<div align="center">

  # LeetPrep — Ace Your Coding Interviews

  <p align="center">
    <strong>Company-Wise LeetCode Questions · Blind 75 · Blind 150 · Blind 300 · Progress Tracker</strong>
  </p>

  <p align="center">
    <a href="https://hopefuel.vercel.app">🌐 Live App</a>
    ·
    <a href="#features">Features</a>
    ·
    <a href="#getting-started-development">Getting Started</a>
    ·
    <a href="#self-hosting-with-docker">Self-hosting with Docker</a>
    ·
    <a href="https://github.com/anshull-saxena/LeetPrep/releases">Changelog</a>
  </p>

  [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
  [![Next.js](https://img.shields.io/badge/Built%20with-Next.js%2016-black)](https://nextjs.org/)
  [![Supabase](https://img.shields.io/badge/Storage-Supabase-3ECF8E)](https://supabase.com/)
  [![Firebase](https://img.shields.io/badge/Auth-Firebase-FFCA28)](https://firebase.google.com/)

  ---

  **LeetPrep** is a free, open-source LeetCode practice platform that helps software engineers prepare for technical interviews at top tech companies. Practice **company-wise LeetCode questions** organized by frequency and difficulty, or follow curated **Blind 75**, **Blind 150**, and **Blind 300** study paths. Track your progress across devices with **Google Sign-In** and **Supabase cloud sync**, or [self-host it with Docker](#self-hosting-with-docker) with no account and all data in one SQLite file.

  Ideal for **FAANG interview preparation**, **DSA practice**, and **coding interview prep**.

</div>

---

## Table of Contents

- [Features](#features)
- [Why LeetPrep?](#why-leetprep)
- [Live Demo](#live-demo)
- [Tech Stack](#tech-stack)
- [SEO & Google Discovery](#seo--google-discovery)
- [Local Mode vs Vercel Mode](#local-mode-vs-vercel-mode)
- [Getting Started (Development)](#getting-started-development)
- [Environment Variables](#environment-variables)
- [Firebase Authentication Setup](#firebase-authentication-setup)
- [Supabase Progress Sync Setup](#supabase-progress-sync-setup)
- [Vercel Deployment](#vercel-deployment)
- [Self-hosting with Docker](#self-hosting-with-docker)
  - [Run Python and other languages (optional)](#run-python-and-other-languages-optional)
- [Changelog](#changelog)
- [License](#license)

---

## Features

### Company-Wise LeetCode Practice

Practice **LeetCode interview questions** from **100+ companies** including **Google**, **Amazon**, **Microsoft**, **Meta (Facebook)**, **Apple**, **Netflix**, and more. Each question is tagged with:

- **Frequency data** — see how often each problem appears at a specific company
- **Difficulty levels** — filter by Easy, Medium, or Hard
- **Time filters** — view questions asked in the last 6 months, 1 year, or 2 years
- **LeetCode ID search** — look up any problem to find which companies ask it
- **Analysis dashboard** — track your solving trends, weekly stats, and peak productivity hours

### Blind 75 / Blind 150 / Blind 300 Study Paths

Master the most commonly asked **LeetCode interview problems** with curated study paths:

| Path | Problems | Description |
|------|----------|-------------|
| **Blind 75** | 75 problems | The essential curated list for coding interview prep |
| **Blind 150** | 150 problems | Extended coverage of patterns and edge cases |
| **Blind 300** | 300 problems | Comprehensive preparation for top-tier tech interviews |

Each path includes:
- **Difficulty & topic filters** — focus on your weak areas
- **Search** — find problems by title
- **LeetCode + NeetCode links** — solve and watch explanations
- **Progress bar** — track completion percentage

### Code Editor

- **Monaco editor** with per-problem starter code and autosave
- **JavaScript and TypeScript run in your browser**, in a sandboxed iframe with a timeout (TypeScript types are stripped first; there is no type-checking)
- **Python, Java, C++, Go, Rust and Ruby** run on an optional [Piston](https://github.com/engineer-man/piston) code runner; without one they say the runner is not configured. See [Run Python and other languages](#run-python-and-other-languages-optional).

### Progress Sync

How progress and saved code are stored depends on the [mode](#local-mode-vs-vercel-mode):

- **Vercel mode** — progress is saved in the browser immediately; sign in with Google and it is merged with your account in **Supabase**, so it follows you across devices. Signing out clears the account's data from that browser.
- **Local mode** — no sign-in; everything lives in one **SQLite** file on the server. Progress and code a browser already had in `localStorage` are imported once.
- **Reset anytime** — clear all progress from the sidebar

### Authentication (Vercel mode)

- **Google Sign-In** via Firebase Authentication
- Automatic pop-up to redirect fallback
- Sync status indicator (Cloud / Syncing / Offline)

---

## Why LeetPrep?

There are many LeetCode practice tools, but **LeetPrep** stands out:

1. **Company frequency data** — know exactly what each company asks, not just a generic problem list
2. **Dual mode** — practice by company OR follow structured Blind paths
3. **Free & open source** — no paywalls, no subscriptions
4. **Cross-device sync** — sign in on any device, pick up where you left off
5. **Modern UI** — fast, responsive, dark-mode first

Whether you're preparing for **Google interviews**, **Amazon SDE roles**, **Meta coding rounds**, or **general FAANG interview prep**, LeetPrep gives you the tools to practice efficiently.

---

## Live Demo

Visit the live application: **[https://hopefuel.vercel.app](https://hopefuel.vercel.app)**

---

## Tech Stack

| Technology | Version | Purpose |
|------------|---------|---------|
| [Next.js](https://nextjs.org/) (App Router) | 16.0 | React framework |
| [React](https://react.dev/) | 19.2 | UI |
| [TypeScript](https://www.typescriptlang.org/) | 5.9 | Type safety |
| [Tailwind CSS](https://tailwindcss.com/) | 4.1 | Styling |
| [Firebase](https://firebase.google.com/) (Auth) | 12.9 | Google Sign-In (Vercel mode) |
| [Supabase](https://supabase.com/) (`@supabase/supabase-js`) | 2.105 | Progress persistence (Vercel mode) |
| [SQLite](https://sqlite.org/) via [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) | 13.2 | Progress persistence and problem cache (local mode) |
| [Monaco Editor](https://github.com/suren-atoyan/monaco-react) (`@monaco-editor/react`) | 4.7 | Code editor |
| [Sucrase](https://github.com/alangpierce/sucrase) | 3.35 | TypeScript → JavaScript in the browser |
| [Piston](https://github.com/engineer-man/piston) | — | Optional runner for non-JS languages |
| [Vitest](https://vitest.dev/) | 5.1 | Tests |
| [Vercel](https://vercel.com/) | — | Hosting & deployment (Vercel mode) |

---

## SEO & Google Discovery

LeetPrep is optimized for search engines and social sharing:

- **Sitemap**: [`/sitemap.xml`](https://hopefuel.vercel.app/sitemap.xml) — indexed by Google
- **Robots.txt**: [`/robots.txt`](https://hopefuel.vercel.app/robots.txt) — crawl instructions
- **Open Graph tags** — rich previews on Twitter, LinkedIn, Slack
- **JSON-LD structured data** — WebApplication schema for search engines
- **Google Search Console** — monitoring and indexing
- **Semantic HTML** — accessible and crawler-friendly

---

## Local Mode vs Vercel Mode

One build runs in either mode. The server reads `LEETPREP_MODE` at runtime (it is
not baked into the build); any value other than `local` or `vercel` stops the server at startup.

| | **Vercel mode** (`LEETPREP_MODE=vercel`, the default) | **Local mode** (`LEETPREP_MODE=local`) |
|---|---|---|
| Who it's for | A hosted, multi-user deploy (e.g. on Vercel) | Just you: self-hosting, or development without any accounts |
| Sign-in | Google Sign-In via Firebase | None; Firebase is never loaded |
| Storage | Supabase, reached only from the server | One SQLite file (`data/leetprep.db` by default) |
| Needs | A Firebase and a Supabase project | Nothing external |

**Pick local mode** to run LeetPrep for yourself, or to work on the app without setting
up Firebase and Supabase. The [Docker setup](#self-hosting-with-docker) always runs in
local mode. **Pick Vercel mode** for a public deploy where each visitor signs in with
their own account; it needs the [Firebase](#firebase-authentication-setup) and
[Supabase](#supabase-progress-sync-setup) setup below.

---

## Getting Started (Development)

To just run LeetPrep for yourself, [Docker](#self-hosting-with-docker) is simpler.

### Prerequisites

- **Node.js 22.22.2+ or 24.15+** (26+ also works) and npm. `better-sqlite3` needs
  Node 22; the test tools (Vitest, jsdom) need these minor versions.
- **Build tools for `better-sqlite3`** (the SQLite driver used in local mode), even
  where nothing gets compiled. npm runs `node-gyp` when it installs the package, and
  node-gyp needs these tools every time. On Linux, macOS and Windows (x64/arm64) the
  package ships a prebuilt binary, so that run compiles nothing; on other platforms it
  compiles SQLite from source. Without the tools, `npm ci` fails with
  `gyp ERR! ... not found: make`.
  - Debian/Ubuntu: `sudo apt install python3 make g++` (the Docker image installs the same)
  - macOS: Xcode Command Line Tools (`xcode-select --install`)
  - Windows: Python 3 and Visual Studio Build Tools with the "Desktop development with C++" workload
- Vercel mode only: a [Firebase](#firebase-authentication-setup) project and a
  [Supabase](#supabase-progress-sync-setup) project

### Install

```bash
git clone https://github.com/CrimsonCowLabs/LeetPrep.git
cd LeetPrep
npm ci
```

### Configure

```bash
cp .env.example .env.local
```

- **Local mode:** uncomment `LEETPREP_MODE=local` in `.env.local`. The placeholder
  Firebase and Supabase values can stay; local mode never reads them. The SQLite
  database (`data/leetprep.db`, git-ignored) is created and migrated on first start.
- **Vercel mode:** replace the placeholders with your Firebase and Supabase values (see
  [Environment Variables](#environment-variables)).

### Start the dev server

```bash
npm run dev
# Open http://localhost:3000
```

The server logs `LeetPrep running in local mode` (or `vercel mode`) on start.
JavaScript and TypeScript run with no further setup; for the other languages, see
[Run Python and other languages](#run-python-and-other-languages-optional), or point
`PISTON_URL` at a Piston you run yourself.

### Test and build

```bash
npm test           # Vitest, all suites; needs no Firebase, Supabase or Piston
npx tsc --noEmit   # type-check
npm run build      # production build
npm start          # serve the production build
```

`npm run lint` doesn't work yet: ESLint isn't installed (see
[#16](https://github.com/CrimsonCowLabs/LeetPrep/issues/16)).

---

## Environment Variables

Every variable is listed, with comments, in [`.env.example`](./.env.example). Copy it
to `.env.local` for development, or set them in your host's settings. `NEXT_PUBLIC_*`
values are inlined into the browser bundle at build time, so rebuild after changing
them; the others are read by the server at runtime and never reach the browser.

| Variable | Mode | Required | Purpose |
|----------|------|----------|---------|
| `LEETPREP_MODE` | both | no (default `vercel`) | `vercel` or `local`; see [modes](#local-mode-vs-vercel-mode) |
| `LEETPREP_DB_PATH` | local | no (default `data/leetprep.db`) | SQLite file, relative to the working directory; created on first start |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | vercel | yes | Firebase web app config (Firebase Console → Project Settings → General → Your apps) |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | vercel | yes | Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | vercel | yes | Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | vercel | yes | Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | vercel | yes | Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | vercel | yes | Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | vercel | no | Firebase web app config (Analytics) |
| `FIREBASE_PROJECT_ID` | vercel | no (falls back to `NEXT_PUBLIC_FIREBASE_PROJECT_ID`) | Project the server checks Firebase ID tokens against |
| `SUPABASE_URL` | vercel | yes | Supabase project URL (the older name `NEXT_PUBLIC_SUPABASE_URL` is still accepted) |
| `SUPABASE_SERVICE_ROLE_KEY` | vercel | yes | Service-role key. Secret: never prefix it with `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_SITE_URL` | both | no (default `https://hopefuel.vercel.app`) | Canonical URL for metadata, sitemap and robots.txt |
| `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | both | no | Google Search Console verification code |
| `PISTON_URL` | both | no | Piston execute endpoint, e.g. `http://localhost:2000/api/v2/execute`. Unset: languages other than JavaScript/TypeScript say "runner not configured". In vercel mode `/api/run` only serves signed-in users |
| `PISTON_OPTIONAL` | both | no | `1`: a `PISTON_URL` host name that doesn't resolve means "not configured" rather than "not reachable" (Docker sets it) |

---

## Firebase Authentication Setup

Enable **Google Sign-In** on your LeetCode practice platform:

1. Go to [Firebase Console](https://console.firebase.google.com/) → **Authentication** → **Sign-in method**
2. Enable **Google** provider
3. Add authorized domains:
   - `localhost` (development)
   - `hopefuel.vercel.app` (production)
   - Any custom domain
4. Configure **OAuth consent screen** in [Google Cloud Console](https://console.cloud.google.com/) if needed

---

## Supabase Progress Sync Setup

1. Create a project at [supabase.com](https://supabase.com)
2. Go to **Project Settings** → **API** — copy the URL and the **service_role** key into `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server-side env vars; never `NEXT_PUBLIC_`)
3. Open **SQL Editor** and run the schema from `supabase/schema.sql`
   - Upgrading a project set up from an older schema? Run `supabase/migrations/20261203000000_server_side_access.sql` instead, before deploying.

The browser never talks to Supabase. It sends the signed-in user's Firebase ID token to
`/api/progress` and `/api/code`; the server verifies it against Google's public keys,
takes the user ID from the token and reads/writes Supabase with the service-role key.
The schema grants nothing to `anon`/`authenticated` and keeps RLS enabled with no policies.

---

## Vercel Deployment

1. Push to GitHub
2. Import repo in [Vercel](https://vercel.com/)
3. Add the Vercel-mode [environment variables](#environment-variables) in **Project Settings** → **Environment Variables** (leave `LEETPREP_MODE` unset or set it to `vercel`: local mode's SQLite file wouldn't persist on Vercel)
4. Deploy — Vercel auto-detects Next.js

---

## Self-hosting with Docker

Runs LeetPrep in **[local mode](#local-mode-vs-vercel-mode)**: no sign-in, no Firebase or Supabase, and all progress,
saved code and cached problem descriptions in one SQLite file, `./data/leetprep.db`.
You only need Docker with Compose; no `.env.local` is required.

### Run

```bash
git clone https://github.com/CrimsonCowLabs/LeetPrep.git
cd LeetPrep
docker compose up -d --build
# Open http://127.0.0.1:3000
```

The container listens on the host's loopback interface only (`127.0.0.1:3000`), so it
isn't reachable from other machines until you expose it. It restarts automatically
(`restart: unless-stopped`), and `./data` is created on first start. Your data survives
`docker compose down` / `up` and rebuilds; deleting `./data` deletes it.
The container runs as uid 1000 and, on start, makes `./data` and its files owned by
that uid.

### Run Python and other languages (optional)

JavaScript and TypeScript always run in your browser. Python, Java, C++, Go, Rust and
Ruby run on a [Piston](https://github.com/engineer-man/piston) container that the
`runner` profile adds:

```bash
docker compose --profile runner up -d --build
```

- **Piston needs an x86_64 (amd64) Linux host** with cgroup v2 (any current distro).
  Its image and language packages are amd64-only, so this doesn't work on ARM
  machines such as Apple Silicon Macs or a Raspberry Pi. The container runs
  `privileged`, which Piston's sandbox (isolate) requires.
- Each `up` with the profile also starts a one-off `piston-packages` container that
  installs Python into the `piston-packages` volume (the first time it downloads for a
  few minutes; later it finds Python already installed). Follow it with
  `docker compose logs -f piston-packages`; until it finishes, Python runs report that
  the runtime is unknown.
- More languages: set `PISTON_PACKAGES` when you start it, e.g.
  `PISTON_PACKAGES="python=3.12.0 java=15.0.2 gcc=10.2.0 go=1.16.2 rust=1.68.2 ruby=3.0.1" docker compose --profile runner up -d`
  (`gcc` provides C++). To list what Piston offers:
  `docker compose --profile runner run --rm piston-packages curl -s http://piston:2000/api/v2/packages`.
- Piston isn't published on the host; only the app talks to it. A run may take
  3 seconds (plus up to 10 for compiling) before it is stopped.
- Without the profile (`docker compose up -d`) those languages say the code runner is
  **not configured**, and only JavaScript/TypeScript run. With the profile on and the
  `piston` container running but not answering (e.g. still starting) they say it is
  **not reachable**. A stopped or restart-looping `piston` container (e.g. on ARM) has
  no host name on the network, so that also reads as not configured: check
  `docker compose --profile runner ps` and `docker compose logs piston`.
  `docker compose --profile runner down` stops everything, Piston included.

### Expose it on your tailnet

```bash
tailscale serve --bg --https=8443 http://127.0.0.1:3000
```

LeetPrep is then at `https://<machine>.<tailnet>.ts.net:8443`, for devices on your
tailnet only. Port 8443 leaves any existing `tailscale serve` on `:443` alone.
`tailscale serve status` shows what is served; `tailscale serve --https=8443 off` stops it.

### Back up

```bash
docker compose exec -u node leetprep node -e "new (require('better-sqlite3'))('/app/data/leetprep.db').backup('/app/data/leetprep-backup.db').then(() => console.log('saved data/leetprep-backup.db'))"
```

This takes a consistent copy while the app is running and leaves it at
`./data/leetprep-backup.db`; copy it somewhere off this machine to keep it safe. To restore, stop the app (`docker compose down`), replace
`./data/leetprep.db` with the backup, delete any `leetprep.db-wal` / `leetprep.db-shm`
next to it, and start again.

### Update

```bash
git pull && docker compose up -d --build
```

Database migrations run automatically on startup.

---

## Changelog

### Unreleased
- **Next.js 16** and React 19.2
- **Local mode** (`LEETPREP_MODE=local`): self-hosted with no sign-in; progress, saved code and cached problem descriptions are kept in SQLite
- **Docker** image and Compose file for self-hosting in local mode
- **Server-side storage** in Vercel mode: the browser no longer talks to Supabase; the server verifies Firebase ID tokens
- **Code runner**: JavaScript/TypeScript run in a sandboxed iframe (TypeScript transpiled in the browser); other languages via an optional Piston service
- "Problem not found" for unknown problems; signing out clears the account's data from the browser

### v2.0.0
- **Blind 75 / 150 / 300** path modes
- **Supabase** cloud progress sync
- **Reset progress** option
- **Switch mode** between company-wise and blind paths
- **SEO optimization** — sitemap, robots.txt, JSON-LD, OG tags

### v1.0.0
- Company-wise question browser with frequency data
- Google Sign-In via Firebase
- Difficulty and time filters
- Analysis dashboard with solving trends

---

## License

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Licensed under the MIT License — see [LICENSE](./LICENSE) for details.

---

<div align="center">
  <sub>Built with ❤️ for the coding interview community. If you find this useful, ⭐ the repo!</sub>
</div>
