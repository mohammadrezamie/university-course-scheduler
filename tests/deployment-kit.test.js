"use strict";
const assert=require("node:assert/strict"),{mkdtempSync,writeFileSync,rmSync,readFileSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path"),{randomBytes}=require("node:crypto");
const {healthConfig,probe}=require("../deploy/check-health.cjs");
const {initializeAccounts}=require("../src/local-accounts"),{initializeLocalWorkspace}=require("../src/local-workspace"),{startLocalServer}=require("../src/local-server");
async function main(){
 const dir=mkdtempSync(join(tmpdir(),"vahedchi-deploy-")),file=join(dir,"workspace.sqlite"),accounts=join(dir,"accounts.sqlite"),secretFile=join(dir,"proxy.secret");
 const secret=randomBytes(32).toString("hex"),origin="https://vahedchi.ir";let server;
 try{
  writeFileSync(secretFile,secret,{mode:0o600});
  initializeLocalWorkspace(file);initializeAccounts(accounts,"owner");
  server=await startLocalServer(file,{accountsFile:accounts,shared:{origin,proxySecret:secret}});
  const env={VAHEDCHIN_HTTPS_ORIGIN:origin,VAHEDCHIN_PORT:new URL(server.url).port,VAHEDCHIN_PROXY_SECRET_FILE:secretFile};
  assert.throws(()=>healthConfig({...env,VAHEDCHIN_HTTPS_ORIGIN:"http://vahedchi.ir"}));
  assert.equal(await probe(healthConfig(env)),true);
  await assert.rejects(probe({...healthConfig(env),secret:randomBytes(32).toString("hex")}));
  await server.close();server=null;await assert.rejects(probe(healthConfig(env)));
  const unit=readFileSync(join(__dirname,"../deploy/vahedchi-scheduler.service"),"utf8");
  assert.ok(unit.includes("User=vahedchi-scheduler")&&unit.includes("ProtectSystem=strict")&&unit.includes("ReadWritePaths=/var/lib/vahedchi-scheduler"));
  assert.ok(!unit.includes("ExecStartPre="));
  const proxy=readFileSync(join(__dirname,"../deploy/nginx/vahedchi.ir.conf.template"),"utf8");
  assert.ok(proxy.includes("deny all;")&&proxy.includes("127.0.0.1:8765")&&proxy.includes("location = /healthz { return 404; }"));
  console.log("6 deployment-kit checks passed");
 }finally{if(server)await server.close();rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
