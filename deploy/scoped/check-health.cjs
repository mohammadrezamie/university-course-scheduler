"use strict";

const http = require("node:http");
const HOST = "vahedchi.ir", ORIGIN = "https://" + HOST;

function check(port, route, expectedStatus, inspect, options = {}) {
  const { host = HOST, method = "GET", headers = {}, body, contentType, limit = 65536 } = options;
  return new Promise((resolve, reject) => {
    const request = http.request({ hostname: "127.0.0.1", port, path: route, method,
      headers: { Host: host, ...headers }, signal: AbortSignal.timeout(3000) }, response => {
      const type = String(response.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      if (response.statusCode !== expectedStatus || response.headers["cache-control"] !== "no-store" ||
          response.headers["set-cookie"] !== undefined || response.headers["content-disposition"] !== undefined ||
          (contentType && type !== contentType)) {
        response.destroy();
        reject(Error("Unexpected synthetic health response"));
        return;
      }
      let bytes = 0;
      const chunks = [];
      response.on("error", reject);
      response.on("aborted", () => reject(Error("Interrupted health response")));
      response.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > limit) {
          response.destroy(Error("Oversized health response"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => {
        try {
          if (!response.complete) throw Error("Incomplete health response");
          inspect(Buffer.concat(chunks).toString("utf8"));
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on("error", reject);
    request.end(body);
  });
}

const requireHealth = condition => { if (!condition) throw Error("Synthetic boundary missing"); };
const empty = text => requireHealth(text === "");
const denied = text => requireHealth(text === '{"error":"Export refused"}');
function shell(text, login) {
  requireHealth(text.includes('/rehearsal/typed-views.js') && text.includes('/rehearsal/typed-views.css') &&
    text.includes('lang="fa" dir="rtl"') && text.includes('id="workspace" class="workspace-shell" hidden'));
  requireHealth(text.includes(login ? 'id="public-landing" class="public-landing" hidden>' : 'id="public-landing" class="public-landing">'));
  requireHealth(text.includes(login ? 'id="login-panel" class="login-panel" inert>' : 'id="login-panel" class="login-panel" hidden inert>'));
}

async function verifyRehearsal({ backend, gateway, syntheticOnly }) {
  const validPort = port => Number.isInteger(port) && port >= 1024 && port <= 65535;
  if (syntheticOnly !== "1" || !validPort(backend) || !validPort(gateway) || backend === gateway) {
    throw Error("Invalid rehearsal settings");
  }
  await check(backend, "/health", 200, text => {
    const status = JSON.parse(text);
    requireHealth(status.ok === true && status.syntheticOnly === true && status.publicationAllowed === false);
  }, { contentType: "application/json" });
  for (const route of ["/", "/login"]) {
    await check(gateway, route, 200, text => shell(text, route === "/login"), { contentType: "text/html" });
  }
  for (const [route, contentType] of [["/rehearsal/typed-views.js", "text/javascript"],
    ["/rehearsal/typed-views.css", "text/css"]]) {
    await check(gateway, route, 200, text => requireHealth(text.trim().length > 0), { contentType, limit: 1048576 });
  }
  for (const route of ["/scope.sqlite", "/root-credential", "/health"]) await check(gateway, route, 404, empty);
  await check(gateway, "/", 403, empty, { host: "example.invalid" });
  for (const route of ["/scoped/v1/download/education", "/scoped/v1/download/student"]) {
    const body = "{}", headers = { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) };
    await check(gateway, route, 401, denied, { method: "POST", body,
      headers: { ...headers, Origin: ORIGIN }, contentType: "application/json" });
    await check(gateway, route, 403, denied, { method: "POST", body,
      headers: { ...headers, Origin: "https://example.invalid" }, contentType: "application/json" });
  }
}

async function main() {
  await verifyRehearsal({ backend: Number(process.env.VAHEDCHI_PORT),
    gateway: Number(process.env.VAHEDCHI_EXPORT_PORT), syntheticOnly: process.env.VAHEDCHI_SYNTHETIC_ONLY });
  console.log("Scoped synthetic endpoints are healthy.");
}

module.exports = { verifyRehearsal };
if (require.main === module) main().catch(() => {
  console.error("SCOPED_REHEARSAL_HEALTH_FAILED");
  process.exitCode = 1;
});
