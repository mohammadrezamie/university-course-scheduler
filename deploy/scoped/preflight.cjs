"use strict";
// Read-only first-install inventory. Never bind a port or query secret-bearing fields.
const fs = require("node:fs");
const { execFileSync, spawnSync } = require("node:child_process");
const { inspectPath, listeningPort, availableMemory, supportedNode } = require("../preflight.cjs");

const roots = ["/opt", "/etc", "/var/lib"].map(dir => dir + "/vahedchi-scoped-rehearsal");
roots.push("/var/lib/vahedchi-scoped-keys", "/var/lib/vahedchi-scoped-archives", "/mnt/vahedchi-scoped-rehearsal");
const services = ["vahedchi-scoped-rehearsal.service", "vahedchi-scoped-exports.service",
  "vahedchi-scoped-backup.service", "vahedchi-scoped-backup.timer"];

// systemctl may return a nonzero exit for a nonexistent unit. Only the exact
// two requested properties with the expected values constitute evidence.
function absentUnit(text) {
  if(typeof text!=="string")return false;
  const lines=text.trimEnd().split("\n");
  return lines.length===2&&lines.includes("LoadState=not-found")&&lines.includes("ActiveState=inactive");
}
function readUnitInventory(result) {
  if(result.error||result.signal||![0,1].includes(result.status)||!absentUnit(result.stdout))throw Error("Unknown or existing service state");
  return result.stdout;
}
function evaluate({ platform, uid, version, memory, listeners, paths, units }) {
  return {
    operator: platform === "linux" && Number.isInteger(uid) && uid > 0 && supportedNode(version),
    headroom: Number.isFinite(memory) && memory >= 2048,
    paths: paths.length === roots.length && paths.every(p => p.safe && p.exists === false &&
      p.free >= 4096n * 1048576n && p.inodes >= 20000n),
    listeners: typeof listeners === "string" &&
      listeners.split("\n").filter(Boolean).every(row => /^LISTEN\s+\d+\s+\d+\s+\S+:\d+\s+/.test(row.trim())) &&
      [18765, 18766].every(port => !listeningPort(listeners, port)),
    services: units.length === services.length && units.every(absentUnit),
  };
}

function collect() {
  const read = (command, args) => execFileSync(command, args, {
    encoding: "utf8", timeout: 5000, maxBuffer: 1048576, stdio: ["ignore", "pipe", "ignore"],
  });
  return {
    platform: process.platform, uid: process.getuid(), version: process.version,
    memory: availableMemory(fs.readFileSync("/proc/meminfo", "utf8")),
    listeners: read("ss", ["-H", "-ltn"]),
    paths: roots.map(root => {
      const info = inspectPath(root);
      if (!info.safe || info.exists) return info;
      const stats = fs.statfsSync(info.ancestor, { bigint: true });
      return { ...info, free: stats.bavail * stats.bsize, inodes: stats.ffree };
    }),
    units: services.map(name => readUnitInventory(spawnSync("systemctl", ["show", name,
      "--property=LoadState", "--property=ActiveState"], {encoding:"utf8",timeout:5000,maxBuffer:16384,stdio:["ignore","pipe","ignore"]}))),
  };
}

if (require.main === module) {
  try {
    for (const [name, ok] of Object.entries(evaluate(collect()))) {
      console.log(name, ok ? "OK" : "REFUSED");
      if (!ok) process.exitCode = 1;
    }
  } catch {
    console.error("Scoped host inventory unavailable.");
    process.exitCode = 1;
  }
}
module.exports = { evaluate, readUnitInventory };
