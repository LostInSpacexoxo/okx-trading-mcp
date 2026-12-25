import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fixture, fakeEnv } from "./fixture.mjs";
import { session, call, probe } from "../scripts/session.mjs";

const names = [
  "list_okx_markets",
  "get_okx_ticker",
  "get_okx_orderbook",
  "get_okx_candles",
  "get_okx_funding_and_oi",
  "round_okx_order",
  "estimate_okx_slippage",
  "get_okx_account_overview",
  "preview_okx_order",
  "place_okx_order",
  "cancel_okx_order",
  "list_tracked_orders",
];
for (const mode of ["stdio", "http"])
  test(
    mode +
      " initializes, lists schemas and runs the keyless probe against local OKX",
    async (t) => {
      const f = await fixture();
      t.after(f.close);
      const dir = await mkdtemp(join(tmpdir(), "okx-session-"));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const env = {
        TEST_OKX_ORIGIN: f.url,
        OKX_MCP_TOKEN: fakeEnv().OKX_MCP_TOKEN,
      };
      await session(
        mode,
        {
          args: ["--journal", join(dir, "probe.jsonl")],
          env,
          nodeArgs: [
            "--import",
            fileURLToPath(new URL("./loopback.mjs", import.meta.url)),
          ],
        },
        async (client, url) => {
          assert.deepEqual(client.getServerVersion(), {
            name: "okx-trading-mcp",
            version: "0.1.0",
          });
          const { tools } = await client.listTools();
          assert.deepEqual(tools.map((t) => t.name).sort(), [...names].sort());
          for (const tool of tools) {
            const write = ["place_okx_order", "cancel_okx_order"].includes(
              tool.name,
            );
            assert.equal(tool.annotations.readOnlyHint, !write);
            assert.equal(tool.annotations.destructiveHint, write);
            assert.equal(tool.inputSchema.type, "object");
            assert.equal(tool.inputSchema.additionalProperties, false);
            assert.ok(
              !/apiKey|apiSecret|passphrase/i.test(
                JSON.stringify(tool.inputSchema),
              ),
            );
            if (write)
              assert.equal(tool.inputSchema.properties.dryRun.default, true);
          }
          if (url) {
            assert.equal((await fetch(new URL("/health", url))).status, 200);
            assert.equal((await fetch(url, { method: "POST" })).status, 401);
            assert.equal(
              (
                await fetch(url, {
                  method: "POST",
                  headers: { Origin: "https://remote.invalid" },
                })
              ).status,
              403,
            );
          }
          for (const [name, args] of [
            ["get_okx_orderbook", { symbol: "BTC/USDT", depth: 401 }],
            ["list_tracked_orders", { extra: true }],
            ["place_okx_order", { dryRun: "false" }],
          ]) {
            const r = await client.callTool({ name, arguments: args });
            assert.equal(r.isError, true);
          }
          assert.equal(f.requests.length, 0);
          const account = await client.callTool({
            name: "get_okx_account_overview",
            arguments: {},
          });
          assert.equal(account.isError, true);
          assert.equal(
            account.structuredContent.error.code,
            "CREDENTIALS_REQUIRED",
          );
          await probe(client);
          const filtered = await call(client, "list_okx_markets", {
            instType: "SWAP",
          });
          assert.equal(filtered.instruments.length, 1);
          const cancel = await client.callTool({
            name: "cancel_okx_order",
            arguments: { ordId: "999" },
          });
          assert.equal(cancel.structuredContent.error.code, "UNTRACKED_ORDER");
        },
      );
      assert.equal(f.requests.filter((r) => r.method === "POST").length, 0);
    },
  );
test("authenticated MCP account read, demo place and tracked cancel survive a transport restart", async (t) => {
  const f = await fixture();
  t.after(f.close);
  const dir = await mkdtemp(join(tmpdir(), "okx-demo-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = {
    ...fakeEnv(),
    OKX_DEMO: "1",
    OKX_MCP_LIVE: "1",
    TEST_OKX_ORIGIN: f.url,
  };
  const options = {
    env,
    args: ["--journal", join(dir, "journal.jsonl")],
    nodeArgs: [
      "--import",
      fileURLToPath(new URL("./loopback.mjs", import.meta.url)),
    ],
  };
  let ordId;
  await session("http", options, async (client) => {
    const placed = await call(client, "place_okx_order", {
      symbol: "BTC/USDT",
      instType: "SWAP",
      side: "sell",
      price: "100",
      size: "2",
      dryRun: false,
    });
    ordId = placed.ordId;
    const account = await call(client, "get_okx_account_overview");
    assert.equal(account.openOrders[0].ordId, ordId);
    assert.equal(account.balances[0].totalEq, "123");
    assert.equal(account.positions.length, 1);
  });
  await session("stdio", options, async (client) => {
    const tracked = await call(client, "list_tracked_orders");
    assert.equal(tracked.orders[0].ordId, ordId);
    assert.equal(
      (await call(client, "cancel_okx_order", { ordId })).dryRun,
      true,
    );
    assert.equal(
      (await call(client, "cancel_okx_order", { ordId, dryRun: false })).dryRun,
      false,
    );
  });
  assert.equal(f.requests.filter((r) => r.method === "POST").length, 2);
});
