import { RestClient } from "okx-api";
import { z } from "zod";
import type { Config } from "./config.js";
import * as schema from "./schema.js";
import type { Market } from "./market.js";
export declare function sdkClient(c: Config): RestClient;
export declare class Exchange {
    readonly config: Config;
    readonly sdk: RestClient;
    constructor(config: Config, sdk?: RestClient);
    authenticated(): RestClient;
    markets(p: z.infer<typeof schema.markets>): Promise<{
        instruments: {
            instId: string;
            instType: "SPOT" | "SWAP";
            base: string;
            quote: string;
            tickSz: string;
            lotSz: string;
            minSz: string;
            ctVal: string | null;
            state: string;
        }[];
    }>;
    instrument(p: z.infer<typeof schema.market>): Promise<{
        instId: string;
        instType: "SPOT" | "SWAP";
        base: string;
        quote: string;
        tickSz: string;
        lotSz: string;
        minSz: string;
        ctVal: string | null;
        state: string;
    }>;
    ticker(p: z.infer<typeof schema.market>): Promise<{
        vol24h: string;
        volCcy24h: string;
        mid: string;
        spreadBps: string;
        instId: string;
        ts: string;
        last: string;
        bid: string | null;
        ask: string | null;
    } | {
        vol24h: string;
        volCcy24h: string;
        mid: null;
        spreadBps: null;
        instId: string;
        ts: string;
        last: string;
        bid: string | null;
        ask: string | null;
    }>;
    book(i: Market, depth: number): Promise<{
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
    }>;
    candles(p: z.infer<typeof schema.candles>): Promise<{
        instId: string;
        bar: "1s" | "1m" | "3m" | "5m" | "15m" | "30m" | "1H" | "2H" | "4H" | "6H" | "12H" | "1D" | "2D" | "3D" | "1W" | "1M" | "3M" | "6Hutc" | "12Hutc" | "1Dutc" | "2Dutc" | "3Dutc" | "1Wutc" | "1Mutc" | "3Mutc";
        candles: {
            ts: string;
            open: string;
            high: string;
            low: string;
            close: string;
            volume: string;
            volCcy: string;
            volCcyQuote: string;
            closed: boolean;
        }[];
    }>;
    funding(symbol: string): Promise<{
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
    }>;
    account(): Promise<{
        balances: import("okx-api").AccountBalance[];
        positions: import("okx-api").AccountPosition[];
        openOrders: import("okx-api").OrderListItem[];
    }>;
}
