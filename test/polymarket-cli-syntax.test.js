import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

test("Polymarket collection and offline evaluation CLIs parse without running network calls", () => {
  const scripts = [
    "scripts/collect-polymarket-eval-data.mjs",
    "benchmarks/evaluate-polymarket.mjs",
  ];
  for (const script of scripts) {
    assert.doesNotThrow(() => execFileSync(
      process.execPath,
      ["--check", resolve(process.cwd(), script)],
      { stdio: "pipe" },
    ), script);
  }
});
