import { Exchange } from "./exchange.js";
import { Journal } from "./journal.js";
import type { OrderInput } from "./schema.js";
export declare class Orders {
    readonly exchange: Exchange;
    readonly journal: Journal;
    constructor(exchange: Exchange);
    private requireLive;
    private reconcile;
    private capacity;
    private prepare;
    place(p: OrderInput, dryRun: boolean): Promise<{
        ordId: string;
        payload: {
            ordType: "limit";
            side: "buy" | "sell";
            px: string;
            sz: string;
            clOrdId: string;
            posSide?: "net" | undefined;
            instId: string;
            tdMode: "cash" | "cross";
        };
        notionalQuote: string;
        guardNotionalUsd: string;
        openTracked: number;
        maxOpenOrders: number;
        maxNotionalUsd: string;
        dryRun: false;
    } | {
        payload: {
            ordType: "limit";
            side: "buy" | "sell";
            px: string;
            sz: string;
            clOrdId: string;
            posSide?: "net" | undefined;
            instId: string;
            tdMode: "cash" | "cross";
        };
        notionalQuote: string;
        guardNotionalUsd: string;
        openTracked: number;
        maxOpenOrders: number;
        maxNotionalUsd: string;
        dryRun: true;
    }>;
    cancel(ordId: string, dryRun: boolean): Promise<{
        dryRun: boolean;
        payload: {
            instId: string;
            ordId: string;
        };
    }>;
}
