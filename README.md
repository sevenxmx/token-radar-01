# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/sevenxmx/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/sevenxmx/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads a sealed DefiLlama snapshot of 758 protocols, ranks the pre-token ones by an implied value worked out from TVL, 7-day growth, age with no token and a stated category prior, and shows a reader how to farm each one.

## The model (radar-2)

```
implied = TVL × 0.20 × growth × maturity × category
```

- **base** — TVL × 0.20. The model's one big guess. The dashboard shows
  the market's own median multiple for issued tokens in the same
  snapshot, so the reader can see 0.20 sits below it on purpose.
- **growth** — 7-day TVL change clamped to −80%..+150%; upside counted
  at 0.6, downside at 0.35.
- **maturity** — 0.5 for a brand-new listing, 1.0 after four years with
  no token; unknown age counts as one year.
- **category** — a stated prior (lending 1.15, exchanges 1.10, bridges
  0.70, liquid staking 0.75, …). No protocol name is ever special-cased.

Coverage: all 40 watchlist protocols, plus the largest pre-token
protocols below the $50M floor — 226 rows in all. Issued-token protocols
are shown apart, at the market's own value, never a modelled one.

## What the dashboard has

- The ranked board (search, category/chain filters, four sorts).
- A detail view per protocol: the model's breakdown, one sentence on
  why it ranks where it does, and a 6-step farm plan with a cost and a
  time on every step.
- A "five worth watching" summary, a fastest-risers strip, and an
  issued-token comparison table (market cap per $1 of TVL).
- Deep links: `#detail=<slug>`, `#cat=<category>`, `#tab=live`.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22, standard library only, no network. Two runs write the same
bytes. `board.json`, `data.js`, `dashboard/`, `screenshots/` and
`dossier.json` land in the output directory.

---

<sub>Entered on [make.fun](https://make.fun/?ref=e7t19pcj&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
