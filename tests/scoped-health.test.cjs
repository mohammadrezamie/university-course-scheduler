"use strict";
const http = require("node:http"), assert = require("node:assert/strict");
const { once } = require("node:events"), { test } = require("node:test");
const { verifyRehearsal } = require("../deploy/scoped/check-health.cjs");
const host = "vahedchi.ir", origin = "https://" + host;
const shell = login => '<html lang="fa" dir="rtl"><script src="/rehearsal/typed-views.js"></script>' +
  '<link href="/rehearsal/typed-views.css">' + '<div id="workspace" class="workspace-shell" hidden>' +
  (login ? '<div id="public-landing" class="public-landing" hidden><div id="login-panel" class="login-panel" inert>' :
    '<div id="public-landing" class="public-landing"><div id="login-panel" class="login-panel" hidden inert>');
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}
async function close(server) {
  if (!server.listening) return;
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}

test("health verifies public entry, assets and negative authorization over real loopback HTTP", async () => {
  let fault = "", calls = [];
  const reply = (res, status, body, type, extra = {}) => res.writeHead(status,
    { "cache-control": "no-store", ...(type ? { "content-type": type } : {}), ...extra }).end(body);
  const backend = http.createServer((req, res) => {
    calls.push("backend " + req.url);
    reply(res, 200, JSON.stringify({ ok: true, syntheticOnly: true, publicationAllowed: fault === "publication" }), "application/json");
  });
  const gateway = http.createServer((req, res) => {
    calls.push(req.method + " " + req.url + " " + req.headers.host + " " + (req.headers.origin || ""));
    if (req.headers.host !== host) return reply(res, fault === "host" ? 200 : 403, "");
    if (req.url === "/" || req.url === "/login") {
      const login = req.url === "/login";
      return reply(res, 200, shell(login && fault !== "login"), "text/html", fault === "cookie" ? { "set-cookie": "synthetic=invalid" } : {});
    }
    if (req.url === "/rehearsal/typed-views.js" || req.url === "/rehearsal/typed-views.css") {
      const js = req.url.endsWith(".js");
      return reply(res, fault === "asset" ? 404 : 200, fault === "size" ? "x".repeat(1048577) : fault === "empty" ? "" : "synthetic",
        js && fault !== "mime" ? "text/javascript" : "text/css");
    }
    if (req.url.startsWith("/scoped/v1/download/")) {
      assert.equal(req.method, "POST");
      assert.equal(req.headers.cookie, undefined);
      req.resume();
      const foreign = req.headers.origin !== origin;
      return reply(res, fault === "download" ? 200 : foreign && fault !== "origin" ? 403 : 401,
        '{"error":"Export refused"}', "application/json", fault === "attachment" ? { "content-disposition": "attachment" } :
        fault === "cache" ? { "cache-control": "public" } : {});
    }
    return reply(res, fault === "private" ? 200 : 404, "");
  });
  try {
    const settings = { backend: await listen(backend), gateway: await listen(gateway), syntheticOnly: "1" };
    await verifyRehearsal(settings);
    assert.equal(calls.length, 13);
    for (const value of ["publication", "login", "cookie", "asset", "size", "empty", "mime", "host", "download", "origin", "attachment", "cache", "private"]) {
      fault = value;
      await assert.rejects(verifyRehearsal(settings), undefined, value);
    }
    fault = "";
    const before = calls.length;
    for (const override of [{ syntheticOnly: "0" }, { gateway: settings.backend }, { backend: 0 }]) {
      await assert.rejects(verifyRehearsal({ ...settings, ...override }));
    }
    assert.equal(calls.length, before);
  } finally { await close(gateway); await close(backend); }
});
