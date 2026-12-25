import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const temp = mkdtempSync(join(tmpdir(), "okx-package-"));
function npm(args, cwd) {
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    encoding: "utf8",
  });
}
try {
  const [artifact] = JSON.parse(
    npm(["pack", "--json", "--pack-destination", temp], process.cwd()),
  );
  const files = artifact.files.map((f) => f.path);
  for (const name of [
    "dist/cli.js",
    "dist/index.js",
    "dist/index.d.ts",
    "server.json",
    "README.md",
    "LICENSE",
  ])
    assert.ok(files.includes(name), name);
  assert.ok(artifact.files.find((f) => f.path === "dist/cli.js").mode & 0o111);
  const consumer = join(temp, "consumer");
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, "package.json"),
    JSON.stringify({ name: "okx-package-check", private: true }),
  );
  npm(
    [
      "install",
      "--ignore-scripts",
      "--no-fund",
      "--no-audit",
      join(temp, artifact.filename),
    ],
    consumer,
  );
  const pkgDir = join(consumer, "node_modules", "okx-trading-mcp");
  const read = (name) => JSON.parse(readFileSync(join(pkgDir, name), "utf8"));
  const pkg = read("package.json"),
    manifest = read("server.json");
  assert.equal(manifest.name, pkg.mcpName);
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.packages[0].identifier, pkg.name);
  assert.equal(manifest.packages[0].version, pkg.version);
  assert.deepEqual(manifest.packages[0].transport, { type: "stdio" });
  const help = npm(
    ["exec", "--offline", "--", "okx-trading-mcp", "--help"],
    consumer,
  );
  assert.match(help, /--max-notional-usd/);
  const output = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import {createServer,version} from 'okx-trading-mcp'; const server=createServer(); await server.close(); console.log(version);`,
    ],
    { cwd: consumer, encoding: "utf8" },
  );
  assert.equal(output.trim(), pkg.version);
  console.log(
    artifact.filename +
      " installed with scripts disabled. CLI, ESM and server manifest passed.",
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
