import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RestClient } from "okx-api";
import { config, Exchange } from "../dist/index.js";
import { Orders } from "../dist/orders.js";
import { fakeEnv, fixture } from "./fixture.mjs";

const order = {
  symbol: "BTC/USDT",
  side: "buy",
  price: "100.01",
  size: "0.1019",
};
async function setup(t) {
  const f = await fixture();
  t.after(f.close);
  const dir = await mkdtemp(join(tmpdir(), "okx-trading-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = { ...fakeEnv(), OKX_DEMO: "1" };
  const args = [
    "--journal",
    join(dir, "journal.jsonl"),
    "--max-open-orders",
    "1",
  ];
  function service(live = true, settings = env) {
    const c = config(live ? [...args, "--live"] : args, settings);
    return new Orders(
      new Exchange(
        c,
        new RestClient(
          { ...c.credentials, demoTrading: c.demo, baseUrl: f.url },
          { proxy: false },
        ),
      ),
    );
  }
  return {
    ...f,
    env,
    service,
    api: service(),
    writes: () => f.requests.filter((r) => r.method === "POST"),
  };
}
test("dry-run and credential gates prevent all writes and enforce both caps", async (t) => {
  const f = await setup(t);
  await assert.rejects(f.service(false).place(order, false), {
    code: "LIVE_DISABLED",
  });
  await assert.rejects(f.service(true, {}).place(order, false), {
    code: "CREDENTIALS_REQUIRED",
  });
  assert.equal((await f.service(true, {}).place(order, true)).dryRun, true);
  for (const dry of [true, false]) {
    await assert.rejects(
      f.api.place({ ...order, side: "sell", price: "0.05", size: "2" }, dry),
      { code: "NOTIONAL_CAP" },
    );
    await assert.rejects(f.api.place({ ...order, size: "0.001" }, dry), {
      code: "INVALID_ORDER",
    });
  }
  assert.equal(f.writes().length, 0);
  assert.deepEqual(await f.api.journal.list(), []);
  const attempts = await Promise.allSettled([
    f.api.place(order, false),
    f.service().place(order, false),
  ]);
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(f.writes().length, 1);
  await assert.rejects(f.api.place(order, true), { code: "OPEN_ORDER_CAP" });
  await assert.rejects(f.service().place(order, false), {
    code: "OPEN_ORDER_CAP",
  });
});
test("real SDK preserves signed tag and demo headers, cancellation uses only scoped journal IDs", async (t) => {
  const f = await setup(t),
    api = f.api;
  const placed = await api.place(
    { ...order, symbol: "BTC-USDT-SWAP", size: "2" },
    false,
  );
  assert.equal(placed.payload.posSide, "net");
  assert.equal(placed.payload.tdMode, "cross");
  const actual = f.writes()[0];
  const baseline = { ...placed.payload, clOrdId: "reference" };
  await api.exchange.sdk.submitOrder(baseline);
  const reference = f.writes()[1];
  assert.ok(reference.body.tag);
  assert.equal(actual.body.tag, reference.body.tag);
  assert.deepEqual(actual.body, { ...placed.payload, tag: reference.body.tag });
  assert.equal(actual.headers["x-simulated-trading"], "1");
  assert.equal(
    actual.headers["ok-access-sign"],
    createHmac("sha256", f.env.OKX_API_SECRET)
      .update(
        actual.headers["ok-access-timestamp"] +
          "POST" +
          actual.path +
          actual.raw,
      )
      .digest("base64"),
  );
  for (const dry of [true, false])
    await assert.rejects(api.cancel("9001", dry), { code: "UNTRACKED_ORDER" });
  await assert.rejects(
    f.service(true, { ...f.env, OKX_DEMO: "0" }).cancel(placed.ordId, false),
    { code: "UNTRACKED_ORDER" },
  );
  await assert.rejects(f.service(false).cancel(placed.ordId, false), {
    code: "LIVE_DISABLED",
  });
  assert.equal((await f.service().cancel(placed.ordId, true)).dryRun, true);
  assert.equal(f.writes().length, 2);
  assert.deepEqual((await f.service().cancel(placed.ordId, false)).payload, {
    instId: "BTC-USDT-SWAP",
    ordId: placed.ordId,
  });
  assert.equal(f.writes().at(-1).path, "/api/v5/trade/cancel-order");
  assert.equal((await api.journal.list())[0].status, "cancel_requested");
  await f.service().place(order, false);
  assert.equal((await api.journal.list())[0].status, "canceled");
  assert.ok(
    !Object.values(f.env)
      .filter((v) => v.length > 2)
      .some((v) => JSON.stringify(actual.body).includes(v)),
  );
});
test("lost acknowledgements survive restarts, reserve capacity and recover by exact client ID", async (t) => {
  const f = await setup(t);
  f.control.loseAck = true;
  await assert.rejects(f.api.place(order, false), {
    code: "SUBMISSION_UNCONFIRMED",
  });
  const api = f.service();
  assert.equal((await api.journal.list())[0].status, "pending");
  await assert.rejects(api.place(order, false), { code: "OPEN_ORDER_CAP" });
  assert.equal((await api.journal.list())[0].ordId, "9000");
  await api.cancel("9000", false);
});
test("truncated journal fails closed before submission", async (t) => {
  const f = await setup(t);
  await f.api.place(order, false);
  const path = f.api.journal.path;
  await writeFile(path, (await readFile(path, "utf8")).slice(0, -2));
  await assert.rejects(f.api.place(order, false), { code: "INVALID_JOURNAL" });
  assert.equal(f.writes().length, 1);
});
test("a confirmed balance rejection releases its slot", async (t) => {
  const f = await setup(t);
  f.control.reject = true;
  await assert.rejects(f.api.place(order, false), { code: "ORDER_REJECTED" });
  assert.equal((await f.api.journal.list())[0].status, "rejected");
  f.control.reject = false;
  await f.api.place(order, false);
});
test("values non-dollar spot quotes and applies the cap at the exact rounded boundary", async (t) => {
  const f = await setup(t);
  const exact = await f.api.place(
    { ...order, price: "100.049", size: "1.00099" },
    true,
  );
  assert.equal(exact.guardNotionalUsd, "100");
  await assert.rejects(
    f.api.place({ ...order, price: "100.05", size: "1" }, true),
    { code: "NOTIONAL_CAP" },
  );
  const cross = { symbol: "ETH/BTC", side: "buy", price: "100", size: "0.009" };
  const plan = await f.api.place(cross, true);
  assert.equal(plan.notionalQuote, "0.9");
  assert.equal(plan.guardNotionalUsd, "90.9");
  await assert.rejects(f.api.place({ ...cross, size: "0.01" }, false), {
    code: "NOTIONAL_CAP",
  });
  assert.equal(f.writes().length, 0);
});
