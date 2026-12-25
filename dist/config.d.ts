export declare const version = "0.1.0";
export declare const help = "okx-trading-mcp 0.1.0\n  --http                   Serve Streamable HTTP (default: stdio)\n  --host HOST              HTTP bind address (default: 127.0.0.1)\n  --port PORT              HTTP port (default: 3000, 0 selects a free port)\n  --live                   Permit dryRun:false with credentials\n  --max-notional-usd USD   Maximum USD-equivalent per order (default: 100)\n  --max-open-orders COUNT  Maximum active tracked orders (default: 5)\n  --journal PATH           Local JSONL order journal\n  --help, --version\nEnvironment: OKX_API_KEY, OKX_API_SECRET, OKX_API_PASSPHRASE, OKX_DEMO=1,\nOKX_MCP_LIVE=1, OKX_MCP_TOKEN (optional HTTP bearer token).";
export declare function config(args?: string[], env?: NodeJS.ProcessEnv): {
    help: boolean | undefined;
    version: boolean | undefined;
    http: boolean | undefined;
    host: string;
    port: number;
    live: boolean;
    maxNotional: string;
    maxOrders: number;
    journal: string;
    scope: string;
    demo: boolean;
    credentials: {
        apiKey: string;
        apiSecret: string;
        apiPass: string;
    } | undefined;
    token: string | undefined;
};
export type Config = ReturnType<typeof config>;
