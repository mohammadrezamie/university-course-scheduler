"use strict";
// Local synthetic accounts. Generated 256-bit credentials, no public registration.
const {DatabaseSync}=require("node:sqlite");
const {openSync,closeSync,lstatSync}=require("node:fs");
const {randomBytes,createHash,timingSafeEqual}=require("node:crypto");
const hash=(salt,secret)=>createHash("sha256").update(salt).update(secret).digest("hex");
const random=()=>randomBytes(32).toString("hex");
const fail=(code,message)=>Object.assign(new Error(message),{code});
const denied=()=>fail("DENIED","دسترسی ندارید.");
function username(value){
 if(typeof value!=="string"||!/^[a-z][a-z0-9._-]{2,39}$/.test(value))throw fail("INVALID_USER","نام کاربری لاتین نامعتبر است.");
 return value;
}
function configure(db){db.exec("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;");}
function tx(db,fn){db.exec("BEGIN IMMEDIATE");try{const result=fn();db.exec("COMMIT");return result;}catch(e){try{db.exec("ROLLBACK");}catch{}throw e;}}
function insert(db,name,role){
 const secret=random(),salt=random();
 db.prepare("INSERT INTO accounts VALUES (?,?,?,?,?,1,1)").run(random(),name,role,salt,hash(salt,secret));
 return {username:name,secret};
}
function createSchema(db){db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY,username TEXT UNIQUE NOT NULL,role TEXT NOT NULL CHECK(role IN ('root','member')),salt TEXT NOT NULL,digest TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN(0,1)),generation INTEGER NOT NULL CHECK(generation>=1)) STRICT;
  CREATE UNIQUE INDEX one_root ON accounts(role) WHERE role='root';
  CREATE TABLE account_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,operation TEXT NOT NULL,target TEXT NOT NULL,time TEXT NOT NULL) STRICT;
  PRAGMA user_version=1;`);}
function initializeAccounts(file,rootName){
 username(rootName);
 const fd=openSync(file,"wx",0o600);closeSync(fd);
 const db=new DatabaseSync(file);
 try{configure(db);return tx(db,()=>{
  createSchema(db);
  return insert(db,rootName,"root");
 });}finally{db.close();}
}
function openAccounts(file){
 if(!lstatSync(file).isFile())throw Error("Invalid account database.");
 const db=new DatabaseSync(file);
 try{configure(db);if(db.prepare("PRAGMA user_version").get().user_version!==1||db.prepare("SELECT count(*) n FROM accounts WHERE role='root' AND active=1").get().n!==1)throw Error("Invalid account database.");}catch(e){db.close();throw e;}
 const sessions=new Map(),lifetime=8*60*60*1000;
 let attempts=0,windowStart=Date.now();
 const revoke=id=>{for(const [key,s] of sessions)if(s.id===id)sessions.delete(key);};
 const get=id=>db.prepare("SELECT * FROM accounts WHERE id=?").get(id);
 const publicRow=row=>({id:row.id,username:row.username,role:row.role,active:row.active===1});
 const sessionKey=token=>hash("session:",token);
 function identity(token){
  if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))return null;
  const key=sessionKey(token),s=sessions.get(key);
  if(!s)return null;
  const row=get(s.id);
  if(!row||row.active!==1||row.generation!==s.generation||s.expires<=Date.now()){sessions.delete(key);return null;}
  return publicRow(row);
 }
 function login(name,secret){
  const now=Date.now();if(now-windowStart>=60000){windowStart=now;attempts=0;}
  if(++attempts>20)throw fail("RATE_LIMIT","تعداد تلاش زیاد است؛ یک دقیقه دیگر امتحان کنید.");
  const row=typeof name==="string"&&name.length<=40?db.prepare("SELECT * FROM accounts WHERE username=?").get(name):null;
  const valid=typeof secret==="string"&&/^[a-f0-9]{64}$/.test(secret);
  const digest=hash(row?.salt||"invalid",valid?secret:"invalid");
  const expected=row?.digest||"0".repeat(64);
  if(!valid||!row||row.active!==1||!timingSafeEqual(Buffer.from(digest),Buffer.from(expected)))throw fail("LOGIN_FAILED","نام کاربری یا رمز نامعتبر است.");
  for(const [key,s] of sessions)if(s.expires<=now)sessions.delete(key);
  if(sessions.size>=500)throw fail("SESSION_LIMIT","سقف نشست‌های فعال تکمیل است.");
  const token=random();sessions.set(sessionKey(token),{id:row.id,generation:row.generation,expires:now+lifetime});return token;
 }
 function manage(token,operation,name){
  let revokedId=null;
  const result=tx(db,()=>{
   const actor=identity(token);if(actor?.role!=="root")throw denied();
   if(operation==="list")return db.prepare("SELECT * FROM accounts ORDER BY username").all().map(publicRow);
   username(name);let result;
   if(db.prepare("SELECT count(*) n FROM account_audit").get().n>=100000)throw fail("AUDIT_LIMIT","سقف تاریخچه حساب‌ها تکمیل است.");
   if(operation==="create"){
    if(db.prepare("SELECT count(*) n FROM accounts").get().n>=100)throw fail("ACCOUNT_LIMIT","سقف حساب‌ها تکمیل است.");
    result=insert(db,name,"member");
   }else{
    const row=db.prepare("SELECT * FROM accounts WHERE username=?").get(name);
    if(!row||row.role!=="member")throw denied();
    if(row.generation>=Number.MAX_SAFE_INTEGER)throw fail("GENERATION_LIMIT","سقف نسل اعتبارنامه تکمیل است.");
    if(operation==="reset"){
     const secret=random(),salt=random();db.prepare("UPDATE accounts SET salt=?,digest=?,generation=generation+1 WHERE id=?").run(salt,hash(salt,secret),row.id);
     result={username:name,secret};
    }else if(operation==="disable"||operation==="enable"){
     db.prepare("UPDATE accounts SET active=?,generation=generation+1 WHERE id=?").run(operation==="enable"?1:0,row.id);
     result={ok:true};
    }else throw denied();
    revokedId=row.id;
   }
   db.prepare("INSERT INTO account_audit(actor,operation,target,time) VALUES (?,?,?,?)").run(actor.id,operation,name,new Date().toISOString());
   return result;
  });
  // Revoke only after a successful durable commit. No stale entries consume session capacity.
  if(revokedId)revoke(revokedId);
  return result;
 }
 return {login,identity,manage,logout(token){if(typeof token==="string")sessions.delete(sessionKey(token));},close(){sessions.clear();db.close();}};
}
// Offline logical account records contain credential verifiers, never plaintext credentials or sessions.
const hex=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const safeInt=value=>Number.isSafeInteger(value)&&value>=1;
function exactKeys(value,keys){return value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));}
function validateAccountRecord(record){
 if(!exactKeys(record,["version","accounts","audit"])||record.version!==1||!Array.isArray(record.accounts)||record.accounts.length<1||record.accounts.length>100||!Array.isArray(record.audit)||record.audit.length>100000)throw Error("Invalid account recovery record.");
 const ids=new Set(),names=new Map();let root;
 for(const row of record.accounts){
  if(!exactKeys(row,["id","username","role","salt","digest","active","generation"])||!hex(row.id)||!hex(row.salt)||!hex(row.digest)||!["root","member"].includes(row.role)||![0,1].includes(row.active)||!safeInt(row.generation)||ids.has(row.id)||names.has(row.username))throw Error("Invalid account recovery row.");
  username(row.username);ids.add(row.id);names.set(row.username,row);
  if(row.role==="root"){if(root||row.active!==1)throw Error("Invalid protected root.");root=row;}
 }
 if(!root)throw Error("Missing protected root.");
 let previous=0;
 for(const row of record.audit){
  if(!exactKeys(row,["id","actor","operation","target","time"])||!safeInt(row.id)||row.id<=previous||typeof row.time!=="string"||!Number.isFinite(Date.parse(row.time))||!names.has(row.target))throw Error("Invalid account audit.");
  const recovery=row.operation==="offline-root-recovery";
  if(recovery?(row.actor!=="offline-operator"||row.target!==root.username):(row.actor!==root.id||!["create","reset","disable","enable"].includes(row.operation)||names.get(row.target).role!=="member"))throw Error("Invalid account audit actor or operation.");
  previous=row.id;
 }
 return root;
}
function readAccountRecord(db){
 if(db.prepare("PRAGMA user_version").get().user_version!==1)throw Error("Unsupported account schema.");
 if(db.prepare("PRAGMA quick_check").all().some(x=>x.quick_check!=="ok"))throw Error("Invalid account database integrity.");
 if(db.prepare("SELECT count(*) n FROM accounts").get().n>100||db.prepare("SELECT count(*) n FROM account_audit").get().n>100000)throw Error("Account recovery limit exceeded.");
 const record={version:1,accounts:db.prepare("SELECT id,username,role,salt,digest,active,generation FROM accounts ORDER BY id").all().map(x=>({...x})),audit:db.prepare("SELECT id,actor,operation,target,time FROM account_audit ORDER BY id").all().map(x=>({...x}))};
 validateAccountRecord(record);return record;
}
function exportAccountRecord(file){
 if(!lstatSync(file).isFile())throw Error("Invalid account database.");
 const db=new DatabaseSync(file,{readOnly:true});
 try{db.exec("PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF; BEGIN;");const result=readAccountRecord(db);db.exec("COMMIT");return result;}finally{db.close();}
}
function restoreAccountRecord(file,record){
 validateAccountRecord(record);
 const fd=openSync(file,"wx",0o600);closeSync(fd);
 const db=new DatabaseSync(file);
 try{configure(db);tx(db,()=>{createSchema(db);
  const add=db.prepare("INSERT INTO accounts VALUES (?,?,?,?,?,?,?)");
  for(const x of record.accounts)add.run(x.id,x.username,x.role,x.salt,x.digest,x.active,x.generation);
  const audit=db.prepare("INSERT INTO account_audit(id,actor,operation,target,time) VALUES (?,?,?,?,?)");
  for(const x of record.audit)audit.run(x.id,x.actor,x.operation,x.target,x.time);
 });}finally{db.close();}
 if(JSON.stringify(exportAccountRecord(file))!==JSON.stringify(record))throw Error("Account restore mismatch.");
}
// Intended only for a stopped, privately controlled installation. Never creates or promotes an account.
function recoverRootOffline(file,expectedId){
 if(!hex(expectedId)||!lstatSync(file).isFile())throw Error("Invalid root recovery request.");
 const db=new DatabaseSync(file);
 try{configure(db);return tx(db,()=>{
  const record=readAccountRecord(db),root=validateAccountRecord(record);
  if(root.id!==expectedId||root.generation>=Number.MAX_SAFE_INTEGER||record.audit.length>=100000)throw Error("Root recovery refused.");
  const secret=random(),salt=random();
  db.prepare("UPDATE accounts SET salt=?,digest=?,generation=generation+1 WHERE id=? AND role='root' AND active=1").run(salt,hash(salt,secret),root.id);
  db.prepare("INSERT INTO account_audit(actor,operation,target,time) VALUES (?,?,?,?)").run("offline-operator","offline-root-recovery",root.username,new Date().toISOString());
  return {username:root.username,secret};
 });}finally{db.close();}
}
module.exports={initializeAccounts,openAccounts,exportAccountRecord,validateAccountRecord,restoreAccountRecord,recoverRootOffline};
