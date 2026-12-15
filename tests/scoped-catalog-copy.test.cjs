"use strict";
const assert=require("node:assert/strict"),{createScopedBrowserClient}=require("../research/laravel-rust-storage/browser/client");
module.exports=async function test(){
 let rev=10,fr=5,calls=0,broken=false;
 const course={id:"c",name:"Synthetic course",code:"001",theory100:150,practical100:50,recordRevision:3,metadata:{major:null},aliases:[{title:"Old",curriculum:"Old chart",entryFrom:null,entryThrough:null,state:"confirmed",evidence:"Synthetic"}]};
 const teacher={id:"i",name:"Synthetic teacher",appointment:"faculty",department:"",external:false,max100:500,recordRevision:2};
 const target=()=>({id:"f",name:"Target",revision:fr,archived:false}),source={id:"g",name:"Archived source",revision:4,archived:true},response=b=>({ok:true,status:200,headers:{get:k=>k==="cache-control"?"no-store":"application/json"},text:async()=>JSON.stringify(b)});
 const fetcher=async(path,opt)=>{calls++;const b=JSON.parse(opt.body),q=path.split("/v1/")[1],p={revision:rev,termRevision:1,fileRevision:fr};
 if(q==="auth/login")return response({ok:true});if(q==="workspace/page")return response({globalRole:"member",items:[{id:"w",name:"W",role:"manager",revision:rev}]});
 if(q==="term/page")return response({revision:rev,items:[{id:"t",name:"T",revision:1,archived:false},{id:"old",name:"Old",revision:2,archived:true}]});
 if(q==="files")return response({revision:rev,termRevision:b.term==="old"?2:1,files:b.term==="old"?[source]:[target()]});
 if(q==="file/read")return response({...p,termRevision:b.id==="g"?2:1,file:b.id==="g"?source:target(),termArchived:b.id==="g"});
 if(q==="catalog/page"){const s=b.stamp.file==="g";return response({...p,termRevision:s?2:1,fileRevision:s?4:fr,items:s?[b.kind==="course"?course:teacher]:[]});}
 if(q==="demand/page"||q==="offering/page")return response({...p,items:[]});if(q==="teaching/context/read")return response({...p,context:null});
 if(q==="catalog/detail")return response({revision:rev,termRevision:2,fileRevision:4,record:b.kind==="course"?course:teacher,publicationAllowed:false,archived:true});
 if(q==="catalog/copy"){assert.equal(b.source.term,"old");assert.equal(b.target.term,"t");assert.equal(b.source.expectedFileRevision,4);assert.deepEqual(b.courses,[{id:"c",expectedRecordRevision:3}]);assert.deepEqual(b.instructors,[{id:"i",expectedRecordRevision:2}]);const origin=x=>({term:"old",file:"g",id:x.id,recordRevision:x.recordRevision});rev++;fr++;return response({revision:rev,fileRevision:fr,publicationAllowed:false,termSpecificDataCopied:broken,courses:[{...course,id:"newc",recordRevision:1,origin:origin(course),aliases:course.aliases.map(a=>({...a,state:"pending",evidence:null}))}],instructors:[{...teacher,id:"newi",recordRevision:1,origin:origin(teacher),max100:null}]});}
 throw Error(q);};
 const c=createScopedBrowserClient(fetcher);await c.login("x","y");await c.chooseWorkspace("w");await c.chooseTerm("t");await c.chooseFile("f");
 await assert.rejects(c.applyReuse());await c.reuseFiles("old");await c.reuseSource("g");let before=calls;await assert.rejects(c.previewReuse(["c","c"],[]));assert.equal(calls,before);await c.previewReuse(["c"],["i"]);await c.applyReuse();assert.equal(c.state().reuse,null);assert.equal(c.state().file.revision,6);await c.loadDetails();await c.reuseFiles("old");await c.reuseSource("g");await c.previewReuse(["c"],["i"]);broken=true;await assert.rejects(c.applyReuse(),e=>e.transport===true);assert.equal(c.state().stale,true);assert.equal(c.state().reuse,null);console.log("Scoped catalog reuse: archived cross-term source, exact revision and origin, no term-specific data, duplicate and malformed acknowledgement refusal passed ("+calls+" requests).");
};
if(require.main===module)module.exports().catch(e=>{console.error(e);process.exitCode=1;});
