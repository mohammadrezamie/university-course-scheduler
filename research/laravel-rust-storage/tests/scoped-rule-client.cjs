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
 console.log("Scoped rules client: exact two-file revisions, create/change and missing-term acknowledgement refusal passed ("+count+" requests).");
};
if(require.main===module)module.exports().catch(e=>{console.error(e);process.exitCode=1;});
