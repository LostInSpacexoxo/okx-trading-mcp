import { parseArgs } from "node:util";
import { homedir } from "node:os";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { decimal } from "./schema.js";
export const version = "0.1.0";
export const help = `okx-trading-mcp 0.1.0
  --http                   Serve Streamable HTTP (default: stdio)
  --host HOST              HTTP bind address (default: 127.0.0.1)
  --port PORT              HTTP port (default: 3000, 0 selects a free port)
  --live                   Permit dryRun:false with credentials
  --max-notional-usd USD   Maximum USD-equivalent per order (default: 100)
  --max-open-orders COUNT  Maximum active tracked orders (default: 5)
  --journal PATH           Local JSONL order journal
  --help, --version
Environment: OKX_API_KEY, OKX_API_SECRET, OKX_API_PASSPHRASE, OKX_DEMO=1,
OKX_MCP_LIVE=1, OKX_MCP_TOKEN (optional HTTP bearer token).`;
export function config(args = [], env = process.env) {
    const { values: v } = parseArgs({
        args,
        options: {
            help: { type: "boolean" },
            version: { type: "boolean" },
            http: { type: "boolean" },
            host: { type: "string", default: "127.0.0.1" },
            port: { type: "string", default: "3000" },
            live: { type: "boolean" },
            "max-notional-usd": { type: "string", default: "100" },
            "max-open-orders": { type: "string", default: "5" },
            journal: { type: "string" },
        },
    });
    function integer(s, min, max) {
        const n = Number(s);
        if (!/^\d+$/.test(s) || !Number.isSafeInteger(n) || n < min || n > max)
            throw new Error("Invalid integer option.");
        return n;
    }
    const credentials = env.OKX_API_KEY && env.OKX_API_SECRET && env.OKX_API_PASSPHRASE
        ? {
            apiKey: env.OKX_API_KEY,
            apiSecret: env.OKX_API_SECRET,
            apiPass: env.OKX_API_PASSPHRASE,
        }
        : undefined;
    const demo = env.OKX_DEMO === "1";
    const scope = (demo ? "demo-" : "live-") +
        (credentials
            ? createHash("sha256").update(credentials.apiKey).digest("hex")
            : "keyless");
    return {
        help: v.help,
        version: v.version,
        http: v.http,
        host: v.host,
        port: integer(v.port, 0, 65535),
        live: Boolean(v.live || env.OKX_MCP_LIVE === "1"),
        maxNotional: decimal.parse(v["max-notional-usd"]),
        maxOrders: integer(v["max-open-orders"], 1, Number.MAX_SAFE_INTEGER),
        journal: resolve(v.journal ?? join(homedir(), ".okx-trading-mcp", scope + ".jsonl")),
        scope,
        demo,
        credentials,
        token: env.OKX_MCP_TOKEN,
    };
}
