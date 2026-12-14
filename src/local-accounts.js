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
function initializeAccounts(file,rootName){
 username(rootName);
 const fd=openSync(file,"wx",0o600);closeSync(fd);
 const db=new DatabaseSync(file);
 try{configure(db);return tx(db,()=>{
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY,username TEXT UNIQUE NOT NULL,role TEXT NOT NULL CHECK(role IN ('root','member')),salt TEXT NOT NULL,digest TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN(0,1)),generation INTEGER NOT NULL CHECK(generation>=1)) STRICT;
  CREATE UNIQUE INDEX one_root ON accounts(role) WHERE role='root';
  CREATE TABLE account_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,operation TEXT NOT NULL,target TEXT NOT NULL,time TEXT NOT NULL) STRICT;
  PRAGMA user_version=1;`);
  return insert(db,rootName,"root");
 });}finally{db.close();}
}
function openAccounts(file){
 if(!lstatSync(file).isFile())throw Error("Invalid account database.");
 const db=new DatabaseSync(file);
 try{configure(db);if(db.prepare("PRAGMA user_version").get().user_version!==1||db.prepare("SELECT count(*) n FROM accounts WHERE role='root' AND active=1").get().n!==1)throw Error("Invalid account database.");}catch(e){db.close();throw e;}
 const sessions=new Map(),lifetime=8*60*60*1000;
 let attempts=0,windowStart=Date.now();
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
  return tx(db,()=>{
   const actor=identity(token);if(actor?.role!=="root")throw denied();
   if(operation==="list")return db.prepare("SELECT * FROM accounts ORDER BY username").all().map(publicRow);
   username(name);let result;
   if(operation==="create"){
    if(db.prepare("SELECT count(*) n FROM accounts").get().n>=100)throw fail("ACCOUNT_LIMIT","سقف حساب‌ها تکمیل است.");
    result=insert(db,name,"member");
   }else{
    const row=db.prepare("SELECT * FROM accounts WHERE username=?").get(name);
    if(!row||row.role!=="member")throw denied();
    if(operation==="reset"){
     const secret=random(),salt=random();db.prepare("UPDATE accounts SET salt=?,digest=?,generation=generation+1 WHERE id=?").run(salt,hash(salt,secret),row.id);
     result={username:name,secret};
    }else if(operation==="disable"||operation==="enable"){
     db.prepare("UPDATE accounts SET active=?,generation=generation+1 WHERE id=?").run(operation==="enable"?1:0,row.id);
     result={ok:true};
    }else throw denied();
   }
   db.prepare("INSERT INTO account_audit(actor,operation,target,time) VALUES (?,?,?,?)").run(actor.id,operation,name,new Date().toISOString());
   return result;
  });
 }
 return {login,identity,manage,logout(token){if(typeof token==="string")sessions.delete(sessionKey(token));},close(){sessions.clear();db.close();}};
}
module.exports={initializeAccounts,openAccounts};
