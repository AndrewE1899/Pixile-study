import { build } from "esbuild";
import { readFileSync, readdirSync, mkdirSync, copyFileSync } from "node:fs";
import { extname } from "node:path";
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".css": "text/css",
  ".webmanifest": "application/manifest+json",
};
const assets = {};
for (const entry of readdirSync("public", {
  recursive: true,
  withFileTypes: true,
})) {
  if (!entry.isFile()) continue;
  const path = entry.parentPath + "/" + entry.name;
  assets[path.replace(/^public/, "")] = [
    mime[extname(path)],
    readFileSync(path).toString("base64"),
  ];
}
mkdirSync("dist/.openai", { recursive: true });
copyFileSync(".openai/hosting.json", "dist/.openai/hosting.json");
await build({
  entryPoints: ["server/worker.js"],
  outfile: "dist/server/index.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  define: { PIXILE_ASSETS: JSON.stringify(assets) },
});
