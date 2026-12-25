import { randomUUID } from "node:crypto";
import { isOKXAPIError } from "okx-api";
import { ToolError, first } from "./errors.js";
import { Exchange } from "./exchange.js";
import { D, positive, roundOrder } from "./market.js";
import { Journal, active } from "./journal.js";
export class Orders {
    exchange;
    journal;
    constructor(exchange) {
        this.exchange = exchange;
        this.journal = new Journal(exchange.config.journal, exchange.config.scope);
    }
    requireLive() {
        if (!this.exchange.config.live)
            throw new ToolError("LIVE_DISABLED", "Enable --live or OKX_MCP_LIVE=1 for dryRun:false.");
        this.exchange.authenticated();
    }
    // Never infer closure from an absent order, an incomplete page or an exchange error.
    async reconcile(entry, persist) {
        const { instId, clOrdId } = entry;
        let rows;
        try {
            rows = await this.exchange
                .authenticated()
                .getOrderDetails({ instId, clOrdId });
        }
        catch {
            return entry;
        }
        const detail = rows.find((o) => o.instId === instId &&
            o.clOrdId === clOrdId &&
            /^\d{1,40}$/.test(o.ordId) &&
            (!entry.ordId || o.ordId === entry.ordId));
        if (!detail)
            return entry;
        let status = entry.status;
        if (detail.state === "filled")
            status = "filled";
        else if (["mmp_canceled", "canceled"].includes(detail.state))
            status = "canceled";
        else if (["live", "partially_filled"].includes(detail.state) &&
            status === "pending")
            status = "open";
        if (status === entry.status && entry.ordId === detail.ordId)
            return entry;
        const updated = { ...entry, status, ordId: detail.ordId };
        return persist ? this.journal.append(updated) : updated;
    }
    async capacity(persist) {
        let entries = (await this.journal.list()).filter(active);
        const { maxOrders, credentials } = this.exchange.config;
        if (credentials && entries.length >= maxOrders) {
            const refreshed = [];
            for (const entry of entries)
                refreshed.push(await this.reconcile(entry, persist));
            entries = refreshed.filter(active);
        }
        if (entries.length >= maxOrders)
            throw new ToolError("OPEN_ORDER_CAP", "Maximum open tracked orders reached.");
        return entries.length;
    }
    async prepare(p, persist) {
        const ex = this.exchange, i = await ex.instrument(p), r = roundOrder(i, p);
        if (r.warnings.length)
            throw new ToolError("INVALID_ORDER", r.warnings.join(" "));
        const ticker = first(await ex.sdk.getTicker({ instId: i.instId }), "valuation ticker");
        const valuationPrice = D.max(r.price, positive(ticker.bidPx));
        const usdRate = i.quote === "USD" || i.quote === "USDT"
            ? new D(1)
            : positive(first(await ex.sdk.getTicker({ instId: i.quote + "-USDT" }), "USDT conversion ticker").askPx);
        const usd = valuationPrice.mul(r.baseSize).mul(usdRate);
        if (usd.gt(ex.config.maxNotional))
            throw new ToolError("NOTIONAL_CAP", "Rounded order exceeds --max-notional-usd.");
        const openTracked = await this.capacity(persist);
        const payload = {
            instId: i.instId,
            tdMode: i.instType === "SPOT" ? "cash" : "cross",
            ...(i.instType === "SWAP" && { posSide: "net" }),
            ordType: "limit",
            side: p.side,
            px: r.price,
            sz: r.size,
            clOrdId: randomUUID().replaceAll("-", ""),
        };
        return {
            payload,
            notionalQuote: r.notionalQuote,
            guardNotionalUsd: usd.toFixed(),
            openTracked,
            maxOpenOrders: ex.config.maxOrders,
            maxNotionalUsd: ex.config.maxNotional,
        };
    }
    async place(p, dryRun) {
        if (dryRun)
            return { dryRun, ...(await this.prepare(p, false)) };
        this.requireLive();
        return this.journal.exclusive(async () => {
            const plan = await this.prepare(p, true);
            const { instId, clOrdId } = plan.payload;
            const intent = await this.journal.append({
                instId,
                clOrdId,
                ordId: null,
                status: "pending",
            });
            // A transport failure may happen after OKX accepted the order. Retain the reservation.
            const uncertain = () => new ToolError("SUBMISSION_UNCONFIRMED", "Check tracked client order " + clOrdId + " before retrying.");
            let ack;
            try {
                ack = first(await this.exchange.sdk.submitOrder(plan.payload), "order acknowledgement");
            }
            catch (error) {
                // Definitive per-order parameter / balance rejections release the slot.
                // OKX also reports timeouts as API errors, so unknown codes stay pending.
                const row = isOKXAPIError(error) && Array.isArray(error.data)
                    ? error.data[0]
                    : undefined;
                if (row?.clOrdId === clOrdId &&
                    ["51000", "51001", "51008"].includes(row.sCode)) {
                    await this.journal.append({ ...intent, status: "rejected" });
                    throw new ToolError("ORDER_REJECTED", "OKX rejected the order (code " + row.sCode + ").");
                }
                throw uncertain();
            }
            if (ack.clOrdId !== clOrdId ||
                ack.sCode !== "0" ||
                !/^\d{1,40}$/.test(ack.ordId))
                throw uncertain();
            await this.journal.append({
                ...intent,
                status: "open",
                ordId: ack.ordId,
            });
            return { dryRun, ...plan, ordId: ack.ordId };
        });
    }
    async cancel(ordId, dryRun) {
        if (!dryRun)
            this.requireLive();
        const run = async () => {
            const entries = await this.journal.list();
            let entry = entries.find((e) => e.ordId === ordId && active(e));
            if (!entry && this.exchange.config.credentials) {
                for (const pending of entries.filter((e) => e.status === "pending")) {
                    const resolved = await this.reconcile(pending, !dryRun);
                    if (resolved.ordId === ordId && active(resolved)) {
                        entry = resolved;
                        break;
                    }
                }
            }
            if (!entry)
                throw new ToolError("UNTRACKED_ORDER", "Order ID does not match an active order in this journal.");
            const payload = { instId: entry.instId, ordId };
            if (!dryRun) {
                const ack = first(await this.exchange.sdk.cancelOrder(payload), "cancel acknowledgement");
                if (ack.sCode !== "0" || ack.ordId !== ordId)
                    throw new ToolError("CANCEL_UNCONFIRMED", "Cancel was not acknowledged.");
                await this.journal.append({ ...entry, status: "cancel_requested" });
            }
            return { dryRun, payload };
        };
        return dryRun ? run() : this.journal.exclusive(run);
    }
}
