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
