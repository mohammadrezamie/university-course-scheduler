"use strict";
// Isolated benchmark child. Only preloaded synthetic plans can be requested.
const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
const { fork } = require("node:child_process");
const http = require("node:http");
const { once } = require("node:events");
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function listen({ fixtures, token }) {
  const { createScheduler } = require("../../../src/scheduler");
  const { generateProposals } = require("../../../src/planner");
  const { createQualityModel, summarizeQuality } = require("../../../src/quality");
  const policy = require("../../../contracts/faculty-quality/v1/manual-policy.json");
  assert.equal(fixtures.length, 17);
  const criteria = policy.criteria.map(c => ({ id: c.id, weight: c.weight,
    min: policy.scale.min, max: policy.scale.max, minSamples: 1 }));
  let index = 0;
  const server = http.createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    try {
      assert.equal(req.method, "POST");
      assert.equal(req.url, "/scoped/v1/plan/preview");
      assert.equal(req.headers.authorization, "Bearer " + token);
      assert.ok(Number(req.headers["content-length"]) <= 65536 && !req.headers["transfer-encoding"]);
      const before = process.cpuUsage();
      let body = "";
      for await (const chunk of req) body += chunk.toString("ascii");
      const { workspace: w, plan } = fixtures[Math.floor(index / 2)];
      assert.equal(body, JSON.stringify(plan));
      assert.equal(w.synthetic, true);
      assert.equal(w.courses.length, 12);
      const quality = createQualityModel({ criteria, aggregates: w.instructors.flatMap(i =>
        criteria.map(k => ({ instructor: i.id, course: i.eligible[0], criterion: k.id, term: "T",
          source: "S", mean: 80, sampleCount: 1, verified: true }))), terms: ["T"], sources: ["S"], demo: true });
      const result = generateProposals(w, { engine: createScheduler, quality, summarize: summarizeQuality,
        beamWidth: 24, maxExpansions: 50000, maxAdded: 12 });
      const text = JSON.stringify(result);
      const cpu = process.cpuUsage(before);
      index++;
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store",
        "x-cpu-us": cpu.user + cpu.system, "x-hwm-kib": process.resourceUsage().maxRSS });
      res.end(text);
    } catch { res.writeHead(400).end(); }
  });
  server.maxConnections = 2;
  server.listen(0, "127.0.0.1", () => process.send(server.address().port));
  process.once("disconnect", () => { server.close(); server.closeAllConnections(); });
}

function preview(port, token, plan) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(plan);
    const req = http.request({ hostname: "127.0.0.1", port, method: "POST",
      path: "/scoped/v1/plan/preview", timeout: 10000, headers: { authorization: "Bearer " + token,
        "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, res => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", part => { text += part; if (text.length > 2097152) res.destroy(Error("Oversize")); });
      res.on("error", reject);
      res.on("end", () => {
        try {
          assert.equal(res.statusCode, 200);
          resolve({ result: JSON.parse(text), cpu: Number(res.headers["x-cpu-us"]),
            peak: Number(res.headers["x-hwm-kib"]) });
        } catch (error) { reject(error); }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(Error("Reference timeout")));
    req.end(body);
  });
}

module.exports = async function measure(fixtures, hashes) {
  const token = randomBytes(32).toString("hex");
  const child = fork(__filename, [], { stdio: ["ignore", "ignore", "inherit", "ipc"], env: {} });
  const samples = [];
  let cpu = 0, peak = 0;
  try {
    const ready = once(child, "message", { signal: AbortSignal.timeout(15000) });
    child.send({ token, fixtures: fixtures.map(({ workspace, plan }) => ({ workspace, plan })) });
    const [port] = await ready;
    assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
    for (const [i, { plan }] of fixtures.entries()) {
      const start = performance.now();
      const first = await preview(port, token, plan);
      samples.push(performance.now() - start);
      cpu += first.cpu;
      peak = Math.max(peak, first.peak);
      assert.equal(digest(first.result), hashes[i]);
      assert.deepEqual((await preview(port, token, plan)).result, first.result);
    }
    assert.ok(cpu > 0 && peak > 0);
    samples.sort((a, b) => a - b);
    const q = p => Number(samples[Math.ceil(samples.length * p) - 1].toFixed(2));
    return { samples: samples.length, p50Ms: q(.5), p95Ms: q(.95), p99Ms: q(.99),
      cpuMs: Math.round(cpu / 1000), peakRssKiB: peak,
      measurementBoundary: "First loopback HTTP JSON preview per identical plan, replay excluded. Child CPU from body read through serialization, process HWM. Preloaded Node fixtures with ephemeral token, no SQLite or persistent sessions." };
  } finally {
    if (child.connected) child.disconnect();
    child.kill();
  }
};
if (require.main === module) process.once("message", listen);
