"use strict";

const http = require("node:http");
const { readFile } = require("node:fs/promises");
const { realpathSync } = require("node:fs");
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
  const {renderScopedPage}=require(path.join(root,"src/scoped-export-http.cjs"));
  for(const route of ["/","/login"]){assets.set(route,{bytes:Buffer.from(renderScopedPage(index,route,true)),type:"text/html; charset=utf-8"});}
  return assets;
}

// The same HTTP handler is used by the operator service and denial-only fixture.
async function createRehearsalServer({ candidateDir, backendPort, browser }) {
  if (!path.isAbsolute(candidateDir) || !Number.isInteger(backendPort) || backendPort < 1024 || backendPort > 65535 || !browser) throw Error("Invalid rehearsal settings");
  const { createScopedExportHandler } = require(path.join(candidateDir, "src/scoped-export-http.cjs"));
  const assets = await loadPublicAssets(candidateDir);
  const handle = createScopedExportHandler({
    backendPort, browser, syntheticOnly: true, origin: "https://vahedchi.ir",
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
  return server;
}

// Bind the entrypoint, assets and renderer modules to the same resolved
// release roots. These checks complement the separate trusted byte verifier;
// they do not establish provenance or prevent a privileged operator mutation.
function resolveRuntimePaths({ candidateDir, entrypoint, execPath, browsersPath }, realpath = realpathSync) {
  const values = [candidateDir, entrypoint, execPath, browsersPath];
  if (!values.every(value => typeof value === "string" && path.isAbsolute(value))) {
    throw Error("Absolute runtime paths required");
  }
  const candidate = realpath(candidateDir);
  const entry = realpath(entrypoint);
  const executable = realpath(execPath);
  const renderer = path.dirname(path.dirname(path.dirname(executable)));
  const packageDir = path.join(renderer, "node_modules", "playwright");
  const browsers = path.join(renderer, "browsers");
  if (entry !== path.join(candidate, "deploy/scoped/export-rehearsal.cjs") ||
      executable !== path.join(renderer, "node/bin/node") ||
      realpath(packageDir) !== packageDir || realpath(browsersPath) !== browsers ||
      realpath(browsers) !== browsers || realpath(path.join(packageDir, "package.json")) !== path.join(packageDir, "package.json")) {
    throw Error("Runtime paths do not match verified release layout");
  }
  return { candidateDir: candidate, packageDir, browsersPath: browsers };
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
  const runtime = resolveRuntimePaths({ candidateDir: VAHEDCHI_CANDIDATE_DIR, entrypoint: __filename,
    execPath: process.execPath, browsersPath: process.env.PLAYWRIGHT_BROWSERS_PATH });
  if (process.versions.node !== "26.15.0" ||
      require(path.join(runtime.packageDir, "package.json")).version !== "1.66.0") {
    throw Error("Invalid renderer versions");
  }
  process.env.PLAYWRIGHT_BROWSERS_PATH = runtime.browsersPath;
  const browser = await require(runtime.packageDir).chromium.launch({ headless: true, chromiumSandbox: true });
  let server;
  try { server = await createRehearsalServer({ candidateDir: runtime.candidateDir, backendPort, browser }); }
  catch (error) { await browser.close(); throw error; }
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

module.exports = { createRehearsalServer, resolveRuntimePaths };
if (require.main === module) main().catch(() => {
  console.error("Synthetic export renderer refused startup");
  process.exitCode = 1;
});
