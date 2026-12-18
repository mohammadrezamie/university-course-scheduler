"use strict";
// Offline only. The operator supplies a separately governed, current trust registry.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");

const authorities = Object.freeze({
  qualification: "engineering", security: "security", licenses: "licenses",
  academicPolicy: "institution", workload: "institution", reportAndPrint: "institution",
  studentDevice: "institution", realIntake: "institution", migrationAndRecovery: "operator",
  hostAndRollback: "operator", release: "owner",
});
const hash = /^[a-f0-9]{64}$/;
const fields = ["schema", "gate", "decision", "commit", "archiveSha256", "scopeSha256",
  "evidenceSha256", "issuedAt", "expiresAt", "signature"];
const directoryFlags = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW;
const fileFlags = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;
const procFd = fd => "/proc/self/fd/" + fd;


function openCanonicalDirectory(directory) {
  assert.equal(directory, path.resolve(directory), "Directory path must be absolute and normalized");
  assert.equal(directory, fs.realpathSync(directory), "Directory path must not contain symlinks");
  const descriptor = fs.openSync(directory, directoryFlags);
  try {
    const stat = fs.fstatSync(descriptor);
    assert.ok(stat.isDirectory() && stat.uid === process.getuid());
    assert.equal(fs.realpathSync(procFd(descriptor)), directory,
      "Opened directory identity differs from its canonical path");
    return descriptor;
  } catch (error) {
    fs.closeSync(descriptor);
    throw error;
  }
}

function privateParent(directory) {
  const parentPath = path.dirname(directory);
  const parent = openCanonicalDirectory(parentPath);
  try {
    const stat = fs.fstatSync(parent);
    assert.equal(stat.mode & 0o077, 0,
      "Private state parent must not be accessible by group or other users");
  } finally {
    fs.closeSync(parent);
  }
}

function readPrivateBytesAt(parentDescriptor, name, limit = 65536) {
  assert.ok(Number.isSafeInteger(limit) && limit > 0 && limit <= 65536);
  assert.ok(typeof name === "string" && name.length > 0 && name !== "." && name !== ".." &&
    !name.includes("/") && !name.includes("\\"));
  const descriptor = fs.openSync(procFd(parentDescriptor) + "/" + name, fileFlags);
  try {
    const before = fs.fstatSync(descriptor);
    assert.ok(before.isFile() && before.nlink === 1 && before.uid === process.getuid() &&
      (before.mode & 0o777) === 0o600 && before.size > 0 && before.size <= limit);
    const bytes = Buffer.alloc(before.size);
    assert.equal(fs.readSync(descriptor, bytes, 0, bytes.length, null), bytes.length);
    assert.equal(fs.readSync(descriptor, Buffer.alloc(1), 0, 1, null), 0);
    const after = fs.fstatSync(descriptor);
    for (const field of ["dev", "ino", "nlink", "mode", "uid", "size", "mtimeMs", "ctimeMs"])
      assert.equal(after[field], before[field], "Private file changed while being read (" + field + ")");
    return bytes;
  } finally {
    fs.closeSync(descriptor);
  }
}

function parsePrivateJson(bytes) {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const value = JSON.parse(text);
  assert.equal(JSON.stringify(value), text.trim());
  return value;
}
function readPrivateAt(parentDescriptor, name) {
  return parsePrivateJson(readPrivateBytesAt(parentDescriptor, name));
}
function readPrivateBytes(file, limit = 65536) {
  assert.equal(file, fs.realpathSync(file), "Private file path must be canonical");
  const parent = openCanonicalDirectory(path.dirname(file));
  try {
    const stat = fs.fstatSync(parent);
    assert.equal(stat.mode & 0o077, 0,
      "Private file parent must not be accessible by group or other users");
    return readPrivateBytesAt(parent, path.basename(file), limit);
  } finally {
    fs.closeSync(parent);
  }
}

function readPrivate(file) { return parsePrivateJson(readPrivateBytes(file)); }

function signedBytes(record) {
  return Buffer.from(JSON.stringify(fields.slice(0, -1).map(key => record[key])));
}

function trustedKeys(expected, trust) {
  assert.match(expected.commit, /^[a-f0-9]{40}$/);
  assert.match(expected.archiveSha256, hash);
  assert.match(expected.scopeSha256, hash);
  assert.deepEqual(Object.keys(trust).sort(), [...new Set(Object.values(authorities))].sort());
  const keys = new Map(), fingerprints = new Set();
  for (const [role, pem] of Object.entries(trust)) {
    assert.equal(typeof pem, "string");
    assert.match(pem, /^-----BEGIN PUBLIC KEY-----/);
    const key = crypto.createPublicKey(pem);
    assert.equal(key.asymmetricKeyType, "ed25519");
    const fingerprint = key.export({ type: "spki", format: "der" }).toString("hex");
    assert.ok(!fingerprints.has(fingerprint));
    fingerprints.add(fingerprint);
    keys.set(role, key);
  }
  return keys;
}

function authenticate(record, expected, keys, now) {
    assert.deepEqual(Object.keys(record).sort(), [...fields].sort());
    assert.equal(record.schema, "vahedchi-review-v1");
    assert.ok(typeof record.gate === "string" && Object.hasOwn(authorities, record.gate));
    assert.ok(["approved", "withdrawn", "rejected"].includes(record.decision));
    for (const name of ["commit", "archiveSha256", "scopeSha256"]) assert.equal(record[name], expected[name]);
    assert.match(record.evidenceSha256, hash);
    assert.ok(Number.isSafeInteger(record.issuedAt) && Number.isSafeInteger(record.expiresAt) &&
      record.issuedAt > 0 && record.issuedAt <= now && record.issuedAt < record.expiresAt);
    assert.match(record.signature, /^[0-9a-f]{128}$/);
    assert.ok(crypto.verify(null, signedBytes(record), keys.get(authorities[record.gate]),
      Buffer.from(record.signature, "hex")));
}

function verifyReviews(expected, trust, decisions, now = Math.floor(Date.now() / 1000)) {
  const keys = trustedKeys(expected, trust);
  assert.ok(Array.isArray(decisions) && decisions.length === Object.keys(authorities).length);
  const gates = new Map();
  for (const record of decisions) {
    authenticate(record, expected, keys, now);
    assert.ok(!gates.has(record.gate) && record.decision === "approved" && now < record.expiresAt);
    gates.set(record.gate, record.issuedAt);
  }
  const owner = gates.get("release");
  gates.delete("release");
  assert.ok(owner > Math.max(...gates.values()));
  return true;
}

// An independently retained checkpoint commits to the complete authenticated history,
// not just the current set of approvals. Canonical record JSON is newline framed.
// The operator must keep the latest checkpoint in separate trusted custody.
function checkpointFor(expected, records) {
  const digest = crypto.createHash("sha256");
  digest.update("vahedchi-review-journal-v1\0");
  digest.update(JSON.stringify([expected.commit, expected.archiveSha256, expected.scopeSha256]) + "\n");
  for (const record of records) digest.update(JSON.stringify(record) + "\n");
  return { schema: "vahedchi-review-checkpoint-v1", ...expected,
    entries: records.length, sha256: digest.digest("hex") };
}

function openJournalDirectory(directory) {
  const descriptor = openCanonicalDirectory(directory);
  try {
    const stat = fs.fstatSync(descriptor);
    assert.equal(stat.mode & 0o777, 0o700,
      "Review journal directory must be owned and mode 0700");
    privateParent(directory);
    return descriptor;
  } catch (error) {
    fs.closeSync(descriptor);
    throw error;
  }
}

function scanJournal(expected, trust, directory, now, existingDescriptor) {
  const ownsDescriptor = existingDescriptor === undefined;
  const descriptor = ownsDescriptor ? openJournalDirectory(directory) : existingDescriptor;
  try {
    assert.equal(fs.realpathSync(procFd(descriptor)), directory,
      "Review journal directory identity changed");
    const stat = fs.fstatSync(descriptor);
    assert.ok(stat.isDirectory() && stat.uid === process.getuid() &&
      (stat.mode & 0o777) === 0o700);
    const names = fs.readdirSync(procFd(descriptor)).sort();
    const filename = n => String(n).padStart(8, "0") + ".json";
    const latest = new Map(), records = [];
    const keys = trustedKeys(expected, trust);
    function accept(record) {
      authenticate(record, expected, keys, now);
      assert.ok((latest.get(record.gate)?.issuedAt ?? 0) < record.issuedAt);
      latest.set(record.gate, record);
      records.push(record);
    }
    names.forEach((name, i) => {
      assert.equal(name, filename(i));
      accept(readPrivateAt(descriptor, name));
    });
    assert.deepEqual(fs.readdirSync(procFd(descriptor)).sort(), names,
      "Review journal changed while being read");
    return { records, latest, accept, filename, directoryDescriptor: descriptor,
      close: () => { if (ownsDescriptor) fs.closeSync(descriptor); },
      checkpoint: checkpointFor(expected, records) };
  } catch (error) {
    if (ownsDescriptor) fs.closeSync(descriptor);
    throw error;
  }
}

// Initialization is explicit and allowed only for a newly created empty journal.
// Never reinitialize a previously used journal; external custody is indispensable.
function initializeCheckpoint(expected, trust, directory, now = Math.floor(Date.now() / 1000)) {
  const scanned = scanJournal(expected, trust, directory, now);
  try {
    assert.equal(scanned.records.length, 0);
    return scanned.checkpoint;
  } finally {
    scanned.close();
  }
}

function journal(expected, trust, directory, checkpoint, incoming, now = Math.floor(Date.now() / 1000)) {
  const scanned = scanJournal(expected, trust, directory, now);
  try {
    assert.deepEqual(checkpoint, scanned.checkpoint);
    if (incoming !== undefined) {
      const next = scanned.filename(scanned.records.length);
      scanned.accept(incoming);
      const descriptor = fs.openSync(procFd(scanned.directoryDescriptor) + "/" + next,
        fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
      try {
        fs.writeFileSync(descriptor, JSON.stringify(incoming) + "\n");
        fs.fsyncSync(descriptor);
      } finally { fs.closeSync(descriptor); }
      fs.fsyncSync(scanned.directoryDescriptor);
      const receipt = checkpointFor(expected, scanned.records);
      const verified = scanJournal(expected, trust, directory, now, scanned.directoryDescriptor);
      assert.deepEqual(verified.checkpoint, receipt);
      return receipt;
    }
    verifyReviews(expected, trust, [...scanned.latest.values()], now);
    const verified = scanJournal(expected, trust, directory, now, scanned.directoryDescriptor);
    assert.deepEqual(verified.checkpoint, checkpoint);
  } finally {
    scanned.close();
  }
}

// Status is informational only: authenticate the full journal and trusted checkpoint
// even when approvals are incomplete. Never emit signatures, evidence or private paths.
function summarizeReviewStatus(latest, now) {
  const gates = Object.keys(authorities).map(gate => {
    const record = latest.get(gate);
    const status = !record ? "missing" : record.decision !== "approved" ? record.decision :
      now >= record.expiresAt ? "expired" : "approved";
    return { gate, status };
  });
  const owner = gates.find(item => item.gate === "release");
  const prerequisites = gates.filter(item => item.gate !== "release");
  if (owner.status === "approved") {
    if (prerequisites.some(item => item.status !== "approved")) owner.status = "blocked";
    else if (prerequisites.some(item => latest.get(item.gate).issuedAt >= latest.get("release").issuedAt)) owner.status = "stale";
  }
  return { schema: "vahedchi-review-status-v1", ready: gates.every(item => item.status === "approved"), gates };
}

function reviewStatus(expected, trust, directory, checkpoint, now = Math.floor(Date.now() / 1000)) {
  const scanned = scanJournal(expected, trust, directory, now);
  try {
    assert.deepEqual(checkpoint, scanned.checkpoint);
    const result = summarizeReviewStatus(scanned.latest, now);
    if (result.ready) verifyReviews(expected, trust, [...scanned.latest.values()], now);
    const verified = scanJournal(expected, trust, directory, now, scanned.directoryDescriptor);
    assert.deepEqual(verified.checkpoint, checkpoint);
    return result;
  } finally {
    scanned.close();
  }
}

// Read the externally retained checkpoint, never a file inside the journal.
function readCheckpoint(file, directory) {
  assert.equal(file, fs.realpathSync(file));
  const relative = path.relative(directory, file);
  assert.ok(relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative));
  return readPrivate(file);
}

module.exports = { authorities, signedBytes, verifyReviews, readPrivate, readPrivateBytes, journal, initializeCheckpoint, reviewStatus };
if (require.main === module) {
  try {
    const [commit, archiveSha256, scopeSha256, registry, reviews, mode, checkpointFile, appendFlag, incoming, ...rest] = process.argv.slice(2);
    assert.equal(rest.length, 0);
    const expected = { commit, archiveSha256, scopeSha256 };
    const trust = readPrivate(registry);
    if (mode === "--initialize-checkpoint") {
      assert.equal(checkpointFile, undefined);
      assert.equal(appendFlag, undefined);
      assert.equal(incoming, undefined);
      console.log(JSON.stringify(initializeCheckpoint(expected, trust, reviews)));
    } else {
      assert.equal(mode, "--checkpoint");
      const checkpoint = readCheckpoint(checkpointFile, reviews);
      if (appendFlag === "--status") {
        assert.equal(incoming, undefined);
        console.log(JSON.stringify(reviewStatus(expected, trust, reviews, checkpoint)));
      } else if (appendFlag !== undefined) {
        assert.equal(appendFlag, "--append");
        assert.ok(incoming);
        console.log(JSON.stringify(journal(expected, trust, reviews, checkpoint, readPrivate(incoming))));
      } else {
        assert.equal(incoming, undefined);
        journal(expected, trust, reviews, checkpoint);
        console.log("Current signed review set and trusted journal checkpoint matched.");
      }
    }
  } catch {
    console.error("Private review processing refused.");
    process.exitCode = 1;
  }
}
