// Shared probe harness. Own the child pipes so shutdown checks its actual exit code.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
function deadline(p, ms) {
  let timer;
  return Promise.race([
    p,
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Child process timed out")),
        ms,
      );
      timer.unref();
    }),
  ]).finally(() => clearTimeout(timer));
}
export async function session(
  mode,
  { env = {}, args = [], nodeArgs = [] },
  visit,
) {
  // Probe processes inherit no account credentials, live flag or NODE_OPTIONS.
  const childEnv = Object.fromEntries(
    [
      "PATH",
      "HOME",
      "USERPROFILE",
      "SystemRoot",
      "TMPDIR",
      "TEMP",
      "TMP",
      "HTTPS_PROXY",
      "NO_PROXY",
    ]
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );
  const child = spawn(
    process.execPath,
    [
      ...nodeArgs,
      cli,
      ...args,
      ...(mode === "http"
        ? ["--http", "--host", "127.0.0.1", "--port", "0"]
        : []),
    ],
    { env: { ...childEnv, ...env }, stdio: "pipe" },
  );
  const exited = once(child, "exit");
  const client = new Client({ name: "okx-verification", version: "0.1.0" });
  try {
    let url, transport;
    if (mode === "http") {
      const stderr = createInterface({ input: child.stderr });
      const line = await deadline(
        Promise.race([
          once(stderr, "line").then(([s]) => s),
          exited.then(() => {
            throw new Error("HTTP server exited during startup");
          }),
        ]),
        10000,
      );
      const match =
        /^Streamable HTTP listening on 127\.0\.0\.1:(\d+)\/mcp$/.exec(line);
      assert.ok(match, "expected HTTP listening address");
      url = new URL("http://127.0.0.1:" + match[1] + "/mcp");
      transport = new StreamableHTTPClientTransport(url, {
        requestInit: {
          headers: env.OKX_MCP_TOKEN
            ? { Authorization: "Bearer " + env.OKX_MCP_TOKEN }
            : {},
        },
      });
    } else {
      child.stderr.resume();
      transport = new StdioServerTransport(child.stdout, child.stdin);
    }
    await client.connect(transport);
    await visit(client, url);
  } finally {
    try {
      await client.close();
      if (mode === "http") child.kill("SIGTERM");
      else child.stdin.end();
      const [code, signal] = await deadline(exited, 8000);
      assert.equal(signal, null, "child required forced termination");
      assert.equal(code, 0, "child returned a nonzero exit code");
    } finally {
      if (child.exitCode === null && child.signalCode === null)
        child.kill("SIGKILL");
    }
  }
}
export async function call(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.ok(!result.isError, name + " failed: " + result.content[0]?.text);
  assert.deepEqual(
    result.structuredContent,
    JSON.parse(result.content[0].text),
  );
  return result.structuredContent;
}
export async function probe(client) {
  const symbol = "BTC/USDT";
  const { instruments } = await call(client, "list_okx_markets", {
    base: "BTC",
    quote: "USDT",
  });
  const spot = instruments.find(
    (i) => i.instType === "SPOT" && i.state === "live",
  );
  assert.ok(spot && instruments.some((i) => i.instType === "SWAP"));
  const ticker = await call(client, "get_okx_ticker", { symbol });
  assert.ok(Number(ticker.bid) > 0 && Number(ticker.ask) > 0);
  const book = await call(client, "get_okx_orderbook", { symbol, depth: 3 });
  assert.ok(book.bids.length && book.asks.length && Number(book.mid) > 0);
  const candles = await call(client, "get_okx_candles", {
    symbol,
    bar: "1H",
    limit: 2,
  });
  assert.ok(candles.candles.length && Number(candles.candles[0].close) > 0);
  const funding = await call(client, "get_okx_funding_and_oi", { symbol });
  assert.ok(
    Number(funding.indexPx) > 0 &&
      Number(funding.markPx) > 0 &&
      Number(funding.oiContracts) >= 0,
  );
  const order = { symbol, side: "buy", price: ticker.bid, size: spot.minSz };
  assert.deepEqual((await call(client, "round_okx_order", order)).warnings, []);
  const fill = await call(client, "estimate_okx_slippage", {
    symbol,
    side: "buy",
    unit: "base",
    amount: spot.minSz,
  });
  assert.ok(Number(fill.vwap) > 0);
  for (const name of ["preview_okx_order", "place_okx_order"]) {
    const plan = await call(client, name, order);
    assert.equal(plan.dryRun, true);
    assert.equal(plan.payload.instId, spot.instId);
    assert.ok(Number(plan.guardNotionalUsd) > 0);
  }
  assert.deepEqual((await call(client, "list_tracked_orders")).orders, []);
}
