#!/usr/bin/env node
import { once } from "node:events";
import { createHash, timingSafeEqual } from "node:crypto";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { config, help, version } from "./config.js";
import { Exchange } from "./exchange.js";
import { createServer } from "./server.js";
async function main() {
    const c = config(process.argv.slice(2));
    if (c.help || c.version) {
        console.log(c.help ? help : version);
        return;
    }
    const exchange = new Exchange(c);
    let stop;
    if (c.http) {
        const app = createMcpExpressApp({ host: c.host });
        app.disable("x-powered-by");
        app.get("/health", (_req, res) => {
            res.json({ status: "ok", version });
        });
        const digest = (s) => createHash("sha256").update(s).digest();
        app.all("/mcp", (req, res, next) => {
            if (req.headers.origin &&
                req.headers.origin !== "http://" + req.headers.host) {
                res.sendStatus(403);
                return;
            }
            if (c.token &&
                !timingSafeEqual(digest(req.headers.authorization ?? ""), digest("Bearer " + c.token))) {
                res.set("WWW-Authenticate", "Bearer").sendStatus(401);
                return;
            }
            if (req.method !== "POST") {
                res.set("Allow", "POST").sendStatus(405);
                return;
            }
            next();
        });
        app.post("/mcp", async (req, res) => {
            const server = createServer(exchange);
            const transport = new StreamableHTTPServerTransport({
                sessionIdGenerator: undefined,
                enableJsonResponse: true,
            });
            res.once("close", () => {
                void server.close();
            });
            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
        });
        const onError = (err, _req, res, _next) => {
            if (!res.headersSent)
                res
                    .status(err.type === "entity.parse.failed" ? 400 : 500)
                    .json({ error: "Request failed" });
        };
        app.use(onError);
        const listener = app.listen(c.port, c.host);
        await once(listener, "listening");
        const address = listener.address();
        if (!address || typeof address === "string")
            throw new Error();
        console.error("Streamable HTTP listening on " + c.host + ":" + address.port + "/mcp");
        stop = () => new Promise((resolve) => {
            listener.close(() => resolve());
            listener.closeIdleConnections();
        });
    }
    else {
        const server = createServer(exchange);
        await server.connect(new StdioServerTransport());
        stop = () => server.close();
        process.stdin.once("end", () => {
            void shutdown();
        });
    }
    let stopping = false;
    async function shutdown() {
        if (stopping)
            return;
        stopping = true;
        await stop();
        process.stdin.pause();
    }
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
}
main().catch(() => {
    console.error("Unable to start okx-trading-mcp. Check --help, options, environment and bind address.");
    process.exitCode = 1;
});
