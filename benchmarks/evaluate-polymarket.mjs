#!/usr/bin/env node
/** Evaluate a saved Polymarket snapshots JSONL file without network access. */
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { evaluateResolvedMarketSnapshots } from "../src/prediction-markets/evaluation.js";

function arg(name, fallback) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  if (found) return found.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const inputPath = resolve(arg("input", "benchmarks/data/polymarket-resolved-snapshots.jsonl"));
const outputPath = arg("output", null);
const nBins = Number(arg("bins", "10"));
const raw = await readFile(inputPath);
const records = raw.toString("utf8").split(/\r?\n/).filter(Boolean).map((line, index) => {
  try { return JSON.parse(line); }
  catch (error) { throw new Error(`${inputPath}:${index + 1}: invalid JSON: ${error.message}`); }
});
const report = {
  datasetSha256: createHash("sha256").update(raw).digest("hex"),
  sourceFile: inputPath,
  ...evaluateResolvedMarketSnapshots(records, { nBins }),
};
const rendered = JSON.stringify(report, null, 2) + "\n";
if (outputPath) await writeFile(resolve(outputPath), rendered, "utf8");
process.stdout.write(rendered);
