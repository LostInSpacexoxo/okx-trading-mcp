import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";

export function fakeEnv() {
  return Object.fromEntries(
    [
      "OKX_API_KEY",
      "OKX_API_SECRET",
      "OKX_API_PASSPHRASE",
      "OKX_MCP_TOKEN",
    ].map((k) => [k, randomUUID()]),
  );
}

export async function fixture() {
  const spot = {
    instId: "BTC-USDT",
    instType: "SPOT",
    baseCcy: "BTC",
    quoteCcy: "USDT",
    state: "live",
    tickSz: "0.05",
    lotSz: "0.001",
    minSz: "0.002",
    ctVal: "",
  };
  const swap = {
    ...spot,
    instId: "BTC-USDT-SWAP",
    instType: "SWAP",
    baseCcy: "",
    quoteCcy: "",
    settleCcy: "USDT",
    ctType: "linear",
    ctVal: "0.01",
    ctValCcy: "BTC",
    minSz: "1",
    lotSz: "1",
  };
  const requests = [],
    orders = new Map();
  const control = { loseAck: false, reject: false };
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    const body = raw ? JSON.parse(raw) : {};
    const url = new URL(req.url, "http://localhost"),
      q = url.searchParams;
    requests.push({
      path: url.pathname,
      query: q,
      raw,
      body,
      headers: req.headers,
      method: req.method,
    });
    const instId = q.get("instId");
    let data,
      code = "0";
    switch (url.pathname) {
      case "/api/v5/public/instruments": {
        const universe = [
          spot,
          { ...spot, instId: "ETH-BTC", baseCcy: "ETH", quoteCcy: "BTC" },
          swap,
          { ...swap, instId: "BTC-USD-SWAP", ctType: "inverse" },
          { ...swap, instId: "BTC-USDC-SWAP", settleCcy: "USDC" },
        ];
        data = universe.filter(
          (i) =>
            i.instType === q.get("instType") &&
            (!instId || i.instId === instId),
        );
        break;
      }
      case "/api/v5/market/ticker":
        data = [
          {
            instId,
            bidPx: "99",
            askPx: "101",
            last: "100",
            vol24h: "10000",
            volCcy24h: "100",
            ts: "1000",
          },
        ];
        break;
      case "/api/v5/market/books":
        data = [
          {
            bids: [
              ["99", "2", "0", "1"],
              ["98", "1", "0", "2"],
            ],
            asks: [
              ["101", "1", "0", "1"],
              ["103", "1", "0", "1"],
            ],
            ts: "1000",
          },
        ];
        break;
      case "/api/v5/market/candles":
        data = [["1000", "100", "101", "98", "100", "10", "1000", "1000", "1"]];
        break;
      case "/api/v5/public/funding-rate":
        data = [
          {
            instId,
            fundingRate: "0.0001",
            nextFundingRate: "",
            fundingTime: "1000",
            nextFundingTime: "28801000",
          },
        ];
        break;
      case "/api/v5/public/open-interest":
        data = [{ instId, oi: "1000", oiCcy: "10", oiUsd: "1000" }];
        break;
      case "/api/v5/public/mark-price":
        data = [{ instId, markPx: "100" }];
        break;
      case "/api/v5/market/index-tickers":
        data = [{ instId, idxPx: "100" }];
        break;
      case "/api/v5/account/balance":
        data = [{ totalEq: "123" }];
        break;
      case "/api/v5/account/positions":
        data = [{ instId: swap.instId, pos: "1" }];
        break;
      case "/api/v5/trade/orders-pending":
        data = [...orders.values()].filter(
          (o) =>
            o.state === "live" &&
            q.get("instType") ===
              (o.instId.endsWith("-SWAP") ? "SWAP" : "SPOT"),
        );
        break;
      case "/api/v5/trade/order": {
        if (req.method === "GET") {
          data = [...orders.values()].filter(
            (o) => o.clOrdId === q.get("clOrdId"),
          );
          break;
        }
        const ordId = String(9000 + orders.size),
          { instId, clOrdId } = body;
        if (control.reject) {
          code = "1";
          data = [{ clOrdId, sCode: "51008", sMsg: "insufficient balance" }];
          break;
        }
        orders.set(ordId, { ordId, instId, clOrdId, state: "live" });
        if (control.loseAck) {
          req.socket.destroy();
          return;
        }
        data = [{ clOrdId, ordId, tag: body.tag, sCode: "0", sMsg: "" }];
        break;
      }
      case "/api/v5/trade/cancel-order": {
        const order = orders.get(body.ordId);
        if (!order || order.instId !== body.instId) {
          code = "1";
          data = [];
          break;
        }
        order.state = "canceled";
        data = [{ ordId: order.ordId, sCode: "0" }];
        break;
      }
      default:
        code = "404";
        data = [];
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ code, msg: "", data }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    url: "http://127.0.0.1:" + server.address().port,
    requests,
    orders,
    control,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
