import { z } from "zod";
export declare const decimal: z.ZodString;
export declare const kind: z.ZodEnum<{
    SPOT: "SPOT";
    SWAP: "SWAP";
}>;
export declare const market: z.ZodObject<{
    symbol: z.ZodString;
    instType: z.ZodOptional<z.ZodEnum<{
        SPOT: "SPOT";
        SWAP: "SWAP";
    }>>;
}, z.core.$strict>;
export declare const markets: z.ZodObject<{
    instType: z.ZodOptional<z.ZodEnum<{
        SPOT: "SPOT";
        SWAP: "SWAP";
    }>>;
    base: z.ZodOptional<z.ZodString>;
    quote: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const book: z.ZodObject<{
    symbol: z.ZodString;
    instType: z.ZodOptional<z.ZodEnum<{
        SPOT: "SPOT";
        SWAP: "SWAP";
    }>>;
    depth: z.ZodDefault<z.ZodInt>;
}, z.core.$strict>;
export declare const candles: z.ZodObject<{
    symbol: z.ZodString;
    instType: z.ZodOptional<z.ZodEnum<{
        SPOT: "SPOT";
        SWAP: "SWAP";
    }>>;
    bar: z.ZodDefault<z.ZodEnum<{
        "1s": "1s";
        "1m": "1m";
        "3m": "3m";
        "5m": "5m";
        "15m": "15m";
        "30m": "30m";
        "1H": "1H";
        "2H": "2H";
        "4H": "4H";
        "6H": "6H";
        "12H": "12H";
        "1D": "1D";
        "2D": "2D";
        "3D": "3D";
        "1W": "1W";
        "1M": "1M";
        "3M": "3M";
        "6Hutc": "6Hutc";
        "12Hutc": "12Hutc";
        "1Dutc": "1Dutc";
        "2Dutc": "2Dutc";
        "3Dutc": "3Dutc";
        "1Wutc": "1Wutc";
        "1Mutc": "1Mutc";
        "3Mutc": "3Mutc";
    }>>;
    limit: z.ZodDefault<z.ZodInt>;
}, z.core.$strict>;
export declare const perpetual: z.ZodObject<{
    symbol: z.ZodString;
}, z.core.$strict>;
export declare const slippage: z.ZodObject<{
    symbol: z.ZodString;
    instType: z.ZodOptional<z.ZodEnum<{
        SPOT: "SPOT";
        SWAP: "SWAP";
    }>>;
    depth: z.ZodDefault<z.ZodInt>;
    side: z.ZodEnum<{
        buy: "buy";
        sell: "sell";
    }>;
    unit: z.ZodEnum<{
        base: "base";
        quote: "quote";
    }>;
    amount: z.ZodString;
}, z.core.$strict>;
export declare const order: z.ZodObject<{
    symbol: z.ZodString;
    instType: z.ZodOptional<z.ZodEnum<{
        SPOT: "SPOT";
        SWAP: "SWAP";
    }>>;
    side: z.ZodEnum<{
        buy: "buy";
        sell: "sell";
    }>;
    price: z.ZodString;
    size: z.ZodString;
}, z.core.$strict>;
export declare const place: z.ZodObject<{
    symbol: z.ZodString;
    instType: z.ZodOptional<z.ZodEnum<{
        SPOT: "SPOT";
        SWAP: "SWAP";
    }>>;
    side: z.ZodEnum<{
        buy: "buy";
        sell: "sell";
    }>;
    price: z.ZodString;
    size: z.ZodString;
    dryRun: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strict>;
export declare const cancel: z.ZodObject<{
    ordId: z.ZodString;
    dryRun: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strict>;
export declare const empty: z.ZodObject<{}, z.core.$strict>;
export type OrderInput = z.infer<typeof order>;
