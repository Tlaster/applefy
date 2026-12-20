#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distEntry = join(__dirname, "..", "dist", "claude.js");
const srcEntry = join(__dirname, "..", "src", "claude.ts");

const targetModuleUrl = pathToFileURL(
  existsSync(distEntry) ? distEntry : srcEntry,
).href;

const { formatClaudeStatusLine } = await import(targetModuleUrl);

const raw = readFileSync(0, "utf8").trim();
const payload = raw ? JSON.parse(raw) : {};

const style = process.env.APPLEFY_STYLE;
const showOriginal =
  process.env.APPLEFY_SHOW_ORIGINAL === "1" ||
  process.env.APPLEFY_SHOW_ORIGINAL === "true";

console.log(
  formatClaudeStatusLine(payload, {
    style:
      style === "modern" || style === "ultra" || style === "air-mini"
        ? style
        : "modern",
    showOriginal,
  }),
);
