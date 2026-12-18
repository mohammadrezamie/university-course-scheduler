"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { evaluate, readUnitInventory } = require("../deploy/scoped/preflight.cjs");

test("first installation needs both listener and service inventories", () => {
  const state = {
    platform: "linux", uid: 501, version: "26.15.0", memory: 2048,
    paths: Array(6).fill({ safe: true, exists: false, free: 4294967296n, inodes: 20000n }),
    units: Array(4).fill("ActiveState=inactive\nLoadState=not-found\n"),
    listeners: "LISTEN 0 128 127.0.0.1:8080 0.0.0.0:*",
  };
  assert.ok(Object.values(evaluate(state)).every(Boolean));
  for (const override of [{ uid: 0 }, { memory: 2047 }, { paths: [] }, { units: [] },
    { units: [...state.units.slice(0,3), "LoadState=loaded\nActiveState=inactive"] },
    { paths: state.paths.map(p => ({ ...p, exists: true })) },
    { listeners: "unknown" }, { listeners: "LISTEN 0 1 [::]:18765 [::]:*" },
    { listeners: "LISTEN 0 1 *:18766 *:*" }]) {
    assert.ok(Object.values(evaluate({ ...state, ...override })).includes(false));
  }
});

test("missing units are distinguished from failed or contradictory inventory", () => {
  const stdout="LoadState=not-found\nActiveState=inactive\n";
  assert.equal(readUnitInventory({status:0,stdout}),stdout);
  assert.equal(readUnitInventory({status:1,stdout}),stdout);
  for(const result of [
    {status:1,stdout:""}, {status:0,stdout:stdout+"LoadState=loaded\n"},
    {status:0,stdout:stdout+"ActiveState=active\n"}, {status:0,stdout:"LoadState=loaded\nActiveState=inactive\n"},
    {status:2,stdout}, {status:null,signal:"SIGTERM",stdout},
    {status:1,error:new Error("timeout"),stdout}, {status:0,stdout:"ActiveState=inactive\n"}
  ]) assert.throws(()=>readUnitInventory(result));
});

test("runtime service templates share only an explicit read-only code group", () => {
  const fs = require("node:fs"), path = require("node:path");
  const unit = name => fs.readFileSync(path.join(__dirname, "../deploy/scoped", name), "utf8");
  const writer = unit("vahedchi-scoped-rehearsal.service");
  const renderer = unit("vahedchi-scoped-exports.service");
  for (const [source, identity] of [[writer, "vahedchi-scoped-rehearsal"], [renderer, "vahedchi-scoped-exports"]]) {
    const lines = source.split("\n");
    assert.ok(lines.includes("User=" + identity));
    assert.ok(lines.includes("Group=" + identity));
    assert.deepEqual(lines.filter(x => x.startsWith("SupplementaryGroups=")), ["SupplementaryGroups=vahedchi-scoped-runtime"]);
    assert.ok(lines.includes("ProtectSystem=strict"));
    assert.ok(lines.includes("NoNewPrivileges=yes"));
  }
  assert.ok(writer.includes("ReadWritePaths=/var/lib/vahedchi-scoped-rehearsal\n"));
  assert.ok(renderer.includes("InaccessiblePaths=-/var/lib/vahedchi-scoped-rehearsal\n"));
  assert.ok(!renderer.includes("ReadWritePaths="));
});

test("renderer startup uses the packaged entrypoint and explicit renderer root", () => {
  const { resolveRuntimePaths } = require("../deploy/scoped/export-rehearsal.cjs");
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "vch-paths-"));
  try {
    const candidate = path.join(base, "version/vahedchi-scoped-candidate");
    const entrypoint = path.join(candidate, "deploy/scoped/export-rehearsal.cjs");
    const renderer = path.join(base, "renderer"), execPath = path.join(renderer, "node/bin/node");
    const browsersPath = path.join(renderer, "browsers");
    const packageDir = path.join(renderer, "node_modules/playwright");
    for (const dir of [path.dirname(entrypoint), path.dirname(execPath), browsersPath, packageDir]) {
      fs.mkdirSync(dir, {recursive:true});
    }
    for (const file of [entrypoint, execPath, path.join(packageDir, "package.json")]) fs.writeFileSync(file, "fixture only");
    const current = path.join(base, "current");
    fs.symlinkSync(path.dirname(candidate), current, "dir");
    const values = {candidateDir:path.join(current,"vahedchi-scoped-candidate"), entrypoint, execPath,browsersPath};
    assert.deepEqual(resolveRuntimePaths(values), {candidateDir:candidate,packageDir,browsersPath});
    const copied = path.join(base,"export-rehearsal.cjs");
    fs.writeFileSync(copied,"fixture only");
    const external = path.join(base,"other-browsers");
    fs.mkdirSync(external);
    for (const override of [{entrypoint:copied},{candidateDir:"relative"},{execPath:copied},
      {browsersPath:external},{browsersPath:undefined}]) {
      assert.throws(()=>resolveRuntimePaths({...values,...override}));
    }
    const moved = packageDir+"-external";
    fs.renameSync(packageDir,moved);
    fs.symlinkSync(moved,packageDir,"dir");
    assert.throws(()=>resolveRuntimePaths(values),/Runtime paths/);
    const unit = fs.readFileSync(path.join(__dirname,"../deploy/scoped/vahedchi-scoped-exports.service"),"utf8");
    assert.ok(unit.includes("/current/vahedchi-scoped-candidate/deploy/scoped/export-rehearsal.cjs"));
    assert.ok(unit.includes("UnsetEnvironment=NODE_OPTIONS NODE_PATH"));
    assert.ok(!unit.includes("/operator/export-rehearsal.cjs"));
  } finally { fs.rmSync(base,{recursive:true,force:true}); }
});

test("live renderer request binds exact permit and scope, with fixed paths and ports",()=>{
 const {validateRendererInputs}=require("../deploy/scoped/export-rehearsal.cjs"),{createHash}=require("node:crypto");
 const sha=b=>createHash("sha256").update(b).digest("hex"),encode=o=>Buffer.from(JSON.stringify(o)+"\n");
 const scope={schema:"vahedchi-activation-scope-v2",mode:"live",commit:"a".repeat(40),archiveSha256:"b".repeat(64),runtimeBinarySha256:"c".repeat(64),runtimeManifestSha256:"d".repeat(64),rendererArchiveSha256:"e".repeat(64),rendererManifestSha256:"f".repeat(64),proxyConfigSha256:"1".repeat(64),serviceUnitSha256:"2".repeat(64),tlsPolicySha256:"3".repeat(64),hostProfileSha256:"4".repeat(64),origin:"https://vahedchi.ir",storeId:"5".repeat(32),storeSchemaSha256:"6".repeat(64),backupPolicySha256:"7".repeat(64),recoveryPlanSha256:"8".repeat(64),realIntakeScopeSha256:"9".repeat(64),academicPolicySha256:"a".repeat(64),migrationPlanSha256:"c".repeat(64),rollbackPlanSha256:"d".repeat(64),officialPublication:false};
 const rawScope=encode(scope),scopeSha256=sha(rawScope),evidence=Buffer.from("synthetic evidence"),reviewEvidenceSha256=sha(evidence);
 const trusted={...Object.fromEntries(Object.entries(scope).filter(([k])=>!["schema","mode","officialPublication"].includes(k))),scopeSha256};
 const permit={schema:"vahedchi-manual-activation-v1",scopeSha256,commit:scope.commit,storeId:scope.storeId,runtimeBinarySha256:scope.runtimeBinarySha256,reviewEvidenceSha256,issuedAt:100,expiresAt:200,decision:"approved",officialPublication:false};
 const request={schema:"vahedchi-live-renderer-request-v1",scopeSha256,candidateDir:"/opt/vahedchi-live/releases/"+scope.commit,rendererDir:"/opt/vahedchi-live/renderers/"+scope.rendererArchiveSha256,backendPort:18765,port:18766,reviewEvidenceSha256,decision:"approved",officialPublication:false};
 const raw={scope:rawScope,trusted:encode(trusted),permit:encode(permit),request:encode(request),evidence};
 assert.equal(validateRendererInputs(raw,150).request.port,18766);
 assert.throws(()=>validateRendererInputs(raw,200));
 for(const change of [{candidateDir:"/opt/vahedchi-live/releases/"+"f".repeat(40)},{rendererDir:"/opt/vahedchi-live/renderers/"+scope.rendererManifestSha256},{port:18767},{candidateDir:"/tmp/unsafe"},{candidateDir:"/opt/vahedchi-live/../escape"},{rendererDir:request.candidateDir},{officialPublication:true},{reviewEvidenceSha256:"0".repeat(64)}])assert.throws(()=>validateRendererInputs({...raw,request:encode({...request,...change})},150));
 assert.throws(()=>validateRendererInputs({...raw,evidence:Buffer.from("changed")},150));
 assert.throws(()=>validateRendererInputs({...raw,permit:encode({...permit,decision:"withdrawn"})},150));
});

test("live host templates remain inactive and isolate writer, renderer and offline credentials",()=>{
 const fs=require("node:fs"),path=require("node:path");
 const read=name=>fs.readFileSync(path.join(__dirname,"../deploy/scoped",name),"utf8");
 const writer=read("vahedchi-live.service.template"),renderer=read("vahedchi-live-exports.service.template"),profile=read("apparmor/vahedchi-live-chromium-headless.template");
 for(const [source,id] of [[writer,"vahedchi-live-writer"],[renderer,"vahedchi-live-renderer"]]){
  for(const line of ["User="+id,"Group="+id,"SupplementaryGroups=vahedchi-live-code vahedchi-live-control","Restart=no","ProtectSystem=strict","NoNewPrivileges=yes","IPAddressDeny=any","IPAddressAllow=localhost","LimitCORE=0"])assert.ok(source.split("\n").includes(line));
  for(const secret of ["/etc/vahedchi-live/backup.key","/etc/vahedchi-live/root-bootstrap.secret","/var/lib/vahedchi-live-keys","/var/lib/vahedchi-live-backups"])assert.ok(source.split("\n").find(l=>l.startsWith("InaccessiblePaths=")&&l.includes(secret)));
  assert.ok(!source.includes("[Install]")&&!source.includes("/current/")&&!source.includes("EnvironmentFile=")&&!source.includes("--no-sandbox"));
 }
 assert.ok(writer.includes("/releases/@REVIEWED_COMMIT@/bin/vahedchi-laravel-storage-research live-serve\n"));
 assert.ok(writer.includes("ReadWritePaths=/var/lib/vahedchi-live\n"));
 assert.ok(renderer.includes("BindsTo=vahedchi-live.service\n")&&!renderer.includes("ReadWritePaths="));
 assert.ok(renderer.includes("-/var/lib/vahedchi-live ")&&renderer.includes("-/etc/vahedchi-live/offline-request.json"));
 assert.ok(renderer.includes("/renderers/@REVIEWED_RENDERER_SHA256@/node/bin/node ")&&renderer.includes("/deploy/scoped/export-rehearsal.cjs live\n"));
 assert.ok(profile.includes("/renderers/@REVIEWED_RENDERER_SHA256@/browsers/chromium_headless_shell-@REVIEWED_CHROMIUM_REVISION@/")&&!profile.includes("**")&&profile.includes("userns,"));
 assert.ok(read("vahedchi.ir.conf.template").includes("deny all;"));
});

test("renderer permit expiry cannot be delayed or reversed by the wall clock", () => {
  const { pinRendererDeadline } = require("../deploy/scoped/export-rehearsal.cjs");
  const permit = { issuedAt: 100, expiresAt: 101 };
  let now = 100250, ticks = 1000000n;
  const pin = () => pinRendererDeadline(permit, () => now, () => ticks);
  const valid = pin();
  ticks += 749999999n;
  assert.equal(valid(), true);
  ticks += 1n;
  assert.equal(valid(), false);
  const rolledBack = pin();
  now -= 1;
  assert.equal(rolledBack(), false);
  now += 1;
  assert.equal(rolledBack(), false);
  const expired = pin();
  now = 101000;
  assert.equal(expired(), false);
  assert.throws(pin);
  now = 99999;
  assert.throws(pin);
});

test("idle live renderer shuts down once on denied or throwing custody", t => {
  const { watchLiveRenderer } = require("../deploy/scoped/export-rehearsal.cjs");
  const { EventEmitter } = require("node:events");
  t.mock.timers.enable({ apis: ["setInterval"] });
  for (const reason of ["refused", "error", "operator"]) {
    const server = new EventEmitter(), browser = new EventEmitter(), lifecycle = new EventEmitter();
    const events = [];
    server.close = () => events.push("stop");
    server.closeAllConnections = () => events.push("disconnect");
    browser.close = async () => {
      events.push("close");
      browser.emit("disconnected");
    };
    let allowed = true, polls = 0;
    watchLiveRenderer(server, browser, () => {
      polls++;
      if (!allowed && reason === "error") throw Error("custody failure");
      return allowed;
    }, lifecycle);
    t.mock.timers.tick(5000);
    assert.deepEqual(events, []);
    allowed = false;
    if (reason === "operator") lifecycle.emit("SIGTERM");
    t.mock.timers.tick(5000);
    assert.deepEqual(events, ["stop", "disconnect", "close"]);
    assert.equal(lifecycle.exitCode, reason === "operator" ? undefined : 1);
    lifecycle.emit("SIGINT");
    t.mock.timers.tick(5000);
    assert.equal(polls, reason === "operator" ? 1 : 2);
    assert.equal(events.length, 3);
  }
});

test("revoked renderer stops a real loopback listener and in-flight connection", async t => {
  const { watchLiveRenderer } = require("../deploy/scoped/export-rehearsal.cjs");
  const { EventEmitter, once } = require("node:events");
  const http = require("node:http"), net = require("node:net");
  const lifecycle = new EventEmitter(), browser = new EventEmitter();
  browser.close = async () => browser.emit("disconnected");
  const server = http.createServer(() => { /* Keep one request pending. */ });
  t.after(() => { server.close(); server.closeAllConnections(); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const request = once(server, "request");
  const client = net.createConnection(server.address().port, "127.0.0.1");
  t.after(() => client.destroy());
  client.setTimeout(3000, () => client.destroy(Error("renderer did not close the request")));
  const ended = once(client, "close");
  client.write("GET / HTTP/1.1\r\nHost: vahedchi.ir\r\n\r\n");
  await request;
  t.mock.timers.enable({ apis: ["setInterval"] });
  watchLiveRenderer(server, browser, () => false, lifecycle);
  t.mock.timers.tick(5000);
  await ended;
  assert.equal(server.listening, false);
  assert.equal(lifecycle.exitCode, 1);
});
