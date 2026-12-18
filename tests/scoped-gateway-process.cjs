"use strict";
// Actual extracted assets, Rust executable and operator HTTP handler. No browser startup:
// unauthenticated probes must be denied before any renderer method can be called.
const assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const http = require("node:http"), net = require("node:net"), { once } = require("node:events");
const { spawn, spawnSync } = require("node:child_process");
const { createRehearsalServer } = require("../deploy/scoped/export-rehearsal.cjs");
const { verifyRehearsal } = require("../deploy/scoped/check-health.cjs");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function close(server) {
  if (server?.listening) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}
async function port() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const result = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return result;
}
async function ready(backend) {
  return new Promise(resolve => {
    const request = http.get({ hostname: "127.0.0.1", port: backend, path: "/health", headers: { Host: "vahedchi.ir" }, signal: AbortSignal.timeout(1000) }, response => {
      response.resume(); response.once("end", () => resolve(response.statusCode === 200)); response.once("error", () => resolve(false));
    });
    request.once("error", () => resolve(false));
  });
}
async function exercise(root) {
  assert.ok(path.isAbsolute(root) && fs.realpathSync(root) === root);
  const manifest = require(path.join(root, "scripts/scoped-candidate-artifact.cjs")).verify(root);
  assert.equal(manifest.syntheticOnly, true); assert.equal(manifest.publicationAllowed, false);
  const binary = path.join(root, "bin/vahedchi-laravel-storage-research");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "vch-gateway-")), store = path.join(temp, "store");
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VAHEDCHI_"))), VAHEDCHI_SYNTHETIC_ONLY: "1", VAHEDCHI_DATA_DIR: store, VAHEDCHI_REHEARSAL_ORIGIN: "https://vahedchi.ir" };
  let processHandle, server, accesses = 0;
  try {
    for (const args of [["init"], ["migrate", "--force"], ["bootstrap"]]) {
      const result = spawnSync(binary, args, { env, stdio: "ignore", timeout: 30000 });
      assert.equal(result.error, undefined); assert.equal(result.status, 0, "Synthetic fixture initialization");
    }
    fs.unlinkSync(path.join(store, "root-credential"));
    const backend = await port();
    processHandle = spawn(binary, ["serve"], { env: { ...env, VAHEDCHI_PORT: String(backend) }, stdio: "ignore" });
    let healthy = false;
    for (let i = 0; i < 100; i++) {
      assert.equal(processHandle.exitCode, null, "Backend exited");
      if (await ready(backend)) { healthy = true; break; }
      await sleep(100);
    }
    assert.ok(healthy, "Backend not ready");
    const browser = new Proxy({}, { get() { accesses++; throw Error("Denied probe reached renderer"); } });
    server = await createRehearsalServer({ candidateDir: root, backendPort: backend, browser });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    await verifyRehearsal({ backend, gateway: server.address().port, syntheticOnly: "1" });
    assert.equal(accesses, 0);
    console.log("13 actual packaged gateway and backend health/denial checks passed; no renderer access.");
  } finally {
    try { await close(server); } finally {
      try {
        if (processHandle && processHandle.exitCode === null && processHandle.signalCode === null) {
          const exited = once(processHandle, "exit"); processHandle.kill("SIGTERM");
          const timer = setTimeout(() => processHandle.kill("SIGKILL"), 5000);
          try { const [code] = await exited; assert.equal(code, 0, "Backend did not stop gracefully"); } finally { clearTimeout(timer); }
        }
      } finally { fs.rmSync(temp, { recursive: true, force: true }); }
    }
  }
}
assert.equal(process.argv.length, 3);
exercise(process.argv[2]).catch(() => { console.error("Packaged gateway health/denial fixture failed."); process.exitCode = 1; });
