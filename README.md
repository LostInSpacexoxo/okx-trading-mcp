# okx-trading-mcp

An MIT-licensed TypeScript MCP server for OKX spot and USDT-margined linear perpetuals. Get public market data without an account, price an order against the book, or preview a rounded limit order with local risk checks. Stdio is the default transport.

## Install from GitHub

Use Node.js 22.12 or newer and Git. The repository ships the executable and compiled ESM.

```sh
npm install --global github:LostInSpacexoxo/okx-trading-mcp
okx-trading-mcp --help
```

For a one-off run:

```sh
npx --yes --package=github:LostInSpacexoxo/okx-trading-mcp okx-trading-mcp --help
```

The server uses the Siebly `okx-api` SDK because it handles OKX v5 request signing, demo-trading headers and typed endpoints. Every exchange request goes through its `RestClient`. The SDK supplies its own order tag at submission. [SDK on npm](https://www.npmjs.com/package/okx-api) · [SDK source](https://github.com/sieblyio/okx-api)

## Connect an MCP client

The following configurations start a keyless stdio server from GitHub.

**Claude Code** — run this in the project where you want the tools.

```sh
claude mcp add --transport stdio okx -- npx --yes --package=github:LostInSpacexoxo/okx-trading-mcp okx-trading-mcp
```

**Claude Desktop and Cursor** — merge this entry into Claude Desktop's `claude_desktop_config.json` or Cursor's `.cursor/mcp.json`. Restart the client after editing. If your desktop app uses a different PATH from your shell, set `command` to the absolute path to `npx`.

```json
{
  "mcpServers": {
    "okx": {
      "command": "npx",
      "args": [
        "--yes",
        "--package=github:LostInSpacexoxo/okx-trading-mcp",
        "okx-trading-mcp"
      ]
    }
  }
}
```

**Codex** — add this table to `~/.codex/config.toml`.

```toml
[mcp_servers.okx]
command = "npx"
args = ["--yes", "--package=github:LostInSpacexoxo/okx-trading-mcp", "okx-trading-mcp"]
```

## Streamable HTTP

```sh
okx-trading-mcp --http --host 127.0.0.1 --port 3000
curl http://127.0.0.1:3000/health
claude mcp add --transport http okx-http http://127.0.0.1:3000/mcp
```

POST MCP requests to `/mcp`. The stateless transport supports initialization and tool calls without a session cookie. `/health` returns the process status and version. If you set `OKX_MCP_TOKEN` in the server environment, clients must send `Authorization: Bearer <token>` to `/mcp`. Keep the listener on loopback or use a trusted TLS endpoint and authentication. All authorized HTTP clients share the server's account and order budget.

## Tools

Use `symbol: "BTC/USDT"` or `"BTC-USDT"` for spot. Add `instType: "SWAP"` or supply `"BTC-USDT-SWAP"` for a perpetual. Funding defaults to swaps. Send decimal amounts as strings to preserve precision. Public reads, account overview, tracking and preview carry the MCP read-only annotation. Place and cancel carry the destructive annotation even for their default dry run.

| Tool                       | Inputs and results                                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_okx_markets`         | Optional `instType`, `base`, `quote`. Returns instruments with state, tick, lot, minimum size and contract value.                                                 |
| `get_okx_ticker`           | Symbol. Returns last, bid, ask, mid, spread bps and volumes. `vol24h` counts spot base units or swap contracts. `volCcy24h` counts spot quote or swap base units. |
| `get_okx_orderbook`        | Symbol and `depth` (1–400, default 20). Returns L2 price and size, cumulative base/quote depth, mid and spread.                                                   |
| `get_okx_candles`          | Symbol, `bar` (default `1H`), `limit` (1–300). Returns OHLCV bars newest first, millisecond timestamps and a closed flag.                                         |
| `get_okx_funding_and_oi`   | Perpetual symbol. Returns current/next funding rates and times, annualized carry %, OI in contracts/base/USD, mark, index and deviation bps.                      |
| `round_okx_order`          | Symbol, `side`, `price`, `size`. Returns rounded price/size, base size, quote notional and validation warnings.                                                   |
| `estimate_okx_slippage`    | Symbol, `side`, `unit` (`base` or `quote`), `amount`, optional `depth`. Returns filled quantities, VWAP, impact from mid in bps and remaining demand.             |
| `get_okx_account_overview` | No arguments. Returns balances, supported perp positions and open orders. Missing credentials produce `CREDENTIALS_REQUIRED`.                                     |
| `preview_okx_order`        | Same order inputs as rounding. Always checks limits and returns the normalized SDK payload as a dry run.                                                          |
| `place_okx_order`          | Order inputs plus optional `dryRun` (default true). On live acceptance returns the exchange order ID.                                                             |
| `cancel_okx_order`         | Tracked `ordId` string plus optional `dryRun` (default true). The server obtains the instrument from its journal.                                                 |
| `list_tracked_orders`      | No arguments. Returns the latest local record per tracked client order ID.                                                                                        |

Buy prices round down, sell prices round up and sizes round down. Swap order size and raw book size are in contracts. Multiply contracts by `ctVal` for base exposure. Slippage walks fractional liquidity at snapshot prices, excluding fees and execution latency. Positive impact is adverse. The carry calculation scales the current funding rate by the reported interval and a 365-day year. An unpublished next rate or interval yields `null` for the corresponding metric. See the [OKX v5 field definitions](https://www.okx.com/docs-v5/en/).

For example, call `preview_okx_order` with the following arguments. A successful response includes `payload`, `guardNotionalUsd` and `openTracked`. A failed guard returns an MCP tool error with a structured error code.

```json
{ "symbol": "BTC/USDT", "side": "buy", "price": "50000", "size": "0.0001" }
```

## Live trading and risk limits

Placement and cancellation each require **all three** conditions:

1. Start the server with `--live` or set `OKX_MCP_LIVE=1`.
2. Provide `OKX_API_KEY`, `OKX_API_SECRET` and `OKX_API_PASSPHRASE` in the server process environment. Use the client's secret store or environment forwarding.
3. Explicitly send `"dryRun": false` on that call.

For demo trading, set `OKX_DEMO=1` and supply demo credentials. The same three gates apply. The private account overview needs credentials only. Public tools and dry-run placement work keylessly. Each order call generates a fresh client order ID. Preview shows the exact SDK arguments for that invocation.

Trading supports spot cash limit orders and cross-margin, net-mode swap limit orders. `--max-notional-usd` defaults to **100 per order**. The pre-submission guard multiplies rounded base size by the higher of the rounded limit and current bid. It uses USD directly, values USDT at 1 USD and converts other spot quotes through their live quote/USDT ask. Missing conversion data blocks submission. Prices can change after the check.

`--max-open-orders` defaults to **5 tracked orders**. A local JSONL journal stores order intent before the signed request, then the exchange ID after acceptance. At capacity, the server checks tracked client IDs against OKX. Fills and confirmed cancellations release slots. A cancel acknowledgement alone leaves the slot reserved. On an uncertain submission, inspect the reported client ID before retrying. Each new placement is a separate order.

By default the journal lives in `~/.okx-trading-mcp/` and is scoped to the API key and demo/live environment. Use `--journal PATH` to choose a persistent local file. Share the same path for instances that should share a cap. Changing paths or API keys starts a different tracking scope. Keep the directory private. The server serializes writes with an exclusive sibling `.lock` file. After a crash, confirm all writers have stopped and reconcile outstanding client IDs with OKX before clearing a stale lock. Preserve the journal when restarting. A damaged journal blocks new submissions.

## Development and verification

```sh
npm ci --ignore-scripts
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

Offline tests use real MCP clients, temporary journals and a loopback OKX fixture. Package verification installs the tarball with lifecycle scripts disabled and checks the executable, ESM export and registry manifest. The project includes no telemetry or postinstall hook.

The optional keyless probe contacts public OKX market-data endpoints over both MCP transports and exercises dry-run placement. Run it from a checkout after building. With the opt-in unset, it exits with status 2 before starting a server.

```sh
OKX_MCP_LIVE_DATA=1 npm run test:live
```

## Verified live output

Real keyless MCP session run on 2026-12-25 against OKX public endpoints over both stdio and Streamable HTTP (`OKX_MCP_LIVE_DATA=1 npm run test:live` passed on both transports, plus direct tool calls):

```json
// stdio tools/list -> 12 tools
// stdio get_okx_ticker { "symbol": "BTC/USDT" }
{"instId":"BTC-USDT","ts":"1798233766370","last":"49486","bid":"49496.7","ask":"49496.8","mid":"49496.75","vol24h":"11633.86655269","volCcy24h":"578180326.918920251"}

// stdio get_okx_funding_and_oi { "symbol": "BTC-USDT-SWAP" }
{"instId":"BTC-USDT-SWAP","fundingRate":"0.0000202431110203","nextFundingRate":null,"fundingTime":"1798243200000","nextFundingTime":"1798272000000","annualizedCarryPct":"2.21662065672285","oiContracts":"3485147.47000001933","oiBase":"34851.4747000001933","oiUsd":"1723722572.33477956044403","markPx":"49465.3","indexPx":"49490.3"}

// stdio place_okx_order (dryRun default) { "symbol": "BTC/USDT", "side": "buy", "price": "50000", "size": "0.0001" }
{"dryRun":true,"payload":{"instId":"BTC-USDT","tdMode":"cash","ordType":"limit","side":"buy","px":"50000","sz":"0.0001","clOrdId":"53660d3a7fb54d82a8e6a39583cf1070"},"notionalQuote":"5","guardNotionalUsd":"5","openTracked":0,"maxOpenOrders":5,"maxNotionalUsd":"100"}

// http get_okx_ticker { "symbol": "ETH-USDT-SWAP" }
{"instId":"ETH-USDT-SWAP","ts":"1798233767969","last":"1575","bid":"1574.99","ask":"1575","mid":"1574.995","vol24h":"35402398.29","volCcy24h":"3540239.829"}
```

[MIT license](LICENSE)
