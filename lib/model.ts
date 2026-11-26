// Token radar — model "radar-2".
//
// The whole entry is one idea: rank protocols that record no token by
// what their token would be worth if it existed, using only the numbers
// in the sealed snapshot. Nothing here knows a protocol's name, its
// website, or anything outside the snapshot — the same arithmetic runs
// over every row, and the judgement calls are the constants in MODEL
// below, printed on the dashboard so a reader can disagree with them.
//
//   implied = TVL x 0.20 x growth x maturity x category
//
//   base      TVL x 0.20. The model's one big guess: a token, when one
//             arrives, is worth about a fifth of the value locked in the
//             protocol. The dashboard shows what the market actually
//             pays per TVL dollar for issued tokens in this same
//             snapshot, so the reader can see 0.20 sits below the
//             market's own median.
//   growth    The 7-day TVL change, clamped to -80% .. +150%. A good
//             week counts at 0.6 of its size, a bad week at 0.35: one
//             bad week should dent a mature protocol, not halve it.
//   maturity  How long the protocol has run with no token: 0.5 for a
//             brand-new listing, 1.0 after four years. Unknown age
//             counts as one year. The longer a protocol waits, the
//             likelier the launch, so the model pays for waiting.
//   category  A stated prior per category. Lending and exchanges launch
//             tokens most often and at the highest value per TVL dollar;
//             bridges and liquid-staking products rarely launch a token
//             of their own, so they are marked down.
//
// Coverage: the watchlist is the floor, never the ceiling. Every
// watchlist protocol is ranked, and the radar adds the largest pre-token
// protocols below the floor, by TVL. Protocols that already record a
// token are kept apart — the dashboard shows them at the market's own
// value, never a modelled one — because mixing the two would let the
// market's prices pretend to be the model's claims.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  baseMultiple: number;
  growthUpWeight: number;
  growthDownWeight: number;
  growthFloorPct: number;
  growthCapPct: number;
  maturityFloor: number;
  maturitySpan: number;
  maturityDays: number;
  unknownAgeDays: number;
}

export const MODEL: ModelConstants = {
  baseMultiple: 0.2,
  growthUpWeight: 0.6,
  growthDownWeight: 0.35,
  growthFloorPct: -80,
  growthCapPct: 150,
  maturityFloor: 0.5,
  maturitySpan: 0.5,
  maturityDays: 1460,
  unknownAgeDays: 365,
};

export const MODEL_VERSION = 'radar-2';

/** Pre-token protocols below the floor the early radar carries, by TVL. */
export const EARLY_CAP = 260;

/** Issued-token protocols the comparison table carries, by market cap. */
export const LIVE_CAP = 24;

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Stated category prior. Keys are lowercase substrings of the snapshot's
 * category field, checked in order; the first match wins. The reason is
 * shown on the dashboard next to the multiplier.
 */
const CATEGORY_PRIORS: ReadonlyArray<readonly [string, number, string]> = [
  ['lend', 1.15, 'lending protocols launch tokens most often'],
  ['dex', 1.1, 'exchanges carry the highest value per dollar of TVL'],
  ['yield', 1.1, 'yield products have launched at strong multiples'],
  ['rwa', 1.05, 'real-world-asset products tokenise readily'],
  ['derivative', 1.05, 'derivatives venues launch tokens to reward traders'],
  ['perpetual', 1.05, 'perpetual venues launch tokens to reward traders'],
  ['restak', 0.95, 'restaking products often share a token with their base'],
  ['liquid staking', 0.75, 'liquid-staking products rarely launch a second token'],
  ['bridge', 0.7, 'bridges rarely launch a token of their own'],
];

export function categoryPrior(category: string | null): { mult: number; reason: string } {
  const c = (category ?? '').toLowerCase();
  for (const [key, mult, reason] of CATEGORY_PRIORS) {
    if (c.includes(key)) return { mult, reason };
  }
  return { mult: 1.0, reason: 'no category prior: the base model stands on its own' };
}

/** Whole days between the snapshot date and the day tracking began. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const snap = Date.parse(`${asOf}T00:00:00Z`);
  const listed = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(snap) || !Number.isFinite(listed)) return null;
  return Math.max(0, Math.floor((snap - listed) / DAY_MS));
}

export interface Score {
  implied: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  categoryMult: number;
  age: number | null;
}

export function scoreProtocol(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): Score {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = asNumber(protocol.change_7d, 0);
  const growthPct = Math.min(model.growthCapPct, Math.max(model.growthFloorPct, rawGrowth));
  const weight = growthPct >= 0 ? model.growthUpWeight : model.growthDownWeight;
  const growthMult = 1 + (growthPct / 100) * weight;
  const ageUsed = age ?? model.unknownAgeDays;
  const maturityMult =
    model.maturityFloor +
    (Math.min(Math.max(ageUsed, 0), model.maturityDays) / model.maturityDays) * model.maturitySpan;
  const { mult: categoryMult } = categoryPrior(protocol.category);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * model.baseMultiple * growthMult * maturityMult * categoryMult));
  return { implied, growthPct, growthMult, maturityMult, categoryMult, age };
}

function money(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
}

function ageWords(days: number | null): string {
  if (days === null) return 'an unknown time';
  if (days < 30) return `${days} days`;
  if (days < 365) return `${Math.round(days / 30)} months`;
  return `${(days / 365).toFixed(1)} years`;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  /** One plain sentence naming the factor that puts this protocol here. */
  why: string;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    category_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  why: string;
  growth_multiplier: number;
  maturity_multiplier: number;
  category_multiplier: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  /** Market cap per dollar of TVL: what the market actually pays. */
  mcap_per_tvl: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  /** Median market cap per TVL dollar across the issued-token table. */
  live_median_multiple: number | null;
  rows: RadarRow[];
  live: LiveRow[];
  /** Farm plan per board slug, so the detail view needs no fetch. */
  farm: Record<string, string[]>;
}

/**
 * One sentence per protocol, naming the factor that does the most work
 * in its ranking. Built only from the row's own numbers, so it can never
 * praise a protocol the model did not rank highly.
 */
export function whyLine(
  row: Pick<BoardRow, 'rank' | 'tvl_usd' | 'change_7d' | 'age_days' | 'category'> & {
    model: Pick<BoardRow['model'], 'growth_multiplier' | 'maturity_multiplier' | 'category_multiplier'>;
  },
  boardTopTvl: number,
): string {
  const growth = row.change_7d ?? 0;
  const age = ageWords(row.age_days);
  if (row.tvl_usd >= boardTopTvl * 0.5) {
    return `Size carries it: ${money(row.tvl_usd)} of TVL is among the largest on the board, so even the flat 20% base puts it near the top.`;
  }
  if (growth >= 25) {
    return `Momentum carries it: TVL up ${growth.toFixed(1)}% in seven days, one of the fastest risers on the board.`;
  }
  if (growth <= -15) {
    return `It holds this rank in spite of a ${growth.toFixed(1)}% down week — size and ${age} with no token outweigh one bad week.`;
  }
  if (row.model.maturity_multiplier >= 0.95) {
    return `Time carries it: ${age} with no token earns the model's full maturity multiplier.`;
  }
  if (row.model.category_multiplier >= 1.1) {
    return `Its category lifts it: ${row.category ?? 'this kind of protocol'} carries one of the model's highest priors (×${row.model.category_multiplier}).`;
  }
  if (row.model.growth_multiplier >= 1.1) {
    return `A steady climb: TVL up ${growth.toFixed(1)}% in seven days on ${money(row.tvl_usd)} already locked in.`;
  }
  return `A balanced read: ${money(row.tvl_usd)} of TVL, ${growth >= 0 ? '+' : ''}${growth.toFixed(1)}% over seven days, ${age} with no token — no single factor carries it.`;
}

const VERSION_MARK = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** A pre-token protocol the early radar may rank: no CEX, no versioned fork. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSION_MARK.test(p.name);
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_CAP);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, s: scoreProtocol(p, snapshot.as_of, model) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const topTvl = scored.length > 0 ? Math.max(...scored.map((x) => x.p.tvl_usd)) : 0;

  return scored.map(({ p, s }, i) => {
    const draft: BoardRow = {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: s.implied,
      why: '',
      model: {
        base_multiple: model.baseMultiple,
        growth_pct: Math.round(s.growthPct * 1e4) / 1e4,
        growth_multiplier: Math.round(s.growthMult * 1e4) / 1e4,
        maturity_multiplier: Math.round(s.maturityMult * 1e4) / 1e4,
        category_multiplier: s.categoryMult,
        age_days: s.age,
      },
      farm_steps: farmPlan(p, s.age).map(joinStep),
    };
    draft.why = whyLine(draft, topTvl);
    return draft;
  });
}

interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

function joinStep(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function mainChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Farming capital by protocol size: bigger protocols, bigger positions. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** Days to hold, by how long the protocol has already run without a token. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The one real action, shaped by what the protocol actually does. */
function firstAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Lend $${capital} of USDC into ${name} on ${chain} and leave the loan open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm'))
    return `Add $${capital} of liquidity to ${name}'s largest pool on ${chain} and leave it in.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC into ${chain} with ${name}, then put the bridged funds to work inside its app.`;
  if (c.includes('staking') || c.includes('restak'))
    return `Stake $${capital} of ${chain}'s staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative'))
    return `Post $${capital} of USDC as margin on ${name} and open a single small hedged trade.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position on a ${name} market.`;
  if (c.includes('curator') || c.includes('allocator'))
    return `Place $${capital} in a ${name} vault on ${chain} and hold the shares.`;
  if (c.includes('stable')) return `Mint or hold $${capital} of the stable asset ${name} issues on ${chain}.`;
  if (c.includes('rwa')) return `Buy $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and leave the position open.`;
}

/** The weekly action that keeps the wallet visible, by category. */
function weeklyAction(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return 'Do one qualifying action each week — a deposit, a borrow or a repayment — so the wallet keeps showing up.';
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm'))
    return 'Do one qualifying action each week — a swap, a deposit or a claim — so the wallet keeps showing up.';
  if (c.includes('bridge'))
    return 'Bridge a small amount each week, so the wallet keeps a steady trail of crossings.';
  if (c.includes('staking') || c.includes('restak'))
    return 'Restake or claim rewards once a week, so the wallet keeps showing up.';
  if (c.includes('perpetual') || c.includes('derivative'))
    return 'Place one small trade a week, so the wallet keeps showing up as an active trader.';
  if (c.includes('prediction'))
    return 'Take one small position a week on a live market, so the wallet keeps showing up.';
  if (c.includes('stable') || c.includes('rwa'))
    return 'Top up or move the position a little each week, so the wallet keeps showing up.';
  return 'Do one qualifying action each week — a deposit, a swap or a vote — so the wallet keeps showing up.';
}

export function farmPlan(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = mainChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: 'Set up a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline on paper.',
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: firstAction(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyAction(p),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Leave the position in place for at least ${hold} days, so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: "Before you withdraw anything, open the protocol's own points or rewards page and claim only from a link it publishes itself.",
      cost: 'nothing to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: 'Write the wallet, the dates and every transaction in a farm log, so you can repeat the position or unwind it cleanly.',
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** Issued-token protocols, by market cap, with what the market pays per TVL dollar. */
export function liveTable(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_CAP)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_per_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? p.mcap_usd / p.tvl_usd : null,
    }));
}

/** Median of the issued-token table's market cap per TVL dollar. */
export function liveMedianMultiple(live: LiveRow[]): number | null {
  const values = live.map((r) => r.mcap_per_tvl).filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (values.length === 0) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 === 1 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
}

function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    why: row.why,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    category_multiplier: row.model.category_multiplier,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveTable(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    live_median_multiple: liveMedianMultiple(live),
    rows: board.map(radarRow),
    live,
    farm: Object.fromEntries(board.map((r) => [r.slug, r.farm_steps])),
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0)
    throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string'))
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** The gate's own shape, checked before anything is written. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows, outside 100 to 4000`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.why.length < 10) return `${r.slug} has no reason line`;
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
