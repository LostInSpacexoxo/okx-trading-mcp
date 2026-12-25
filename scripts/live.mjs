if (process.env.OKX_MCP_LIVE_DATA !== "1") {
  console.error("Set OKX_MCP_LIVE_DATA=1 to run the keyless OKX data probe.");
  process.exitCode = 2;
} else {
  const { session, probe } = await import("./session.mjs");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = await mkdtemp(join(tmpdir(), "okx-live-probe-"));
  try {
    for (const mode of ["stdio", "http"]) {
      await session(
        mode,
        { args: ["--journal", join(dir, "probe.jsonl")] },
        probe,
      );
      console.log(mode + " keyless probe passed");
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
