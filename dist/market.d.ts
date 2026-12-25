import { Decimal } from "decimal.js";
import type { Instrument, OrderBook, PublicFundingRate } from "okx-api";
import type { OrderInput } from "./schema.js";
export declare const D: typeof Decimal;
type Kind = "SPOT" | "SWAP";
export declare function normalize(symbol: string, requested?: Kind): {
    instType: Kind;
    instId: string;
};
export declare function marketInfo(i: Instrument): {
    instId: string;
    instType: "SPOT" | "SWAP";
    base: string;
    quote: string;
    tickSz: string;
    lotSz: string;
    minSz: string;
    ctVal: string | null;
    state: string;
} | undefined;
export type Market = NonNullable<ReturnType<typeof marketInfo>>;
export declare function positive(value: string): Decimal;
export declare function roundOrder(i: Market, p: Pick<OrderInput, "price" | "side" | "size">): {
    instId: string;
    price: string;
    size: string;
    baseSize: string;
    notionalQuote: string;
    quote: string;
    warnings: string[];
};
export declare function spread(bid: string, ask: string): {
    mid: string;
    spreadBps: string;
};
export declare function bookView(i: Market, book: OrderBook, depth: number): {
    mid: string;
    spreadBps: string;
    instId: string;
    ts: string;
    bids: {
        price: string;
        size: string;
        base: string;
        cumulativeBase: string;
        cumulativeQuote: string;
    }[];
    asks: {
        price: string;
        size: string;
        base: string;
        cumulativeBase: string;
        cumulativeQuote: string;
    }[];
};
export declare function walk(book: ReturnType<typeof bookView>, side: "buy" | "sell", unit: "base" | "quote", amount: string): {
    instId: string;
    ts: string;
    side: "buy" | "sell";
    unit: "base" | "quote";
    amount: string;
    mid: string;
    vwap: string;
    impactBps: string;
    filledBase: string;
    filledQuote: string;
    remaining: string;
    complete: boolean;
    depthBase: string;
    depthQuote: string;
};
export declare function fundingView(i: Market, f: Pick<PublicFundingRate, "fundingTime" | "nextFundingTime" | "fundingRate" | "nextFundingRate">, oi: {
    oi: string;
    oiCcy?: string;
    oiUsd?: string;
}, markPx: string, indexPx: string): {
    instId: string;
    fundingRate: string;
    nextFundingRate: string | null;
    fundingTime: string;
    nextFundingTime: string | null;
    annualizedCarryPct: string | null;
    oiContracts: string;
    oiBase: string;
    oiUsd: string;
    markPx: string;
    indexPx: string;
    markIndexDeviationBps: string;
};
export {};
