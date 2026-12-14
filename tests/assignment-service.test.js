const {createAssignmentService}=require("../src/assignment-service");
const {createScheduler}=require("../src/scheduler");
const fixture=require("../examples/synthetic-workspace.json");
function testService(createAssignmentService,engine,fixture){
  const copy=x=>JSON.parse(JSON.stringify(x));let w=copy(fixture),audits=[],count=0,locked=false,seq=0;
  w.sections.forEach(x=>{x.revision=1;x.locked=false});
  const repo={transaction(term,fn){if(locked)throw Error("lock");locked=true;try{return fn({read:()=>copy(w),commit({before,next,audit}){if(!locked)throw Error("unlocked");const n=copy(w);if(before)n.sections=n.sections.map(x=>x.id===before.id?copy(next):x);else n.sections.push(copy(next));w=n;audits.push(copy(audit));}})}finally{locked=false}}};
  const svc=createAssignmentService({repository:repo,engine,authorize:(a,t,action)=>t===fixture.term&&(a.role==="admin"||(a.role==="editor"&&["create","update","cancel"].includes(action))),makeId:()=>`NEW${++seq}`,now:()=>"2026-01-01T00:00:00Z"});
  const admin={id:"A",role:"admin"},editor={id:"E",role:"editor"},viewer={id:"V",role:"viewer"};
  const cmd=(action,rest={})=>({term:w.term,action,...rest});const test=(label,fn)=>{if(!fn())throw Error(label);count++};
  const assignment={course:"C02",instructor:"I02",day:"Monday",slot:"S01",room:"R02"};
  test("viewer cannot write",()=>!svc.execute(viewer,cmd("create",{assignment})).ok&&audits.length===0);
  test("create with audit",()=>svc.execute(editor,cmd("create",{assignment})).ok&&audits.length===1&&w.sections.length===3);
  const id=w.sections[2].id;
  test("second writer rejected on fresh read",()=>!svc.execute(editor,cmd("create",{assignment})).ok&&audits.length===1);
  test("stale edit",()=>svc.execute(editor,cmd("update",{id,expectedRevision:0,assignment})).errors[0].code==="STALE_REVISION");
  test("valid revision edit",()=>svc.execute(editor,cmd("update",{id,expectedRevision:1,assignment:{...assignment,slot:"S02"}})).ok&&w.sections[2].revision===2);
  test("editor cannot lock",()=>!svc.execute(editor,cmd("lock",{id,expectedRevision:2})).ok);
  test("admin lock",()=>svc.execute(admin,cmd("lock",{id,expectedRevision:2})).ok&&w.sections[2].locked);
  test("locked cancellation blocked",()=>!svc.execute(editor,cmd("cancel",{id,expectedRevision:3})).ok);
  test("admin unlock",()=>svc.execute(admin,cmd("unlock",{id,expectedRevision:3})).ok&&!w.sections[2].locked);
  test("demo final approval blocked",()=>!svc.execute(admin,cmd("approve",{id,expectedRevision:4})).ok);
  test("cancel releases slot",()=>svc.execute(editor,cmd("cancel",{id,expectedRevision:4})).ok&&w.sections[2].state==="cancelled"&&svc.execute(editor,cmd("create",{assignment:{...assignment,slot:"S02"}})).ok);
  test("cancelled immutable",()=>!svc.execute(admin,cmd("update",{id,expectedRevision:5,assignment})).ok);
  test("atomic mock audit count",()=>audits.length===6);
  return count;
}
console.log(testService(createAssignmentService,createScheduler,fixture)+" service tests passed");
