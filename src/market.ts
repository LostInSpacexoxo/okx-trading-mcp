import { Decimal } from "decimal.js";
import type { Instrument, OrderBook, PublicFundingRate } from "okx-api";
import { ToolError } from "./errors.js";
import type { OrderInput } from "./schema.js";

// Inputs have at most 40 decimal characters. Allow room for ticks, contracts and quote products.
export const D = Decimal.clone({ precision: 200 });
type Kind = "SPOT" | "SWAP";
export function normalize(symbol: string, requested?: Kind) {
  const match = /^([A-Z0-9]+)[/-]([A-Z0-9]+)(-SWAP)?$/.exec(
    symbol.trim().toUpperCase(),
  );
  if (!match)
    throw new ToolError(
      "INVALID_SYMBOL",
      "Expected BASE/QUOTE, BASE-QUOTE or BASE-USDT-SWAP.",
    );
  const [, base, quote, suffix] = match;
  const instType = requested ?? (suffix ? "SWAP" : "SPOT");
  if (
    (suffix && instType !== "SWAP") ||
    (instType === "SWAP" && quote !== "USDT")
  )
    throw new ToolError(
      "UNSUPPORTED_MARKET",
      "Swap instruments must be USDT-margined linear perpetuals.",
    );
  return {
    instType,
    instId: base + "-" + quote + (instType === "SWAP" ? "-SWAP" : ""),
  };
}
export function marketInfo(i: Instrument) {
  const base = i.baseCcy || i.instId.split("-")[0];
  if (
    !base ||
    (i.instType !== "SPOT" &&
      !(
        i.instType === "SWAP" &&
        i.ctType === "linear" &&
        i.settleCcy === "USDT" &&
        i.instId.endsWith("-USDT-SWAP") &&
        i.ctValCcy === base
      ))
  )
    return undefined;
  return {
    instId: i.instId,
    instType: i.instType,
    base,
    quote: i.quoteCcy || i.settleCcy,
    tickSz: i.tickSz,
    lotSz: i.lotSz,
    minSz: i.minSz,
    ctVal: i.instType === "SWAP" ? i.ctVal : null,
    state: i.state,
  };
}
export type Market = NonNullable<ReturnType<typeof marketInfo>>;
export function positive(value: string) {
  const number = new D(value);
  if (!number.isFinite() || !number.gt(0))
    throw new ToolError(
      "INVALID_DATA",
      "Expected a positive finite market value.",
    );
  return number;
}
function factor(i: Market) {
  if (i.instType === "SPOT") return new D(1);
  if (!i.ctVal)
    throw new ToolError("INVALID_DATA", "Swap contract value is missing.");
  return positive(i.ctVal);
}
export function roundOrder(
  i: Market,
  p: Pick<OrderInput, "price" | "side" | "size">,
) {
  const tick = positive(i.tickSz),
    lot = positive(i.lotSz);
  const ticks = positive(p.price).div(tick);
  const price = (p.side === "buy" ? ticks.floor() : ticks.ceil()).mul(tick);
  const size = positive(p.size).divToInt(lot).mul(lot);
  const baseSize = size.mul(factor(i));
  const warnings: string[] = [];
  if (price.isZero()) warnings.push("Price rounds to zero.");
  if (size.lt(positive(i.minSz))) warnings.push("Rounded size is below minSz.");
  if (i.state !== "live") warnings.push("Instrument is not live.");
  return {
    instId: i.instId,
    price: price.toFixed(),
    size: size.toFixed(),
    baseSize: baseSize.toFixed(),
    notionalQuote: baseSize.mul(price).toFixed(),
    quote: i.quote,
    warnings,
  };
}
export function spread(bid: string, ask: string) {
  const b = positive(bid),
    a = positive(ask),
    mid = b.plus(a).div(2);
  return {
    mid: mid.toFixed(),
    spreadBps: a.minus(b).div(mid).mul(10000).toFixed(),
  };
}
export function bookView(i: Market, book: OrderBook, depth: number) {
  function levels(rows: OrderBook["asks"]) {
    let cumulativeBase = new D(0),
      cumulativeQuote = new D(0);
    return rows.slice(0, depth).map(([price, size]) => {
      const base = positive(size).mul(factor(i));
      cumulativeBase = cumulativeBase.plus(base);
      cumulativeQuote = cumulativeQuote.plus(base.mul(positive(price)));
      return {
        price,
        size,
        base: base.toFixed(),
        cumulativeBase: cumulativeBase.toFixed(),
        cumulativeQuote: cumulativeQuote.toFixed(),
      };
    });
  }
  const bids = levels(book.bids),
    asks = levels(book.asks);
  if (!bids[0] || !asks[0])
    throw new ToolError("EMPTY_BOOK", "Both sides of the book are required.");
  return {
    instId: i.instId,
    ts: book.ts,
    bids,
    asks,
    ...spread(bids[0].price, asks[0].price),
  };
}
export function walk(
  book: ReturnType<typeof bookView>,
  side: "buy" | "sell",
  unit: "base" | "quote",
  amount: string,
) {
  let remaining = positive(amount),
    base = new D(0),
    quote = new D(0);
  const levels = side === "buy" ? book.asks : book.bids;
  for (const level of levels) {
    const available = new D(level.base),
      price = new D(level.price);
    const take = D.min(
      remaining,
      unit === "base" ? available : available.mul(price),
    );
    base = base.plus(unit === "base" ? take : take.div(price));
    quote = quote.plus(unit === "quote" ? take : take.mul(price));
    remaining = remaining.minus(take);
    if (remaining.isZero()) break;
  }
  const vwap = quote.div(base);
  const impact = vwap
    .minus(book.mid)
    .div(book.mid)
    .mul(side === "buy" ? 10000 : -10000);
  return {
    instId: book.instId,
    ts: book.ts,
    side,
    unit,
    amount,
    mid: book.mid,
    vwap: vwap.toFixed(),
    impactBps: impact.toFixed(),
    filledBase: base.toFixed(),
    filledQuote: quote.toFixed(),
    remaining: remaining.toFixed(),
    complete: remaining.isZero(),
    depthBase: levels.at(-1)!.cumulativeBase,
    depthQuote: levels.at(-1)!.cumulativeQuote,
  };
}
export function fundingView(
  i: Market,
  f: Pick<
    PublicFundingRate,
    "fundingTime" | "nextFundingTime" | "fundingRate" | "nextFundingRate"
  >,
  oi: { oi: string; oiCcy?: string; oiUsd?: string },
  markPx: string,
  indexPx: string,
) {
  const interval = new D(f.nextFundingTime || 0).minus(f.fundingTime);
  const base = oi.oiCcy || new D(oi.oi).mul(factor(i)).toFixed();
  return {
    instId: i.instId,
    fundingRate: f.fundingRate,
    nextFundingRate: f.nextFundingRate || null,
    fundingTime: f.fundingTime,
    nextFundingTime: f.nextFundingTime || null,
    annualizedCarryPct: interval.gt(0)
      ? new D(f.fundingRate)
          .mul(365 * 86400000)
          .div(interval)
          .mul(100)
          .toFixed()
      : null,
    oiContracts: oi.oi,
    oiBase: base,
    oiUsd: oi.oiUsd || new D(base).mul(positive(markPx)).toFixed(),
    markPx,
    indexPx,
    markIndexDeviationBps: positive(markPx)
      .minus(positive(indexPx))
      .div(indexPx)
      .mul(10000)
      .toFixed(),
  };
}
