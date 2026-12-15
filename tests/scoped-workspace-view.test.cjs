"use strict";
const assert=require("node:assert/strict"),{scopeOverview,studentAgenda,filterFilePage,createScopedBrowserClient,offeringCapacityView}=require("../research/laravel-rust-storage/browser/client");
const s={session:true,stale:false,file:{id:"a",archived:false},term:{archived:false},details:{courses:[{}],instructors:[{}],offerings:[{}],sessions:[{state:"draft"},{state:"cancelled"}],demand:[{requested:0,draftGroups:1},{requested:3,draftGroups:1},{requested:null,draftGroups:10}],pages:{demand:[null,"next"]},more:{demand:"next2"}}};
assert.deepEqual(scopeOverview(s).demand,{known:2,unknown:1,requested:3,assigned:2,remaining:2,excess:1,page:2,more:true});assert.equal(scopeOverview(s).contextSessions,1);assert.equal(scopeOverview({...s,stale:true}),null);assert.equal(scopeOverview({...s,session:false}),null);
const p={file:"a",course:"c",name:"Synthetic course",privateQuality:99},x=(id,a,b)=>({id,day:0,startMinute:a,endMinute:b,instructor:"Synthetic teacher",room:"Synthetic room",courses:[{file:"a",course:"c"}],privateApproval:"never project"});
const report={schema:"scoped-report-v1",audience:"student",publicationAllowed:false,file:"a",termLabel:"Synthetic term",fileLabel:"Synthetic file",revision:4,offerings:[{id:"g",groupNumber:"007",participants:[p],sessions:[x("1",480,540),x("2",500,600),x("3",600,630),{...x("4",700,730),day:6}]}],externalDeliveries:[{id:"e",name:"Synthetic external",direction:"outbound",status:"confirmed",resourceBooking:false,day:1,startMinute:420,endMinute:450}]};
const v=studentAgenda(report);assert.equal(v.count,5);assert.equal(v.start,420);assert.equal(v.days.length,7);assert.deepEqual(v.days[0].sessions.map(x=>[x.lane,x.lanes]),[[0,2],[1,2],[0,1]]);assert.equal(v.days[0].sessions[0].group,"007");assert.equal(v.days[1].sessions[0].external,true);assert.ok(!JSON.stringify(v).includes("private"));assert.equal(v.days[6].sessions.length,1);
for(const edit of [r=>r.audience="education",r=>r.publicationAllowed=true,r=>r.offerings[0].participants[0].file="other",r=>r.offerings[0].sessions[0].courses[0].file="other",r=>r.offerings[0].sessions[1].id="1",r=>r.offerings[0].sessions[0].endMinute=1500,r=>r.externalDeliveries[0].resourceBooking=true]){const r=structuredClone(report);edit(r);assert.throws(()=>studentAgenda(r));}
console.log("Scoped workspace overview and student agenda: bounded page metrics, unknown/zero, interval lanes, nonlocal/privacy/duplicate denial passed.");

const fileRows=[{id:"1",name:"کلاس ۱۲۳"},{id:"2",name:"عربي يک"},{id:"3",name:"Other"}];assert.deepEqual(filterFilePage(fileRows,"كلاس 123").map(x=>x.id),["1"]);assert.deepEqual(filterFilePage(fileRows,"عربی یک").map(x=>x.id),["2"]);assert.equal(filterFilePage(fileRows,"none").length,0);assert.equal(filterFilePage(fileRows,"").length,3);
(async()=>{let revision=1,cycle=false,deny=false,calls=0;const rows=Array.from({length:205},(_,i)=>({id:String(i),name:"Synthetic "+i,revision:1,archived:false}));const response=(body,status=200)=>({ok:status===200,status,headers:{get:k=>k==="cache-control"?"no-store":"application/json"},text:async()=>JSON.stringify(body)});const client=createScopedBrowserClient(async(path,opt)=>{calls++;const b=JSON.parse(opt.body);if(path.endsWith("/auth/login"))return response({ok:true});if(path.endsWith("/auth/logout"))return response({ok:true});if(path.endsWith("/workspace/page"))return response({globalRole:"member",items:[{id:"w",name:"W",revision,role:"manager"}]});if(path.endsWith("/term/page"))return response({revision,items:[{id:"t",name:"T",revision:1,archived:false}]});if(path.endsWith("/files")){if(deny)return response({},403);if(b.expectedRevision!==revision)return response({},409);const i=b.cursor?Number(b.cursor.after)+1:0;const items=rows.slice(i,i+50);return response({revision,termRevision:1,files:items,cursor:i+50<rows.length?{space:"w",term:"t",revision,termRevision:1,after:cycle?"49":items.at(-1).id}:null});}throw Error(path);});await client.login("u","p");await client.chooseWorkspace("w");await client.chooseTerm("t");const seen=[];for(;;){const s=client.state();seen.push(...s.files.map(x=>x.id));if(!s.fileCursor)break;await client.nextFiles();}assert.equal(client.state().filePage,5);assert.equal(new Set(seen).size,205);await client.previousFiles();assert.equal(client.state().filePage,4);assert.equal(client.state().files[0].id,"150");await client.firstFiles();assert.equal(client.state().filePage,1);const before=calls;await assert.rejects(client.previousFiles());assert.equal(calls,before);await client.nextFiles();revision++;await assert.rejects(client.previousFiles(),e=>e.status===409);assert.equal(client.state().filePage,0);assert.equal(client.state().files.length,0);await client.refresh();await client.chooseWorkspace("w");await client.chooseTerm("t");cycle=true;await assert.rejects(client.nextFiles(),e=>e.transport===true);assert.equal(client.state().files.length,0);cycle=false;await client.refresh();await client.chooseWorkspace("w");await client.chooseTerm("t");deny=true;await assert.rejects(client.nextFiles(),e=>e.status===403);assert.equal(client.state().session,false);assert.equal(client.state().filePage,0);console.log("Scoped file pagination: 205 identities, previous/first, stale, cyclic cursor and revoked denial passed ("+calls+" mock requests).");})().catch(e=>{console.error(e);process.exitCode=1;});

const part=(file,course,seats)=>({file,course,name:"Synthetic "+course,code:course,programLabel:"P",cohortLabel:"C",theory100:150,practical100:50,seats,coverage:"pending",approvalRef:null,approver:null});const capFixture={id:"o",revision:1,state:"draft",publicationAllowed:false,institutionApproved:false,physicalOfferings:1,participants:[part("a","c",0),part("b","d",null)],capacity:{physicalCapacity:30,knownAllocated:0,unknownAllocations:1,unallocated:null},components:[],unboundDraftSessions:0,review:null};const capModel=offeringCapacityView(capFixture);assert.equal(capModel.capacity,30);assert.equal(capModel.known,0);assert.equal(capModel.unknown,1);assert.equal(capModel.unallocated,null);assert.equal(capModel.editable,true);assert.equal(offeringCapacityView({...capFixture,unboundDraftSessions:1}).editable,false);assert.throws(()=>offeringCapacityView({...capFixture,capacity:{...capFixture.capacity,unallocated:30}}));assert.throws(()=>offeringCapacityView({...capFixture,physicalOfferings:2}));console.log("Scoped capacity: zero, unknown, single physical group and active-session refusal passed.");

(async()=>{
 let revision=10,fr={a:5,b:6},calls=0,writes=0,broken=false;
 let o=structuredClone(capFixture);
 o.participants[1]={...o.participants[1],coverage:"common",approvalRef:"Synthetic evidence",approver:"Synthetic reviewer"};
 o.review={responsibleDepartment:"Synthetic department",participants:[{file:"a",course:"c",sourceDepartment:null},{file:"b",course:"d",sourceDepartment:"Synthetic source"}],institutionApproved:false};
 const row=id=>({id,name:"Synthetic "+id,revision:fr[id],archived:false});
 const response=body=>({ok:true,status:200,headers:{get:k=>k==="cache-control"?"no-store":"application/json"},text:async()=>JSON.stringify(body)});
 const fetcher=async(path,opt)=>{
  calls++;const b=JSON.parse(opt.body),q=path.replace(/^\/scoped\/v1\//,""),stamp={revision,termRevision:1,fileRevision:fr.a};
  if(path.endsWith("/auth/login"))return response({ok:true});
  if(q==="workspace/page")return response({globalRole:"member",items:[{id:"w",name:"W",role:"manager",revision}]});
  if(q==="term/page")return response({revision,items:[{id:"t",name:"T",revision:1,archived:false}]});
  if(q==="files")return response({revision,termRevision:1,cursor:null,files:["a","b"].map(row)});
  if(q==="file/read")return response({...stamp,termArchived:false,file:row(b.id)});
  if(q==="catalog/page"||q==="demand/page")return response({...stamp,items:[]});
  if(q==="teaching/context/read")return response({...stamp,context:{id:"ctx",name:"Context",files:["a","b"].map(file=>({file,revision:fr[file],archived:false})),rooms:[]}});
  if(q==="offering/page")return response({...stamp,items:[{id:"o",revision:o.revision,state:"draft",shared:true,courses:[]}]});
  if(q==="teaching/sessions")return response({revision,termRevision:1,items:[]});
  if(q==="teaching/policy/read")return response({revision,termRevision:1,record:null});
  if(q==="offering/read")return response({revision,termRevision:1,offering:o});
  if(q==="offering/review"){
   writes++;assert.equal(b.expectedRevision,revision);assert.equal(b.expectedOfferingRevision,o.revision);assert.equal(b.expectedTermRevision,1);assert.deepEqual(b.files.map(x=>[x.file,x.expectedFileRevision]).sort(),Object.entries(fr).sort());
   assert.equal(b.responsibleDepartment,"Synthetic department");assert.equal(b.participants[1].sourceDepartment,"Synthetic source");assert.equal(b.participants[1].coverage,"common");assert.equal(b.participants[1].approvalRef,"Synthetic evidence");assert.equal(b.participants[1].approver,"Synthetic reviewer");
   o={...o,revision:o.revision+1,participants:o.participants.map((p,i)=>({...p,seats:b.participants[i].seats})),capacity:{physicalCapacity:b.capacity,knownAllocated:b.participants.reduce((n,x)=>n+(x.seats??0),0),unknownAllocations:b.participants.filter(x=>x.seats===null).length,unallocated:b.participants.some(x=>x.seats===null)||b.capacity===null?null:b.capacity-b.participants.reduce((n,x)=>n+x.seats,0)}};
   revision++;fr.a++;fr.b++;
   return response({revision,termRevision:1,files:["a","b"].map(file=>({file,revision:fr[file]})),institutionApproved:false,publicationAllowed:false,offering:broken?{...o,participants:o.participants.map((p,i)=>i===1?{...p,approver:"Unexpected change"}:p)}:o});
  }
  throw Error(q);
 };
 const client=createScopedBrowserClient(fetcher);await client.login("u","p");await client.chooseWorkspace("w");await client.chooseTerm("t");await client.chooseFile("a");await client.readOffering("o");
 const allocation=(a,b)=>[{file:"a",course:"c",seats:a},{file:"b",course:"d",seats:b}];let before=calls;
 await assert.rejects(client.reviseOfferingCapacity("o",1,10,allocation(0,20)));
 await assert.rejects(client.reviseOfferingCapacity("o",1,30,allocation(0,null)));
 await assert.rejects(client.reviseOfferingCapacity("o",2,30,allocation(0,20)));
 await assert.rejects(client.reviseOfferingCapacity("o",1,30,[{file:"a",course:"c",seats:10},{file:"x",course:"d",seats:20}]));
 assert.equal(calls,before);
 await client.reviseOfferingCapacity("o",1,30,allocation(0,20));assert.equal(writes,1);assert.equal(client.state().file.revision,6);assert.equal(client.state().selectedOffering,null);
 await client.loadDetails();await client.readOffering("o");assert.equal(offeringCapacityView(client.state().selectedOffering).unallocated,10);
 o={...o,unboundDraftSessions:1};await client.readOffering("o");before=calls;await assert.rejects(client.reviseOfferingCapacity("o",2,31,allocation(0,20)));assert.equal(calls,before);
 o={...o,unboundDraftSessions:0};await client.readOffering("o");broken=true;await assert.rejects(client.reviseOfferingCapacity("o",2,31,allocation(0,20)),e=>e.transport===true);
 assert.equal(client.state().stale,true);assert.equal(client.state().selectedOffering,null);
 console.log("Scoped capacity transport: exact two-file revisions, preserved evidence, preflight refusal, active-session denial and malformed acknowledgement passed ("+calls+" mock requests).");
})().catch(e=>{console.error(e);process.exitCode=1;});
