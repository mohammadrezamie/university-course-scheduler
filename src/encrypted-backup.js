"use strict";

// Local synthetic backup envelope. No automatic storage service or key provisioning.
// The caller supplies an independent, randomly generated 32-byte key from private storage.
const { createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");
const { openSync, closeSync, fstatSync, readSync, writeFileSync, fsyncSync, constants } = require("node:fs");
const { exportSnapshotRecord, validateSnapshotRecord, restoreSnapshotRecord } = require("./transactional-store");

const MAGIC = Buffer.from("VCHBK001", "ascii");
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + NONCE_BYTES + TAG_BYTES;
const MAX_BYTES = 100_000_000;

function fail(code, message) { return Object.assign(new Error(message), { code }); }

function requireKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw fail("INVALID_BACKUP_KEY", "A 32-byte backup key is required.");
  }
}

function seal(record, key, magic = MAGIC) {
  const nonce = randomBytes(NONCE_BYTES);
  const data = Buffer.from(JSON.stringify({ format: 1, createdAt: new Date().toISOString(), record }), "utf8");
  try {
    if (data.length + HEADER_BYTES > MAX_BYTES) throw fail("BACKUP_TOO_LARGE", "Backup exceeds size limit.");
    const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG_BYTES });
    cipher.setAAD(magic);
    const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
    return Buffer.concat([magic, nonce, cipher.getAuthTag(), ciphertext]);
  } finally { data.fill(0); }
}

function readBounded(file) {
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size <= HEADER_BYTES || stat.size > MAX_BYTES) {
      throw fail("INVALID_BACKUP", "Invalid backup size or file type.");
    }
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const n = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (!n) throw fail("INVALID_BACKUP", "Truncated backup.");
      offset += n;
    }
    if (readSync(fd, Buffer.alloc(1), 0, 1, null)) throw fail("INVALID_BACKUP", "Backup changed while reading.");
    return bytes;
  } finally { closeSync(fd); }
}

function unseal(bytes, key, codec, magic = MAGIC, validate = record => validateSnapshotRecord(record, codec)) {
  if (!bytes.subarray(0, MAGIC.length).equals(magic)) {
    throw fail("INVALID_BACKUP", "Unknown encrypted backup format.");
  }
  const nonce = bytes.subarray(MAGIC.length, MAGIC.length + NONCE_BYTES);
  const tag = bytes.subarray(MAGIC.length + NONCE_BYTES, HEADER_BYTES);
  let first, last, plain;
  try {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG_BYTES });
      decipher.setAAD(magic);
      decipher.setAuthTag(tag);
      first = decipher.update(bytes.subarray(HEADER_BYTES));
      last = decipher.final(); // authenticate before parsing or restoring anything
    } catch {
      throw fail("BACKUP_AUTH_FAILED", "Backup authentication failed.");
    }
    plain = Buffer.concat([first, last]);
    let envelope;
    try { envelope = JSON.parse(plain.toString("utf8")); }
    catch { throw fail("INVALID_BACKUP", "Invalid authenticated backup."); }
    if (envelope?.format !== 1 || typeof envelope.createdAt !== "string" ||
        !Number.isFinite(Date.parse(envelope.createdAt))) {
      throw fail("INVALID_BACKUP", "Unsupported backup envelope.");
    }
    validate(envelope.record);
    return envelope;
  } finally {
    first?.fill(0); last?.fill(0); plain?.fill(0);
  }
}

function manifest(envelope) {
  const { version, revision, checksum } = envelope.record;
  return { format: 1, createdAt: envelope.createdAt, version, revision, checksum };
}

function verifyEncryptedBackup(file, key, codec) {
  requireKey(key);
  return manifest(unseal(readBounded(file), key, codec));
}

function createEncryptedBackup(source, destination, key, codec) {
  requireKey(key);
  const record = exportSnapshotRecord(source, codec);
  const bytes = seal(record, key);
  // Exclusive file creation; incomplete encrypted output may remain after a write failure.
  const fd = openSync(destination, "wx", 0o600);
  try { writeFileSync(fd, bytes); fsyncSync(fd); }
  finally { closeSync(fd); }
  const verified = verifyEncryptedBackup(destination, key, codec);
  if (verified.version !== record.version || verified.revision !== record.revision ||
      verified.checksum !== record.checksum) {
    throw fail("BACKUP_MISMATCH", "Written backup does not match the source snapshot.");
  }
  return verified;
}

function restoreEncryptedBackup(backup, destination, key, codec) {
  requireKey(key);
  const envelope = unseal(readBounded(backup), key, codec);
  restoreSnapshotRecord(destination, codec, envelope.record);
  return manifest(envelope);
}

// Separate authenticated format for the coordinated two-store recovery set.
const PAIR_MAGIC=Buffer.from("VCHPAIR1","ascii");
const {DatabaseSync}=require("node:sqlite");
const {lstatSync,realpathSync,mkdirSync}=require("node:fs");
const {join,resolve}=require("node:path");
const {exportAccountRecord,validateAccountRecord,restoreAccountRecord}=require("./local-accounts");
function validatePair(record,codec){
 if(!record||Object.keys(record).length!==2||!Object.hasOwn(record,"domain")||!Object.hasOwn(record,"accounts"))throw fail("INVALID_PAIR","Invalid recovery set.");
 validateSnapshotRecord(record.domain,codec);validateAccountRecord(record.accounts);
}
function pairManifest(envelope){
 const {domain,accounts}=envelope.record;
 return {format:"coordinated-1",createdAt:envelope.createdAt,domainVersion:domain.version,revision:domain.revision,checksum:domain.checksum,accountCount:accounts.accounts.length,auditCount:accounts.audit.length};
}
function readPair(file,key,codec){
 requireKey(key);return unseal(readBounded(file),key,codec,PAIR_MAGIC,record=>validatePair(record,codec));
}
function verifyCoordinatedBackup(file,key,codec){return pairManifest(readPair(file,key,codec));}
function withWriteBarriers(workspace,accounts,fn){
 // A stopped single writer is still an operator prerequisite. These reserved SQLite locks
 // exclude cooperative SQLite writes during both logical reads; they do not prove shutdown.
 const paths=[workspace,accounts].map(p=>{const stat=lstatSync(p);if(!stat.isFile()||realpathSync(p)!==resolve(p))throw fail("INVALID_SOURCE","Canonical existing private files required.");return {p,stat};});
 if(paths[0].stat.dev===paths[1].stat.dev&&paths[0].stat.ino===paths[1].stat.ino)throw fail("INVALID_SOURCE","Separate databases required.");
 const dbs=[];
 try{
  for(const {p} of paths){const db=new DatabaseSync(p);dbs.push(db);db.exec("PRAGMA busy_timeout=1000; PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE;");}
  return fn();
 }finally{for(const db of dbs.reverse()){try{db.exec("ROLLBACK");}catch{}db.close();}}
}
function createCoordinatedBackup(workspace,accounts,destination,key,codec){
 requireKey(key);
 const record=withWriteBarriers(workspace,accounts,()=>({domain:exportSnapshotRecord(workspace,codec),accounts:exportAccountRecord(accounts)}));
 validatePair(record,codec);
 const bytes=seal(record,key,PAIR_MAGIC);
 const fd=openSync(destination,"wx",0o600);
 try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
 const verified=readPair(destination,key,codec);
 if(JSON.stringify(verified.record)!==JSON.stringify(record))throw fail("BACKUP_MISMATCH","Written recovery set differs.");
 return pairManifest(verified);
}
function restoreCoordinatedBackup(backup,newDirectory,key,codec){
 const envelope=readPair(backup,key,codec); // authenticate and validate both before creating any file
 mkdirSync(newDirectory,{mode:0o700}); // exclusive; never restore in place
 restoreSnapshotRecord(join(newDirectory,"workspace.sqlite"),codec,envelope.record.domain);
 restoreAccountRecord(join(newDirectory,"accounts.sqlite"),envelope.record.accounts);
 return pairManifest(envelope);
}
module.exports = { createEncryptedBackup, verifyEncryptedBackup, restoreEncryptedBackup, createCoordinatedBackup, verifyCoordinatedBackup, restoreCoordinatedBackup };
