"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");
const { authorities, signedBytes } = require("../scripts/review-gates.cjs");
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "synthetic-checkpoint-cli-"));
try {
  const journal = path.join(root, "journal"), outside = path.join(root, "outside");
  fs.mkdirSync(journal, { mode: 0o700 }); fs.mkdirSync(outside, { mode: 0o700 });
  const commit = "a".repeat(40), archiveSha256 = "b".repeat(64), scopeSha256 = "c".repeat(64);
  const trust = {}, keys = {};
  for (const role of new Set(Object.values(authorities))) {
    const pair = crypto.generateKeyPairSync("ed25519");
    keys[role] = pair.privateKey;
    trust[role] = pair.publicKey.export({ type: "spki", format: "pem" });
  }
  const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value) + "\n", { mode: 0o600 });
  const registry = path.join(outside, "trust.json"); write(registry, trust);
  const tool = path.resolve(__dirname, "../scripts/review-gates.cjs");
  const run = (...args) => spawnSync(process.execPath,
    [tool, commit, archiveSha256, scopeSha256, registry, journal, ...args], { encoding: "utf8" });
  let checks = 0;
  const accept = result => { assert.equal(result.status, 0, result.stderr); checks++; return result.stdout; };
  const reject = result => { assert.equal(result.status, 1, result.stdout); checks++; };
  const first = path.join(outside, "first.json");
  write(first, JSON.parse(accept(run("--initialize-checkpoint"))));
  reject(run()); reject(run("--checkpoint", first));
  const status = (file = checkpoint) => JSON.parse(accept(run("--checkpoint", file, "--status")));
  assert.ok(status(first).gates.every(item => item.status === "missing"));
  reject(run("--checkpoint", first, "--status", "unexpected"));
  let checkpoint = first;
  const now = Math.floor(Date.now() / 1000);
  const append = (gate, decision, issuedAt, previous = checkpoint) => {
    const record = { schema: "vahedchi-review-v1", gate, decision, commit, archiveSha256, scopeSha256,
      evidenceSha256: "d".repeat(64), issuedAt, expiresAt: now + 3600 };
    record.signature = crypto.sign(null, signedBytes(record), keys[authorities[gate]]).toString("hex");
    const input = path.join(outside, "incoming.json"); write(input, record);
    const receipt = JSON.parse(accept(run("--checkpoint", previous, "--append", input)));
    checkpoint = path.join(outside, `receipt-${receipt.entries}.json`); write(checkpoint, receipt);
  };
  for (const gate of Object.keys(authorities)) append(gate, "approved", gate === "release" ? now - 2 : now - 3);
  accept(run("--checkpoint", checkpoint));
  assert.equal(status().ready, true);
  reject(run("--checkpoint", first, "--status"));
  reject(run("--initialize-checkpoint")); reject(run("--checkpoint", first));
  const symlink = path.join(outside, "alias.json"); fs.symlinkSync(checkpoint, symlink);
  reject(run("--checkpoint", symlink));
  const local = path.join(journal, "checkpoint.json"); fs.copyFileSync(checkpoint, local);
  reject(run("--checkpoint", local)); fs.unlinkSync(local);
  fs.chmodSync(checkpoint, 0o644); reject(run("--checkpoint", checkpoint)); fs.chmodSync(checkpoint, 0o600);
  const lastApproval = checkpoint;
  append("security", "withdrawn", now - 1);
  assert.equal(status().ready, false);
  assert.equal(status().gates.find(item => item.gate === "security").status, "withdrawn");
  assert.equal(status().gates.find(item => item.gate === "release").status, "blocked");
  reject(run("--checkpoint", lastApproval, "--status"));
  reject(run("--checkpoint", checkpoint)); reject(run("--checkpoint", lastApproval));
  const last = path.join(journal, String(Object.keys(authorities).length).padStart(8, "0") + ".json");
  const saved = fs.readFileSync(last); fs.unlinkSync(last);
  reject(run("--checkpoint", checkpoint, "--status"));
  reject(run("--checkpoint", checkpoint));
  fs.writeFileSync(last, saved, { mode: 0o600 });
  reject(run("--checkpoint", checkpoint));
  console.log(`Synthetic checkpoint CLI checks: ${checks} passed`);
} finally { fs.rmSync(root, { recursive: true, force: true }); }
