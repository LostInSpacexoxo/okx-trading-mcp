import { RestClient } from "okx-api";
import { z } from "zod";
import type { Config } from "./config.js";
import * as schema from "./schema.js";
import { first, ToolError } from "./errors.js";
import {
  bookView,
  fundingView,
  marketInfo,
  normalize,
  spread,
} from "./market.js";
import type { Market } from "./market.js";

export function sdkClient(c: Config) {
  return new RestClient(
    { ...c.credentials, demoTrading: c.demo },
    { timeout: 12000, maxRedirects: 0 },
  );
}
export class Exchange {
  constructor(
    readonly config: Config,
    readonly sdk = sdkClient(config),
  ) {}
  authenticated() {
    if (!this.config.credentials)
      throw new ToolError(
        "CREDENTIALS_REQUIRED",
        "Set OKX_API_KEY, OKX_API_SECRET and OKX_API_PASSPHRASE on the server.",
      );
    return this.sdk;
  }
  async markets(p: z.infer<typeof schema.markets>) {
    const types = p.instType ? [p.instType] : (["SPOT", "SWAP"] as const);
    const groups = await Promise.all(
      types.map((instType) => this.sdk.getInstruments({ instType })),
    );
    const instruments = groups
      .flat()
      .map(marketInfo)
      .filter(
        (i): i is Market =>
          !!i &&
          (!p.base || i.base === p.base.toUpperCase()) &&
          (!p.quote || i.quote === p.quote.toUpperCase()),
      );
    return { instruments };
  }
  async instrument(p: z.infer<typeof schema.market>) {
    const id = normalize(p.symbol, p.instType);
    const raw = (await this.sdk.getInstruments(id)).find(
      (i) => i.instId === id.instId && i.instType === id.instType,
    );
    const i = raw && marketInfo(raw);
    if (!i)
      throw new ToolError(
        "UNKNOWN_MARKET",
        "Instrument is unavailable or outside supported markets.",
      );
    return i;
  }
  async ticker(p: z.infer<typeof schema.market>) {
    const { instId } = await this.instrument(p);
    const t = first(await this.sdk.getTicker({ instId }), "ticker");
    return {
      instId,
      ts: t.ts,
      last: t.last,
      bid: t.bidPx || null,
      ask: t.askPx || null,
      ...(t.bidPx && t.askPx
        ? spread(t.bidPx, t.askPx)
        : { mid: null, spreadBps: null }),
      vol24h: t.vol24h,
      volCcy24h: t.volCcy24h,
    };
  }
  async book(i: Market, depth: number) {
    return bookView(
      i,
      first(
        await this.sdk.getOrderBook({ instId: i.instId, sz: String(depth) }),
        "order book",
      ),
      depth,
    );
  }
  async candles(p: z.infer<typeof schema.candles>) {
    const { instId } = await this.instrument(p);
    const rows = await this.sdk.getCandles({
      instId,
      bar: p.bar,
      limit: String(p.limit),
    });
    return {
      instId,
      bar: p.bar,
      candles: rows.map(
        ([
          ts,
          open,
          high,
          low,
          close,
          volume,
          volCcy,
          volCcyQuote,
          confirm,
        ]) => ({
          ts,
          open,
          high,
          low,
          close,
          volume,
          volCcy,
          volCcyQuote,
          closed: confirm === "1",
        }),
      ),
    };
  }
  async funding(symbol: string) {
    const i = await this.instrument({ symbol, instType: "SWAP" });
    const params = { instId: i.instId, instType: "SWAP" };
    const [rates, oi, mark, index] = await Promise.all([
      this.sdk.getFundingRate({ instId: i.instId }),
      this.sdk.getOpenInterest(params),
      this.sdk.getMarkPrice(params),
      this.sdk.getIndexTickers({ instId: i.base + "-" + i.quote }),
    ]);
    return fundingView(
      i,
      first(rates, "funding rate"),
      first(oi, "open interest"),
      first(mark, "mark price").markPx,
      first(index, "index price").idxPx,
    );
  }
  async account() {
    const sdk = this.authenticated();
    async function orders(instType: "SPOT" | "SWAP") {
      const result = [];
      const seen = new Set<string>();
      let after: string | undefined;
      while (true) {
        const page = await sdk.getOrderList({ instType, after, limit: "100" });
        result.push(
          ...page.filter(
            (o) => instType === "SPOT" || o.instId.endsWith("-USDT-SWAP"),
          ),
        );
        if (page.length < 100) return result;
        after = page.at(-1)?.ordId;
        if (!after || seen.has(after))
          throw new ToolError(
            "INVALID_DATA",
            "Invalid order pagination cursor.",
          );
        seen.add(after);
      }
    }
    const [balances, positions, spot, swap] = await Promise.all([
      sdk.getBalance(),
      sdk.getPositions({ instType: "SWAP" }),
      orders("SPOT"),
      orders("SWAP"),
    ]);
    return {
      balances,
      positions: positions.filter((p) => p.instId.endsWith("-USDT-SWAP")),
      openOrders: [...spot, ...swap],
    };
  }
}
