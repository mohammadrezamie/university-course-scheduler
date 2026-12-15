"use strict";
const assert=require("node:assert/strict");
const {createResearch}=require("./model.cjs");
const r=createResearch(),denied=fn=>assert.throws(fn,{code:"DENIED"}),stale=fn=>assert.throws(fn,{code:"STALE"});
try{
 const a=r.createWorkspace("root","Synthetic A"),b=r.createWorkspace("root","Synthetic B");
 denied(()=>r.createWorkspace("manager","Forbidden"));
 denied(()=>r.current("manager",a.id));denied(()=>r.current("manager","missing"));
 let ar=r.grant("root",a.id,1,"manager","manager").revision;
 ar=r.grant("root",a.id,ar,"delegate","representative").revision;
 ar=r.grant("root",a.id,ar,"multi","manager").revision;
 let br=r.grant("root",b.id,1,"other","manager").revision;
 br=r.grant("root",b.id,br,"multi","representative").revision;
 denied(()=>r.grant("delegate",a.id,ar,"other","manager"));
 denied(()=>r.grant("root",a.id,ar,"root","manager"));
 assert.equal(r.current("multi",a.id).role,"manager");assert.equal(r.current("multi",b.id).role,"representative");
 const one=r.createFile("manager",a.id,ar,"T","Same-term file");ar=one.revision;
 const two=r.createFile("delegate",a.id,ar,"T","Same-term file");ar=two.revision;
 assert.notEqual(one.file.id,two.file.id);
 const foreign=r.createFile("other",b.id,br,"T","Same-term file");br=foreign.revision;
 assert.equal(r.current("manager",a.id).revision,ar);
 denied(()=>r.current("manager",b.id));
 denied(()=>r.listFiles("manager",b.id,br));
 denied(()=>r.history("manager",b.id,br));
 denied(()=>r.createFile("manager",b.id,br,"T","Forbidden"));
 denied(()=>r.readFile("manager",a.id,foreign.file.id));
 denied(()=>r.readFile("manager",a.id,"unknown"));
 denied(()=>r.mutateFile("delegate",a.id,ar,foreign.file.id,1,"renameFile","Forbidden"));
 denied(()=>r.readFile("other",b.id,one.file.id));
 assert.deepEqual(r.readFile("delegate",a.id,one.file.id).file,one.file);
 // Representatives can edit manager-created files and vice versa.
 const rename=r.mutateFile("delegate",a.id,ar,one.file.id,1,"renameFile","Renamed");ar=rename.revision;
 stale(()=>r.mutateFile("manager",a.id,ar-1,one.file.id,2,"renameFile","Old workspace"));
 stale(()=>r.mutateFile("manager",a.id,ar,one.file.id,1,"renameFile","Old file"));
 const archive=r.mutateFile("manager",a.id,ar,two.file.id,1,"archiveFile");ar=archive.revision;
 assert.equal(r.readFile("delegate",a.id,two.file.id).file.state,"archived");
 assert.throws(()=>r.mutateFile("delegate",a.id,ar,two.file.id,2,"renameFile","Not allowed"),{code:"ARCHIVED"});
 // At least 200 planning files, not a hard cap. Alternate operational actors.
 const ids=new Set([one.file.id,two.file.id]);
 for(let i=0;i<200;i++){
  const created=r.createFile(i%2?"delegate":"manager",a.id,ar,"T","Synthetic "+i);
  ar=created.revision;ids.add(created.file.id);
 }
 assert.equal(ids.size,202);
 let next=null,found=[];const pinned=ar;
 do{const page=r.listFiles("manager",a.id,pinned,37,next);found.push(...page.items.map(x=>x.id));next=page.next}while(next);
 assert.deepEqual(found,[...ids].sort());
 const cursor=r.listFiles("multi",a.id,ar,1).next;
 assert.throws(()=>r.listFiles("multi",b.id,br,1,cursor),{code:"INVALID"});
 assert.throws(()=>r.listFiles("manager",a.id,ar,101),{code:"INVALID"});
 const newOther=r.createFile("other",b.id,br,"T","Independent");br=newOther.revision;
 assert.equal(r.listFiles("manager",a.id,pinned,100).revision,pinned);
 // Intra-scope revision changes invalidate cursors; revocation blocks the same actor immediately.
 ar=r.grant("root",a.id,ar,"delegate",null).revision;
 denied(()=>r.current("delegate",a.id));denied(()=>r.readFile("delegate",a.id,one.file.id));
 denied(()=>r.listFiles("delegate",a.id,pinned,1,cursor));denied(()=>r.history("delegate",a.id,ar));
 stale(()=>r.listFiles("manager",a.id,pinned,1,cursor));
 assert.equal(r.current("multi",b.id).revision,br);
 // Audit shows actual actor, operation, precise snapshots and diff, independent of revocation.
 let events=[],after=0;do{const page=r.history("manager",a.id,ar,after,50);events.push(...page.items);after=page.next}while(after!==null);
 assert.equal(events.length,ar);
 assert.deepEqual(events.map(x=>x.revision),Array.from({length:ar},(_,i)=>i+1));
 const changed=events.find(x=>x.operation==="renameFile");
 assert.equal(changed.actor_id,"delegate");assert.equal(changed.actor_role,"representative");
 assert.deepEqual(changed.before_value,one.file);assert.deepEqual(changed.after_value,rename.file);
 assert.deepEqual(changed.changed_fields,["name","revision"]);
 const revoke=events.at(-1);assert.equal(revoke.actor_id,"root");assert.equal(revoke.actor_role,"root");assert.equal(revoke.before_value.active,1);assert.equal(revoke.after_value.active,0);
 assert.ok(events.every(e=>e.workspace_id===a.id&&e.at_utc.endsWith("Z")));
 assert.equal(new Set(events.map(e=>e.event_id)).size,events.length);
 assert.throws(()=>r.db.prepare("UPDATE scope_audit SET operation='grant' WHERE workspace_id=?").run(a.id),/append-only/);
 assert.throws(()=>r.db.prepare("DELETE FROM scope_audit WHERE workspace_id=?").run(a.id),/append-only/);
 // Inject a failed audit write; file and scope revision must both roll back.
 r.db.exec("CREATE TRIGGER reject_test_audit BEFORE INSERT ON scope_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END");
 assert.throws(()=>r.createFile("manager",a.id,ar,"T","Rollback"),/synthetic audit failure/);
 assert.equal(r.current("manager",a.id).revision,ar);
 assert.equal(r.db.prepare("SELECT count(*) n FROM planning_files WHERE workspace_id=?").get(a.id).n,202);
 assert.equal(r.db.prepare("SELECT count(*) n FROM scope_audit WHERE workspace_id=?").get(a.id).n,ar);
 r.db.exec("DROP TRIGGER reject_test_audit");
 // Database-level relationship blocks cross-scope file references.
 assert.throws(()=>r.db.prepare("INSERT INTO scope_audit VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(a.id,ar+1,"forged","root","root",new Date().toISOString(),"renameFile",foreign.file.id,foreign.file.id,"null","null","[]"),/FOREIGN KEY/);
 assert.equal(r.db.prepare("PRAGMA foreign_key_check").all().length,0);
 console.log("Workspace scope contract passed: 2 workspaces, 5 principals, 202+2 independent files, scoped cursor, revocation, exact audit and rollback.");
}finally{r.close()}
