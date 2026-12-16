"use strict";
// Exercise the real scoped browser client against the rule endpoint's explicit contract.
const assert=require("node:assert/strict"),{createScopedBrowserClient}=require("../browser/client");
module.exports=async function verifyRules(){
 let revision=10,fr={a:5,b:6},rule=null,breakAck=false,count=0;
 const row=id=>({id,name:"Synthetic "+id,revision:fr[id],archived:false});
 const participants=[{file:"a",course:"ca",name:"A",theory100:100,practical100:0},{file:"b",course:"cb",name:"B",theory100:100,practical100:0}];
 const response=b=>({ok:true,status:200,headers:{get:k=>k==="cache-control"?"no-store":"application/json"},text:async()=>JSON.stringify(b)});
 const fetcher=async(path,opt)=>{count++;const b=JSON.parse(opt.body),q=path.replace(/^\/scoped\/v1\//,""),stamp={revision,termRevision:1,fileRevision:fr.a};
  if(path.endsWith("/auth/login"))return response({ok:true});
  if(q==="workspace/page")return response({globalRole:"member",items:[{id:"w",name:"W",role:"manager",revision}]});
  if(q==="term/page")return response({revision,items:[{id:"t",name:"T",revision:1,archived:false}]});
  if(q==="files")return response({revision,termRevision:1,cursor:null,files:["a","b"].map(row)});
  if(q==="file/read")return response({...stamp,termArchived:false,file:row(b.id)});
  if(q==="catalog/page")return response({...stamp,items:b.kind==="instructor"?[{id:"i",name:"Teacher"}]:[{id:"ca",name:"Course"}]});
  if(q==="demand/page")return response({...stamp,items:[]});
  if(q==="teaching/context/read")return response({...stamp,context:{id:"ctx",name:"Context",files:["a","b"].map(file=>({file,name:file,revision:fr[file],archived:false})),rooms:[]}});
  if(q==="offering/page")return response({...stamp,items:[{id:"o",revision:1,state:"draft",shared:true,courses:[{id:"ca",name:"Course"}]}]});
  if(q==="teaching/sessions")return response({revision,termRevision:1,items:[]});
  if(q==="teaching/policy/read")return response({revision,termRevision:1,record:null});
  if(q==="offering/read")return response({revision,termRevision:1,offering:{id:"o",state:"draft",publicationAllowed:false,revision:1,participants,components:[]}});
  if(q==="teaching/rules/read")return response({revision,termRevision:1,rules:rule,publicationAllowed:false});
  if(q==="teaching/rules/create"||q==="teaching/rules/change"){
   assert.equal(b.expectedRevision,revision);assert.equal(b.expectedTermRevision,1);assert.deepEqual(b.files.map(x=>[x.file,x.expectedFileRevision]).sort(),Object.entries(fr).sort());
   rule={context:"ctx",instructorFile:"a",instructor:"i",eligible:b.eligible.map(x=>[x.file,x.course]),availability:b.availability.map(x=>[x.day,x.startMinute,x.endMinute]),maxOccupiedMinutes:b.maxOccupiedMinutes,syntheticOnly:true};revision++;fr.a++;fr.b++;
   return response({revision,...(breakAck?{}:{termRevision:1}),files:["a","b"].map(file=>({file,revision:fr[file]})),rules:rule,publicationAllowed:false});
  }throw Error(q);
 };
 const c=createScopedBrowserClient(fetcher);await c.login("x","y");await c.chooseWorkspace("w");await c.chooseTerm("t");await c.chooseFile("a");await c.readOffering("o");await c.readSharedRule("i");
 const windows=[{day:0,startMinute:480,endMinute:960}];await c.createSharedRule("o","i",windows,240);assert.equal(c.state().file.revision,6);await c.loadDetails();await c.readSharedRule("i");await c.editContextRule("i",[],null,windows,300);assert.equal(c.state().file.revision,7);assert.equal(rule.eligible.length,2);
 await c.loadDetails();await c.readSharedRule("i");breakAck=true;await assert.rejects(c.editContextRule("i",[],null,windows,360),e=>e.transport===true);assert.equal(c.state().stale,true);assert.equal(c.state().details,null);
 await verifyDenseWeeklyBoard();
 console.log("Scoped rules client: exact two-file revisions, create/change and missing-term acknowledgement refusal passed ("+count+" requests).");
};

async function verifyDenseWeeklyBoard(){
 const id=(prefix,n)=>prefix+String(n).padStart(4,"0");
 const makeRows=(count,make)=>Array.from({length:count},(_,i)=>make(i));
 const offerings=makeRows(61,i=>({id:id("o",i),revision:1,state:i===1?"cancelled":"draft",courses:[{id:"ca",name:"Synthetic course",theory100:100,practical100:0}]}));
 const instructors=makeRows(61,i=>({id:id("i",i),name:"Synthetic instructor "+i}));
 const sessions=makeRows(205,i=>({id:id("s",i),revision:1,state:i===2?"cancelled":"draft",locked:false,offering:i===0?"outside":i===1?"o0001":i>=100?"o0060":"o0000",instructorFile:"a",instructor:"i0060",room:"r",day:0,startMinute:480,endMinute:540}));
 const modes=["valid","duplicate","reordered","cursor","short-page","stale","wrong-context","overflow"];
 for(const mode of modes){
  let active=false,requests=[];
  const stamp={revision:10,termRevision:1,fileRevision:5},file={id:"a",name:"Synthetic file",revision:5,archived:false};
  const response=b=>({ok:true,status:200,headers:{get:k=>k==="cache-control"?"no-store":"application/json"},text:async()=>JSON.stringify(b)});
  const page=(rows,b)=>{
   const start=b.after==null?0:rows.findIndex(x=>x.id===b.after)+1;
   assert.ok(b.after==null||start>0);
   const items=rows.slice(start,start+b.limit);
   return {items,nextAfter:start+items.length<rows.length?items.at(-1).id:null};
  };
  const fetcher=async(path,opt)=>{
   const b=JSON.parse(opt.body),q=path.replace(/^\/scoped\/v1\//,"");
   if(path.endsWith("/auth/login"))return response({ok:true});
   if(q==="workspace/page")return response({globalRole:"member",items:[{id:"w",name:"W",role:"manager",revision:10}]});
   if(q==="term/page")return response({revision:10,items:[{id:"t",name:"T",revision:1,archived:false}]});
   if(q==="files")return response({revision:10,termRevision:1,cursor:null,files:[file]});
   if(q==="file/read")return response({...stamp,termArchived:false,file});
   if(q==="demand/page")return response({...stamp,items:[]});
   if(q==="teaching/context/read")return response({...stamp,context:{id:"ctx",name:"Context",files:[{file:"a",name:"A",revision:5,archived:false}],rooms:[{id:"r",name:"Room"}]}});
   if(q==="teaching/policy/read")return response({revision:10,termRevision:1,record:null});
   if(q==="catalog/page"&&b.kind==="course")return response({...stamp,items:[]});
   if(active){
    requests.push([q,b.limit,b.after]);
    assert.equal(b.stamp?.expectedRevision??b.expectedRevision,10);
    assert.equal(b.stamp?.expectedTermRevision??b.expectedTermRevision,1);
    if(b.stamp)assert.equal(b.stamp.expectedFileRevision,5);
   }
   if(q==="offering/page"){
    const rows=active&&mode==="overflow"?makeRows(1001,i=>({...offerings[0],id:id("o",i)})):offerings;
    const v=page(rows,b);
    if(active&&b.after!==null){
     if(mode==="duplicate")v.items[0]=offerings[0];
     if(mode==="reordered")v.items.reverse();
     if(mode==="cursor")v.nextAfter=b.after;
    }
    if(active&&mode==="short-page"&&b.after===null)v.items.pop();
    return response({...stamp,publicationAllowed:false,...v});
   }
   if(q==="catalog/page")return response({revision:10,fileRevision:5,...page(instructors,b)});
   if(q==="teaching/sessions"){
    const v=page(sessions,b);
    return response({revision:active&&mode==="stale"&&b.after!==null?11:10,termRevision:1,context:active&&mode==="wrong-context"?"other":"ctx",publicationAllowed:false,resourceBooking:false,...v});
   }
   throw Error(q);
  };
  const c=createScopedBrowserClient(fetcher);
  await c.login("x","y");await c.chooseWorkspace("w");await c.chooseTerm("t");await c.chooseFile("a");
  assert.equal(c.state().details.sessions.length,50);
  active=true;
  if(mode==="valid"){
   assert.equal(await c.loadMoveBoard(),202);
   const state=c.state(),board=state.moveBoard;
   assert.equal(board.offerings.length,61);assert.equal(board.instructors.length,61);
   assert.equal(board.sessions.at(-1).id,"s0204");assert.ok(board.sessions.every(x=>x.id!=="s0000"&&x.id!=="s0001"&&x.id!=="s0002"));
   assert.equal(state.details.sessions.length,50);
   assert.deepEqual(requests,[["offering/page",50,null],["offering/page",50,"o0049"],["catalog/page",50,null],["catalog/page",50,"i0049"],["teaching/sessions",100,null],["teaching/sessions",100,"s0099"],["teaching/sessions",100,"s0199"],["teaching/sessions",1,null]]);
  }else{
   await assert.rejects(c.loadMoveBoard(),mode==="overflow"?/exceeds supported bound/:e=>e.transport===true||e.status===409);
   assert.equal(c.state().moveBoard,null);
   assert.ok(requests.length<=21);
  }
 }
 console.log("Scoped weekly board: dense independent paging and seven fail-closed cases passed.");
}

if(require.main===module)module.exports().catch(e=>{console.error(e);process.exitCode=1;});
