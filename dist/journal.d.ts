import { z } from "zod";
declare const record: z.ZodObject<{
    scope: z.ZodString;
    clOrdId: z.ZodString;
    instId: z.ZodString;
    ordId: z.ZodNullable<z.ZodString>;
    status: z.ZodEnum<{
        open: "open";
        pending: "pending";
        cancel_requested: "cancel_requested";
        filled: "filled";
        canceled: "canceled";
        rejected: "rejected";
    }>;
    updatedAt: z.ZodISODateTime;
}, z.core.$strict>;
export type Entry = z.infer<typeof record>;
export declare const active: (e: Entry) => boolean;
export declare class Journal {
    readonly path: string;
    readonly scope: string;
    constructor(path: string, scope: string);
    list(): Promise<{
        scope: string;
        clOrdId: string;
        instId: string;
        ordId: string | null;
        status: "open" | "pending" | "cancel_requested" | "filled" | "canceled" | "rejected";
        updatedAt: string;
    }[]>;
    append(entry: Omit<Entry, "scope" | "updatedAt">): Promise<{
        scope: string;
        clOrdId: string;
        instId: string;
        ordId: string | null;
        status: "open" | "pending" | "cancel_requested" | "filled" | "canceled" | "rejected";
        updatedAt: string;
    }>;
    exclusive<T>(work: () => Promise<T>): Promise<T>;
}
export {};
