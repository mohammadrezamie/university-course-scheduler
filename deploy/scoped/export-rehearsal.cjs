"use strict";

const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

async function loadPublicAssets(root) {
  const app = "research/laravel-rust-storage/";
  const brand = "assets/branding/";
  const types = {
    js: "text/javascript; charset=utf-8",
    css: "text/css; charset=utf-8",
    svg: "image/svg+xml",
    webp: "image/webp",
    woff2: "font/woff2",
  };
  const assets = new Map();
  const files = [
    ...["client.js", "ui.js", "style.css"].map(name => ["/rehearsal/" + name, app + "browser/" + name]),
    ...["typed-views.js", "typed-views.css"].map(name => ["/rehearsal/" + name, app + "typed-ui/dist/" + name]),
    ...["vahedchi-icon.svg", "aidarc.webp", "azad-university.webp", "science-research-branch.webp",
      "takin.webp", "takinpro.webp", "takintech.webp"].map(name => ["/" + brand + name, brand + name]),
    ["/assets/fonts/estedad/Estedad-variable.woff2", "assets/fonts/estedad/Estedad-variable.woff2"],
  ];
  for (const [url, file] of files) {
    assets.set(url, { bytes: await readFile(path.join(root, file)), type: types[file.split(".").pop()] });
  }
  const index = await readFile(path.join(root, app, "browser/index.html"), "utf8");
  const anchor = '<script defer src="/rehearsal/ui.js"></script>';
  if (index.split(anchor).length !== 2) throw Error("Unexpected candidate index");
  const typed = '<link rel="stylesheet" href="/rehearsal/typed-views.css">' +
    '<script defer src="/rehearsal/typed-views.js"></script>';
  assets.set("/login", { bytes: Buffer.from(index.replace(anchor, typed + anchor)), type: "text/html; charset=utf-8" });
  assets.set("/", { bytes: await readFile(path.join(root, app, "browser/landing.html")), type: "text/html; charset=utf-8" });
  return assets;
}

async function main() {
  const { VAHEDCHI_SYNTHETIC_ONLY, VAHEDCHI_REHEARSAL_ORIGIN, VAHEDCHI_PORT,
    VAHEDCHI_EXPORT_PORT, VAHEDCHI_CANDIDATE_DIR } = process.env;
  const backendPort = Number(VAHEDCHI_PORT);
  const port = Number(VAHEDCHI_EXPORT_PORT);
  const validPort = value => Number.isInteger(value) && value >= 1024 && value <= 65535;
  if (VAHEDCHI_SYNTHETIC_ONLY !== "1" || VAHEDCHI_REHEARSAL_ORIGIN !== "https://vahedchi.ir" ||
      !validPort(port) || !validPort(backendPort) || port === backendPort ||
      !VAHEDCHI_CANDIDATE_DIR || !path.isAbsolute(VAHEDCHI_CANDIDATE_DIR)) {
    throw Error("Invalid rehearsal settings");
  }
  if (process.versions.node !== "26.15.0" || require("playwright/package.json").version !== "1.66.0") {
    throw Error("Invalid renderer versions");
  }
  const { createScopedExportHandler } = require(path.join(VAHEDCHI_CANDIDATE_DIR, "src/scoped-export-http.cjs"));
  const assets = await loadPublicAssets(VAHEDCHI_CANDIDATE_DIR);
  const browser = await require("playwright").chromium.launch({ headless: true, chromiumSandbox: true });
  const handle = createScopedExportHandler({
    backendPort, browser, syntheticOnly: true, origin: VAHEDCHI_REHEARSAL_ORIGIN,
  });
  const server = http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    try {
      if (req.headers.host !== "vahedchi.ir") {
        res.writeHead(403, { "cache-control": "no-store" }).end();
        return;
      }
      const asset = req.method === "GET" ? assets.get(req.url) : undefined;
      if (asset) {
        res.writeHead(200, {
          "cache-control": "no-store", "content-type": asset.type,
          "content-length": asset.bytes.length, "x-content-type-options": "nosniff",
        }).end(asset.bytes);
        return;
      }
      if (await handle(req, res)) return;
      res.writeHead(404, { "cache-control": "no-store" }).end();
    } catch {
      res.destroy();
    }
  });
  server.maxConnections = 16;
  server.setTimeout(70000, socket => socket.destroy());
  server.once("error", () => {
    process.exitCode = 1;
    void browser.close();
  });
  const stop = () => {
    server.close();
    server.closeAllConnections();
    void browser.close();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  browser.once("disconnected", () => {
    if (server.listening) process.exitCode = 1;
    stop();
  });
  server.listen(port, "127.0.0.1");
}

main().catch(() => {
  console.error("Synthetic export renderer refused startup");
  process.exitCode = 1;
});
