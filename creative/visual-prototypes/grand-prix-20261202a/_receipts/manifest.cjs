"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "artifact-manifest.json");
const excluded = new Set(["_chrome-profile", "artifact-manifest.json"]);
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (excluded.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile()) {
      const data = fs.readFileSync(full);
      const item = { path: path.relative(ROOT, full).replaceAll("\\", "/"), bytes: data.length, sha256: crypto.createHash("sha256").update(data).digest("hex") };
      if (data.length >= 24 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) item.png = { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
      files.push(item);
    }
  }
}
walk(ROOT);
files.sort((a, b) => a.path.localeCompare(b.path));
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), root: ROOT, fileCount: files.length, excluded: [...excluded], files }, null, 2));
console.log(`wrote ${path.basename(OUT)} with ${files.length} files`);
