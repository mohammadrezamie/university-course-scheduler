"use strict";

const http = require("node:http");

function check(port, route, expectedStatus, inspect) {
  return new Promise((resolve, reject) => {
    const request = http.get({ hostname: "127.0.0.1", port, path: route,
      headers: { Host: "vahedchi.ir" }, signal: AbortSignal.timeout(3000) }, response => {
      if (response.statusCode !== expectedStatus || response.headers["cache-control"] !== "no-store") {
        response.destroy();
        reject(Error("Unexpected synthetic health response"));
        return;
      }
      let bytes = 0;
      const chunks = [];
      response.on("error", reject);
      response.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > 65536) {
          response.destroy(Error("Oversized health response"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => {
        try {
          inspect(Buffer.concat(chunks).toString("utf8"));
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on("error", reject);
  });
}

async function main() {
  const backend = Number(process.env.VAHEDCHI_PORT);
  const gateway = Number(process.env.VAHEDCHI_EXPORT_PORT);
  const validPort = port => Number.isInteger(port) && port >= 1024 && port <= 65535;
  if (process.env.VAHEDCHI_SYNTHETIC_ONLY !== "1" || !validPort(backend) ||
      !validPort(gateway) || backend === gateway) throw Error("Invalid rehearsal settings");
  await check(backend, "/health", 200, text => {
    const status = JSON.parse(text);
    if (status.ok !== true || status.syntheticOnly !== true || status.publicationAllowed !== false) {
      throw Error("Synthetic boundary missing");
    }
  });
  await check(gateway, "/", 200, text => {
    if (!text.includes('/rehearsal/typed-views.js') || !text.includes('lang="fa" dir="rtl"')) {
      throw Error("Candidate UI missing");
    }
  });
  await check(gateway, "/scope.sqlite", 404, () => {});
  console.log("Scoped synthetic endpoints are healthy.");
}

main().catch(() => {
  console.error("SCOPED_REHEARSAL_HEALTH_FAILED");
  process.exitCode = 1;
});
