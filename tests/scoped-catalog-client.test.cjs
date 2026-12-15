"use strict";
const assert=require("node:assert/strict"),{createScopedBrowserClient}=require("../research/laravel-rust-storage/browser/client");
module.exports=async function test(){
 let revision=10,fr=5,calls=0,broken=false;
 const meta={major:null,degree:null,track:null,cohort:null,curriculum:null};
 const oldAlias={title:"Old title",curriculum:"Old chart",entryFrom:"1400",entryThrough:null,state:"confirmed",evidence:"Synthetic reviewed reference"};
 let course={id:"c",code:"001",name:"Synthetic course",theory100:150,practical100:50,recordRevision:1,metadata:meta,aliases:[oldAlias],origin:null},teacher={id:"i",name:"Synthetic teacher",appointment:"faculty",department:"",external:false,max100:null,recordRevision:1,origin:null};
 const row=()=>({id:"f",name:"F",revision:fr,archived:false});const response=body=>({ok:true,status:200,headers:{get:k=>k==="cache-control"?"no-store":"application/json"},text:async()=>JSON.stringify(body)});
 const fetcher=async(path,opt)=>{calls++;const b=JSON.parse(opt.body),q=path.split("/v1/")[1],p={revision,termRevision:1,fileRevision:fr};
 if(q==="auth/login"||q==="auth/logout")return response({ok:true});
 if(q==="workspace/page")return response({globalRole:"member",items:[{id:"w",name:"W",role:"manager",revision}]});
 if(q==="term/page")return response({revision,items:[{id:"t",name:"T",revision:1,archived:false}]});
 if(q==="files")return response({...p,files:[row()]});
 if(q==="file/read")return response({...p,file:row(),termArchived:false});
 if(q==="catalog/page")return response({...p,items:[b.kind==="course"?course:teacher]});
 if(q==="demand/page"||q==="offering/page")return response({...p,items:[]});
 if(q==="teaching/context/read")return response({...p,context:null});
 if(q==="catalog/detail")return response({...p,record:b.kind==="course"?course:teacher,publicationAllowed:false,archived:false});
 if(q==="catalog/course/change"||q==="catalog/instructor/change"){
  const {stamp,id,expectedRecordRevision,...fields}=b;assert.equal(stamp.expectedRevision,revision);assert.equal(stamp.expectedFileRevision,fr);
  let x=q.includes("/course/")?course:teacher;assert.equal(id,x.id);assert.equal(expectedRecordRevision,x.recordRevision);
  if(q.includes("/course/")){assert.deepEqual(fields.aliases[0],oldAlias);assert.equal(fields.aliases[1].state,"pending");assert.equal(fields.aliases[1].entryFrom,"1401");}
  x={...x,...fields,recordRevision:x.recordRevision+1};if(q.includes("/course/"))course=x;else teacher=x;
  revision++;fr++;return response({revision,fileRevision:fr,record:broken?{...x,recordRevision:99}:x,publicationAllowed:false});
 }throw Error(q);};
 const c=createScopedBrowserClient(fetcher);await c.login("x","y");await c.chooseWorkspace("w");await c.chooseTerm("t");await c.chooseFile("f");
 const f={code:"001",name:"Synthetic course",theory100:150,practical100:50,metadata:{...meta,major:"Synthetic major"}};
 let before=calls;await assert.rejects(c.changeCourse("c",f));assert.equal(calls,before);await c.readCatalog("course","c");before=calls;await assert.rejects(c.changeCourse("c",f,{title:"Old title",curriculum:"Old chart",entryFrom:"1400",entryThrough:null}));assert.equal(calls,before);
 await c.changeCourse("c",f,{title:"New alias",curriculum:"New chart",entryFrom:"1401",entryThrough:null});assert.equal(c.state().catalogDetail,null);await c.loadDetails();await c.readCatalog("instructor","i");
 before=calls;await assert.rejects(c.changeInstructor("i",{name:teacher.name,appointment:"faculty",department:null,external:true,max100:0}));assert.equal(calls,before);
 await c.changeInstructor("i",{name:teacher.name,appointment:"faculty",department:"Synthetic unit",external:true,max100:0});assert.equal(teacher.max100,0);await c.loadDetails();await c.readCatalog("instructor","i");broken=true;
 await assert.rejects(c.changeInstructor("i",{name:teacher.name,appointment:"faculty",department:"Synthetic unit",external:true,max100:null}),e=>e.transport===true);assert.equal(c.state().stale,true);assert.equal(c.state().catalogDetail,null);
 console.log("Scoped catalog editor: exact stable IDs, historical alias preservation, pending-only append, zero and malformed ack denial passed ("+calls+" requests).");
};
if(require.main===module)module.exports().catch(e=>{console.error(e);process.exitCode=1;});
