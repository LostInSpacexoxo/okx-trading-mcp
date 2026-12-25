import { z } from "zod";
export const decimal = z
    .string()
    .max(40)
    .regex(/^\d+(?:\.\d+)?$/)
    .refine((v) => /[1-9]/.test(v), "Expected a positive decimal string");
export const kind = z.enum(["SPOT", "SWAP"]);
const symbol = z
    .string()
    .trim()
    .min(3)
    .max(85)
    .regex(/^[a-zA-Z0-9]+[-/][a-zA-Z0-9]+(?:-SWAP)?$/i);
const currency = z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-zA-Z0-9]+$/);
export const market = z.strictObject({
    symbol: symbol.describe("Base/quote or native OKX instrument ID"),
    instType: kind.optional().describe("Slash pairs default to SPOT"),
});
export const markets = z.strictObject({
    instType: kind.optional(),
    base: currency.optional(),
    quote: currency.optional(),
});
export const book = market.extend({
    depth: z.int().min(1).max(400).default(20),
});
export const candles = market.extend({
    bar: z
        .enum([
        "1s",
        "1m",
        "3m",
        "5m",
        "15m",
        "30m",
        "1H",
        "2H",
        "4H",
        "6H",
        "12H",
        "1D",
        "2D",
        "3D",
        "1W",
        "1M",
        "3M",
        "6Hutc",
        "12Hutc",
        "1Dutc",
        "2Dutc",
        "3Dutc",
        "1Wutc",
        "1Mutc",
        "3Mutc",
    ])
        .default("1H"),
    limit: z.int().min(1).max(300).default(100),
});
export const perpetual = z.strictObject({ symbol });
const side = z.enum(["buy", "sell"]);
export const slippage = book.extend({
    side,
    unit: z
        .enum(["base", "quote"])
        .describe("Size in base currency or quote notional"),
    amount: decimal,
});
export const order = market.extend({
    side,
    price: decimal.describe("Limit price in quote currency"),
    size: decimal.describe("Base units for spot, contracts for swaps"),
});
const dryRun = z.boolean().default(true);
export const place = order.extend({ dryRun });
export const cancel = z.strictObject({
    ordId: z.string().regex(/^\d{1,40}$/),
    dryRun,
});
export const empty = z.strictObject({});
