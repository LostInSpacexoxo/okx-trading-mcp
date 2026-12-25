# OKX trading MCP v0.1.0

## Goal

Provide twelve validated tools for OKX spot and USDT linear swaps to MCP clients over stdio and Streamable HTTP. Use the pinned Siebly SDK for every exchange call.

## Decisions

- Keep decimal prices, quantities and notionals as strings. Treat swap order size as contracts and convert book depth to base units for slippage.
- Support limit orders in cash spot and cross-margin net-mode swaps. Value USDT at one USD for the cap and convert other spot quotes through their live quote/USDT ask. Include current market value in the cap check.
- Require explicit live opt-in, credentials and a per-call dry-run override for every write. Persist intent before submission and count ambiguous outcomes against the cap. Scope tracked orders to the journal and trading environment.
- Ship compiled ESM and an executable CLI. Bind HTTP to loopback by default.

## Acceptance criteria

All twelve tools expose the requested annotations, schemas and results. The SDK controls signing, demo headers and order tags. A restart preserves tracking. Concurrent writes respect risk limits. The tarball works with lifecycle scripts disabled.

## Test plan

Use Node tests for decimal math, risk controls and journal replay. Use local HTTP fixtures with the actual SDK and exercise MCP clients on both transports. Verify typecheck, build, Prettier, offline tests, the disabled live probe's exit code and tarball installation. Supply an opt-in keyless probe for both transports. Production endpoints are outside this build run.
