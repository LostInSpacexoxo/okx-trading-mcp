import test from "node:test";
import assert from "node:assert/strict";
import {
  normalize,
  roundOrder,
  bookView,
  walk,
  fundingView,
} from "../dist/market.js";

const rules = {
  instId: "BTC-USDT-SWAP",
  instType: "SWAP",
  base: "BTC",
  quote: "USDT",
  tickSz: "0.05",
  lotSz: "0.1",
  minSz: "0.3",
  ctVal: "0.01",
  state: "live",
};
test("normalizes native and slash symbols and rejects contradictory or inverse swaps", () => {
  assert.deepEqual(normalize(" btc/usdt "), {
    instId: "BTC-USDT",
    instType: "SPOT",
  });
  assert.deepEqual(normalize("BTC/USDT", "SWAP"), normalize("BTC-USDT-SWAP"));
  for (const [s, t] of [
    ["BTC-USD-SWAP"],
    ["BTC-USDT-SWAP", "SPOT"],
    ["../BTC"],
  ])
    assert.throws(() => normalize(s, t));
});
test("rounds to arbitrary ticks and lots without changing sell limits or inflating size", () => {
  const buy = roundOrder(rules, {
    side: "buy",
    price: "12.34999999999999999999999999",
    size: "0.399999999999999999999999",
  });
  assert.equal(buy.price, "12.3");
  assert.equal(buy.size, "0.3");
  assert.equal(buy.baseSize, "0.003");
  assert.equal(buy.notionalQuote, "0.0369");
  const sell = roundOrder(rules, {
    side: "sell",
    price: "12.31",
    size: "0.29",
  });
  assert.equal(sell.price, "12.35");
  assert.equal(sell.warnings.length, 1);
});
test("walks both sides in base or quote units, reports partial liquidity", () => {
  const b = bookView(
    rules,
    {
      bids: [
        ["99", "2"],
        ["98", "1"],
      ],
      asks: [
        ["101", "1"],
        ["103", "1"],
      ],
      ts: "1",
    },
    10,
  );
  assert.equal(b.mid, "100");
  assert.equal(b.spreadBps, "200");
  assert.equal(b.asks[1].cumulativeBase, "0.02");
  const buy = walk(b, "buy", "base", "0.02");
  assert.equal(buy.vwap, "102");
  assert.equal(buy.impactBps, "200");
  assert.equal(buy.complete, true);
  const sell = walk(b, "sell", "quote", "10");
  assert.equal(sell.filledQuote, "2.96");
  assert.equal(sell.filledBase, "0.03");
  assert.equal(sell.complete, false);
  assert.equal(walk(b, "buy", "quote", "0.5").filledQuote, "0.5");
});
test("annualizes using the reported funding interval and values OI using contract rules", () => {
  const v = fundingView(
    rules,
    {
      fundingRate: "-0.0001",
      nextFundingRate: "",
      fundingTime: "1000",
      nextFundingTime: "14401000",
    },
    { oi: "100" },
    "101",
    "100",
  );
  assert.equal(v.annualizedCarryPct, "-21.9");
  assert.equal(v.nextFundingRate, null);
  assert.equal(v.oiBase, "1");
  assert.equal(v.oiUsd, "101");
  assert.equal(v.markIndexDeviationBps, "100");
});
