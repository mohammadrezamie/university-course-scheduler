'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {authorities, signedBytes, initializeCheckpoint, journal, reviewStatus, verifyReviews} = require('../scripts/review-gates.cjs');
const expected = {commit:'a'.repeat(40), archiveSha256:'b'.repeat(64),scopeSha256:'c'.repeat(64)};
const trust = {}, keys = {};
for (const role of new Set(Object.values(authorities))) {
  const pair = crypto.generateKeyPairSync('ed25519'); keys[role]=pair.privateKey; trust[role]=pair.publicKey.export({type:'spki',format:'pem'});
}
const gates = Object.keys(authorities);
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'synthetic-status-crosscheck-'));
let cases = 0, checks = 0;
try {
 for (const changed of gates) for (const mode of ['missing','rejected','withdrawn','expired','renewed','complete']) {
  const dir=path.join(root,String(cases++)); fs.mkdirSync(dir,{mode:0o700});
  let checkpoint=initializeCheckpoint(expected,trust,dir,100), latest=new Map();
  function append(gate,decision,issuedAt,expiresAt) {
   const record={schema:'vahedchi-review-v1',gate,decision,...expected,evidenceSha256:'d'.repeat(64),issuedAt,expiresAt};
   record.signature=crypto.sign(null,signedBytes(record),keys[authorities[gate]]).toString('hex');
   checkpoint=journal(expected,trust,dir,checkpoint,record,100); latest.set(gate,record);
  }
  for(const gate of gates) {
   if(gate===changed&&mode==='missing') continue;
   const issue=gate==='release'?20:10;
   append(gate,gate===changed&&['rejected','withdrawn'].includes(mode)?mode:'approved',issue,gate===changed&&mode==='expired'?50:200);
  }
  if(mode==='renewed') append(changed,'approved',30,200);
  const snapshot=()=>fs.readdirSync(dir).sort().map(n=>[n,fs.readFileSync(path.join(dir,n),'utf8')]);
  const before=snapshot();
  const result=reviewStatus(expected,trust,dir,checkpoint,100);
  let valid=true; try {verifyReviews(expected,trust,[...latest.values()],100)} catch {valid=false;}
  assert.equal(result.ready,valid); checks++;
  assert.equal(result.gates.length,11); checks++;
  assert.deepEqual(snapshot(),before); checks++;
  assert.deepEqual(Object.keys(result).sort(),['gates','ready','schema']); checks++;
  assert.ok(result.gates.every(x=>Object.keys(x).sort().join(',')==='gate,status')); checks++;
  const actual=result.gates.find(x=>x.gate===changed).status;
  assert.equal(actual,mode==='complete'||mode==='renewed'?'approved':mode); checks++;
  if(changed!=='release') {const owner=result.gates.find(x=>x.gate==='release'); assert.equal(owner.status,mode==='complete'?'approved':mode==='renewed'?'stale':'blocked'); checks++;}
  assert.throws(()=>reviewStatus(expected,trust,dir,{...checkpoint,sha256:'0'.repeat(64)},100));checks++;
 }
 console.log(`${cases} synthetic journal scenarios, ${checks} assertions passed; readiness parity, read-only inspection, stale/invalid checkpoint denial.`);
}finally{fs.rmSync(root,{recursive:true,force:true});}
