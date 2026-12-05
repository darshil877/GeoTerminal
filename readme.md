# GeoTerminal

**Maritime chokepoint and trade dependence dashboard**

Live site: https://geoterminal.webcraftstudio.workers.dev

GeoTerminal shows who a country buys important goods from, how concentrated those suppliers are, and which sea passages the supply may depend on. It is a learning and early research tool.

> **Please note:** trade values are historical (2022 to 2024), shipping routes are modelled estimates, and the composite risk score is experimental. Do not use this site alone for business, investment or shipping decisions.

---

## Contents

- [What it answers](#what-it-answers)
- [Features](#features)
- [Coverage](#coverage)
- [Data sources](#data-sources)
- [How the numbers are calculated](#how-the-numbers-are-calculated)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Run it locally](#run-it-locally)
- [API](#api)
- [Deploy to Cloudflare](#deploy-to-cloudflare)
- [Tests and checks](#tests-and-checks)
- [Troubleshooting](#troubleshooting)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)

## What it answers

1. How much of a product did a country import?
2. Who supplied it?
3. Did the country depend heavily on a few suppliers?
4. Which sea passages might that supply use, and how has traffic there changed?

A **chokepoint** is a narrow or important sea passage, such as the Suez Canal or the Strait of Hormuz.

## Features

- World map with trade arcs from exporters to the importer
- Importer ranking by supplier concentration
- Total imports, HHI, import-to-GDP and an experimental composite score
- Route coverage: mapped, alternative, unknown and undisclosed shares
- Traffic cards for 28 chokepoints
- Importer, commodity and year filters saved in the URL
- Methodology and Sources panel, plus a Terms Explained glossary
- Clear labels for confidential or missing data

## Coverage

**15 importers:** Australia, Brazil, China, France, Germany, India, Indonesia, Japan, Netherlands, Saudi Arabia, Singapore, South Korea, United Arab Emirates, United Kingdom, United States.

Suppliers are not limited to this list.

**8 products:**

| HS code | Product |
| --- | --- |
| 270900 | Crude petroleum oil |
| 271019 | Refined petroleum products (a group within HS 2710) |
| 271111 | Liquefied natural gas |
| 854231 | Processor chips |
| 854232 | Memory chips |
| 284690 | Rare-earth compounds |
| 260300 | Copper ores and concentrates |
| 100199 | Wheat (excluding durum and seed wheat) |

**Trade years:** 2022 to 2024. Not every country, product and year has data.

**Shipping data:** up to 29 November 2026 in the current snapshot. It does not update automatically.

## Data sources

| Source | Used for |
| --- | --- |
| [UN Comtrade](https://comtradeplus.un.org/) | Annual bilateral imports |
| [World Bank](https://data.worldbank.org/) | GDP in current US dollars (`NY.GDP.MKTP.CD`) |
| [IMF PortWatch](https://portwatch.imf.org/) | Estimated daily chokepoint transits |
| OpenStreetMap and CARTO | Background map |

Each provider has its own terms of use and attribution rules. Check them before reusing or republishing data.

## How the numbers are calculated

**Total imports:** the Comtrade "World" total for that importer, product and year.

**Named coverage:** value with a named supplier ÷ total imports. The rest is shown as undisclosed or unspecified.

**HHI (supplier concentration):** the sum of each named supplier's squared percentage share, from 0 to 10,000. Higher means more concentrated. It is shown as unavailable when named coverage is below 95%.

**Import-to-GDP:** import value ÷ GDP of the same year × 100.

**Chokepoint change:** average daily transits in the latest 7 days of data, compared with the average from 1 January to 30 November 2023.

| Label | Change in transits |
| --- | --- |
| Severe drop | Down 35% or more |
| Elevated | Down 10% to 35% |
| Normal | Otherwise |

**Composite risk (experimental), 0 to 100:**

```text
100 × (0.50 × min(HHI / 10000, 1)
     + 0.25 × min(ImportToGDP% / 5, 1)
     + 0.25 × ChokepointExposedShare)
```

The weights are a design choice, not an official standard. The route exposure input is still under review.

**Routes:** trade data does not say which route cargo took. Routes are assigned by an editable mapping and labelled as Mapped, Alternative routes or Unknown. Unknown does not mean no risk.

## Tech stack

| Part | Tools |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS v4, Lucide icons |
| Map | MapLibre GL, Deck.gl |
| Backend | Cloudflare Workers with static assets |
| Database | Cloudflare D1 |
| Validation | Zod |
| Data pipeline | Python, pandas, requests |
| Testing and quality | pytest, TypeScript compiler, oxlint |

## Architecture

```text
UN Comtrade + World Bank + IMF PortWatch
                  |
        Python pipeline (clean, calculate)
                  |
           SQL batch files
                  |
           Cloudflare D1
                  |
     Cloudflare Worker (/api/*, read-only)
                  |
        React dashboard (browser)
```

The project is a single-page application: `frontend/index.html` is the one HTML entry file, and React draws the screens inside it.

## Project structure

```text
GeoTerminal/
├── frontend/
│   ├── index.html
│   ├── wrangler.jsonc        # Cloudflare and D1 settings
│   ├── vite.config.js
│   ├── migrations/           # Database tables
│   ├── worker/index.ts       # API
│   └── src/
│       ├── App.tsx
│       ├── Glossary.tsx
│       ├── components/
│       ├── hooks/
│       └── types/
└── pipeline/
    ├── config.py             # Countries, products, years
    ├── fetch_trade_data.py   # Downloads and processes data
    ├── metrics.py            # Calculations
    ├── export_d1_sql.py      # Creates database load files
    └── tests/
```

## Run it locally

Commands are for Windows PowerShell. You need Git, Node.js, Python 3.11 and a free [UN Comtrade API key](https://comtradedeveloper.un.org/).

**1. Install the website packages.** Start in the project folder.

```powershell
cd frontend
npm install
```

This downloads the code libraries the website needs.

**2. Set up Python.**

```powershell
cd ..\pipeline
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
```

This creates a private Python environment and installs the pipeline's libraries.

**3. Add your key.**

```powershell
notepad .env
```

Add this line and save:

```text
COMTRADE_API_KEY=your_key_here
```

Never commit this file.

**4. Download the data and create database files.**

```powershell
.\venv\Scripts\python.exe fetch_trade_data.py --full
.\venv\Scripts\python.exe export_d1_sql.py --target local --full-seed --batch-size 5000 --sql-dir output\local_sql
```

The first command fetches and processes data. The second writes SQL files for the local database.

**5. Create and fill the local database.**

```powershell
cd ..\frontend
npx wrangler d1 migrations apply DB --local
Get-ChildItem ..\pipeline\output\local_sql\*.sql | Sort-Object Name | ForEach-Object { npx wrangler d1 execute DB --local --file $_.FullName }
```

The first line moves to the website folder, the second creates the tables, and the third loads each file in order.

**6. Start the site.**

```powershell
npm run dev
```

Open the address shown in the terminal. Press `Ctrl+C` to stop.

## API

All endpoints are read-only (`GET` and `HEAD`).

| Endpoint | Returns |
| --- | --- |
| `/api/meta` | Data dates, sources and notes |
| `/api/countries` | Countries and coordinates |
| `/api/commodities` | Products |
| `/api/metrics` | Imports, HHI, ratios and status |
| `/api/flows` | Supplier-to-importer flows |
| `/api/chokepoints` | Traffic and change by chokepoint |

Examples:

```text
/api/countries?reporters_only=true
/api/flows?commodity=270900&importer=IND&year=2024&limit=3
/api/chokepoints?portid=chokepoint6&days=7
```

## Deploy to Cloudflare

For your own copy, use your own database.

```powershell
cd frontend
npx wrangler login
npx wrangler d1 create geoterminal
```

These sign you in and create a database. Put the new `database_id` into `wrangler.jsonc` and keep the binding name `DB`. Then:

```powershell
npx wrangler d1 migrations apply DB --remote
cd ..\pipeline
.\venv\Scripts\python.exe export_d1_sql.py --target remote --full-seed --batch-size 5000 --sql-dir output\remote_sql
cd ..\frontend
Get-ChildItem ..\pipeline\output\remote_sql\*.sql | Sort-Object Name | ForEach-Object { npx wrangler d1 execute DB --remote --file $_.FullName }
npm run build
npx wrangler deploy
```

In order: create online tables, prepare the data, load it, build the site and publish it. If any file fails to load, stop and fix it before continuing.

A full load is about 64,000 row writes. The D1 free plan allows 100,000 per day, so do not repeat a full load on the same day.

## Tests and checks

```powershell
cd frontend
npm run lint
npx tsc --noEmit
npm run build
cd ..\pipeline
.\venv\Scripts\python.exe -m pytest
```

These check code style, types, the production build and the calculations.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Blank page | Press F12 and read the Console. MapLibre v6 needs named imports and `setWorkerUrl` |
| "Another Vite dev process" | Stop the earlier terminal running the site |
| API errors locally | The local database may be empty. Repeat steps 4 and 5 |
| API errors after deploy | In the deploy output, `env.DB` must show your real database ID |
| Comtrade key error | Check that `pipeline/.env` exists and is spelled correctly |

## Known limitations

- Not a live ship tracker, and trade values are not current flows
- Routes are assumptions, not observed voyages
- Some suppliers are confidential or unspecified
- Ship-tracking estimates can be affected by signal jamming or vessels switching trackers off
- The composite score has not been validated
- The "D1 LIVE API" label refers to the database connection, not live trade data

## Roadmap

- Review the composite score and route exposure
- Improve route assumptions with published sources
- Verify more results against original data
- Automate data refresh
- Add more countries, products and comparisons
- Improve the phone layout

## Author

Built by Darshil Singh, WebCraft Studio, with help from AI tools including Antigravity and Claude.