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
