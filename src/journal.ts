import { mkdir, open, readFile, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { ToolError } from "./errors.js";

const record = z.strictObject({
  scope: z.string().min(1),
  clOrdId: z.string().regex(/^[a-f0-9]{32}$/),
  instId: z.string().min(1),
  ordId: z
    .string()
    .regex(/^\d{1,40}$/)
    .nullable(),
  status: z.enum([
    "pending",
    "open",
    "cancel_requested",
    "filled",
    "canceled",
    "rejected",
  ]),
  updatedAt: z.iso.datetime(),
});
export type Entry = z.infer<typeof record>;
export const active = (e: Entry) =>
  ["pending", "open", "cancel_requested"].includes(e.status);

export class Journal {
  constructor(
    readonly path: string,
    readonly scope: string,
  ) {}
  async list() {
    let source: string;
    try {
      source = await readFile(this.path, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
    const entries = new Map<string, Entry>();
    try {
      if (source && !source.endsWith("\n")) throw new Error();
      for (const line of source.trimEnd().split("\n")) {
        if (!line && !source) continue;
        const row = record.parse(JSON.parse(line));
        if (row.scope === this.scope) entries.set(row.clOrdId, row);
      }
    } catch {
      throw new ToolError(
        "INVALID_JOURNAL",
        "Journal is incomplete or invalid. Inspect it before trading.",
      );
    }
    return [...entries.values()];
  }
  async append(entry: Omit<Entry, "scope" | "updatedAt">) {
    const row = record.parse({
      ...entry,
      scope: this.scope,
      updatedAt: new Date().toISOString(),
    });
    const file = await open(this.path, "a", 0o600);
    try {
      await file.writeFile(JSON.stringify(row) + "\n");
      await file.sync();
    } finally {
      await file.close();
    }
    return row;
  }
  // Acquire before reading the cap. A competing writer can retry after this transaction.
  async exclusive<T>(work: () => Promise<T>) {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    const path = this.path + ".lock";
    const lock = await open(path, "wx", 0o600).catch((e) => {
      if (e.code === "EEXIST")
        throw new ToolError(
          "JOURNAL_BUSY",
          "Journal is locked. Retry after the current write or inspect a stale lock.",
        );
      throw e;
    });
    try {
      return await work();
    } finally {
      await lock.close();
      await unlink(path);
    }
  }
}
