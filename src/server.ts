import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { config, version } from "./config.js";
import { Exchange } from "./exchange.js";
import { Orders } from "./orders.js";
import { ToolError } from "./errors.js";
import { roundOrder, walk } from "./market.js";
import * as s from "./schema.js";

function reply(data: Record<string, unknown>, isError = false): CallToolResult {
  return {
    isError,
    structuredContent: data,
    content: [{ type: "text", text: JSON.stringify(data) }],
  };
}
function handle<T>(fn: (p: T) => Promise<Record<string, unknown>>) {
  return async (p: T) => {
    try {
      return reply(await fn(p));
    } catch (e) {
      // Exchange and filesystem exceptions can contain signed headers, paths or arbitrary upstream text.
      const error =
        e instanceof ToolError
          ? e
          : new ToolError(
              "REQUEST_FAILED",
              "OKX request or local journal operation failed.",
            );
      return reply(
        { error: { code: error.code, message: error.message } },
        true,
      );
    }
  };
}
export function createServer(ex = new Exchange(config())) {
  const server = new McpServer({ name: "okx-trading-mcp", version });
  const orders = new Orders(ex);
  const read = { readOnlyHint: true, destructiveHint: false };
  const write = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
  };
  server.registerTool(
    "list_okx_markets",
    {
      description:
        "List spot and USDT linear swap instruments with live trading rules.",
      inputSchema: s.markets,
      annotations: read,
    },
    handle((p) => ex.markets(p)),
  );
  server.registerTool(
    "get_okx_ticker",
    {
      description: "Get last, bid, ask, spread in bps and 24-hour volume.",
      inputSchema: s.market,
      annotations: read,
    },
    handle((p) => ex.ticker(p)),
  );
  server.registerTool(
    "get_okx_orderbook",
    {
      description: "Get L2 book levels with cumulative base and quote depth.",
      inputSchema: s.book,
      annotations: read,
    },
    handle(async (p) => ex.book(await ex.instrument(p), p.depth)),
  );
  server.registerTool(
    "get_okx_candles",
    {
      description:
        "Get OHLCV bars, newest first. Closed marks completed candles.",
      inputSchema: s.candles,
      annotations: read,
    },
    handle((p) => ex.candles(p)),
  );
  server.registerTool(
    "get_okx_funding_and_oi",
    {
      description:
        "Get perpetual funding, simple annualized carry, open interest, mark and index.",
      inputSchema: s.perpetual,
      annotations: read,
    },
    handle((p) => ex.funding(p.symbol)),
  );
  server.registerTool(
    "round_okx_order",
    {
      description:
        "Round a limit price and size to venue rules. Returns notional and validation warnings.",
      inputSchema: s.order,
      annotations: read,
    },
    handle(async (p) => roundOrder(await ex.instrument(p), p)),
  );
  server.registerTool(
    "estimate_okx_slippage",
    {
      description:
        "Walk asks for buys or bids for sells. Reports VWAP, impact from mid and partial fills.",
      inputSchema: s.slippage,
      annotations: read,
    },
    handle(async (p) =>
      walk(
        await ex.book(await ex.instrument(p), p.depth),
        p.side,
        p.unit,
        p.amount,
      ),
    ),
  );
  server.registerTool(
    "get_okx_account_overview",
    {
      description:
        "Read balances, linear perpetual positions and supported open orders with server credentials.",
      inputSchema: s.empty,
      annotations: read,
    },
    handle(() => ex.account()),
  );
  server.registerTool(
    "preview_okx_order",
    {
      description:
        "Dry-run a limit order, checking notional and tracked capacity. Returns the SDK input payload.",
      inputSchema: s.order,
      annotations: read,
    },
    handle((p) => orders.place(p, true)),
  );
  server.registerTool(
    "place_okx_order",
    {
      description:
        "Dry-run by default. Submitting a limit order requires dryRun:false, credentials and server live mode.",
      inputSchema: s.place,
      annotations: write,
    },
    handle((p) => orders.place(p, p.dryRun)),
  );
  server.registerTool(
    "cancel_okx_order",
    {
      description:
        "Dry-run by default. Cancel only a tracked order in the current account and trading environment.",
      inputSchema: s.cancel,
      annotations: write,
    },
    handle((p) => orders.cancel(p.ordId, p.dryRun)),
  );
  server.registerTool(
    "list_tracked_orders",
    {
      description:
        "Read latest local journal records for this account and environment.",
      inputSchema: s.empty,
      annotations: read,
    },
    handle(async () => ({ orders: await orders.journal.list() })),
  );
  return server;
}
