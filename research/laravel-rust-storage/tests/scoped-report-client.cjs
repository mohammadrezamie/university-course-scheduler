"use strict";
const assert=require("node:assert/strict"),{createScopedBrowserClient}=require("../browser/client");
module.exports=async function verifyReportClient(){
 let revision=10,fileRevision=5,broken=false,calls=0,binaryOverride=null;
 const row=()=>({id:"f",name:"Synthetic file",revision:fileRevision,archived:false});
 let records={header:null,offering:{revision:2,fields:{notes:"Synthetic previous",examDate:null,examTime:null,groupNumber:"007",equivalents:[{file:"g",course:"cb",type:"Theory",programCode:"0009"}]}},pending:null};
 const response=body=>({ok:true,status:200,headers:{get:k=>k==="cache-control"?"no-store":"application/json"},text:async()=>JSON.stringify(body)});
 const fetcher=async(path,opt)=>{calls++;const b=JSON.parse(opt.body),q=path.replace(/^\/scoped\/v1\//,""),stamp={revision,termRevision:1,fileRevision};
 if(path.endsWith("/auth/login"))return response({ok:true});
 if(q==="workspace/page")return response({globalRole:"member",items:[{id:"w",name:"W",role:"manager",revision}]});
 if(q==="term/page")return response({revision,items:[{id:"t",name:"T",revision:1,archived:false}]});
 if(q==="files")return response({revision,termRevision:1,cursor:null,files:[row()]});
 if(q==="file/read")return response({...stamp,termArchived:false,file:row()});
 if(q==="catalog/page")return response({...stamp,items:b.kind==="course"?[{id:"ca",name:"Course"}]:[]});
 if(q==="demand/page")return response({...stamp,items:[]});
 if(q==="teaching/context/read")return response({...stamp,context:null});
 if(q==="offering/page")return response({...stamp,items:[{id:"o",state:"draft",revision:1,courses:[],shared:true}]});
 if(q==="offering/read")return response({revision,termRevision:1,offering:{id:"o",state:"draft",publicationAllowed:false,participants:[{file:"f",course:"ca",kind:"main"},{file:"g",course:"cb",name:"Other",kind:"equivalent"}],components:[]}});
 if(q==="download/student"||q==="download/education"){
  assert.equal(b.expectedRevision,revision);assert.equal(b.expectedFileRevision,fileRevision);assert.equal(b.expectedTermRevision,1);assert.equal(b.file,"f");assert.equal(opt.cache,"no-store");assert.equal(opt.credentials,"same-origin");
  const kind=q.split("/")[1],format=b.format??"weekly",suffix=format==="pdf"?"pdf":kind==="education"||format==="xlsx"?"xlsx":format==="mobile"?"zip":"png",mime={xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",zip:"application/zip",png:"image/png",pdf:"application/pdf"};
  const ext=binaryOverride?.suffix??suffix,headers={"x-vahedchi-image-mode":binaryOverride?.mode,"cache-control":binaryOverride?.cache??"no-store","content-type":mime[ext],"content-disposition":binaryOverride?.disposition??'attachment; filename="vahedchi-'+kind+'-r'+revision+'.'+ext+'"'};
  return {ok:true,status:200,headers:{get:k=>headers[k]},blob:async()=>({size:binaryOverride?.size??32})};
 }
 if(q==="report/details/read")return response({revision,fileRevision,record:records[b.kind],current:false});
 if(q==="report/details/save"){assert.equal(b.stamp.expectedRevision,revision);assert.equal(b.stamp.expectedFileRevision,fileRevision);assert.equal(b.expectedRecordRevision,records[b.kind]?.revision??0);
  if(b.kind==="offering"){assert.equal(b.fields.equivalents[0].programCode,"0009");assert.equal(b.fields.groupNumber,"007");}
  if(b.kind==="pending")assert.equal(b.fields.capacity,0);
  records[b.kind]={revision:b.expectedRecordRevision+1,fields:b.fields};revision++;fileRevision++;return response({revision,fileRevision,publicationAllowed:false,record:broken?{...records[b.kind],revision:99}:records[b.kind]});
 }throw Error(q);};
 const c=createScopedBrowserClient(fetcher);await c.login("x","y");await c.chooseWorkspace("w");await c.chooseTerm("t");await c.chooseFile("f");
 await c.readReportDetail("offering","o");let before=calls;await assert.rejects(c.saveReportDetail("offering","o",records.offering.fields));await assert.rejects(c.saveReportDetail("offering","o",{...records.offering.fields,equivalents:[]},true));assert.equal(calls,before);
 await c.saveReportDetail("offering","o",records.offering.fields,true);await c.loadDetails();await c.readReportDetail("pending","ca");await c.saveReportDetail("pending","ca",{notes:null,capacity:0});await c.loadDetails();await c.readReportDetail("header",null);broken=true;
 await assert.rejects(c.saveReportDetail("header",null,{major:null,degree:null,track:null,programCode:"0017",headName:null,registrationCodeSeries:"00X-۰۱",registrationInstruction:"Synthetic operation"}),e=>e.transport===true);
 assert.equal(c.state().stale,true);assert.equal(c.state().reportDetail,null);
 const reopen=async()=>{await c.refresh();await c.chooseWorkspace("w");await c.chooseTerm("t");await c.chooseFile("f");};
 await reopen();for(const [kind,format,suffix] of [["student","weekly","png"],["student","mobile","zip"],["student","xlsx","xlsx"],["education","weekly","xlsx"],["education","pdf","pdf"],["student","pdf","pdf"]]){const result=await c.download(kind,format);assert.equal(result.name,"vahedchi-"+kind+"-r"+revision+"."+suffix);}
 binaryOverride={suffix:"zip",mode:"daily"};
 assert.match((await c.download("student","weekly")).name,/\.zip$/);
 binaryOverride=null;
 before=calls;await assert.rejects(c.download("education","mobile"));assert.equal(calls,before);
 for(const [kind,format,override] of [["student","pdf",{suffix:"png"}],["education","pdf",{suffix:"xlsx"}],["student","weekly",{suffix:"zip"}],["student","xlsx",{suffix:"png"}],["student","mobile",{suffix:"png"}],["education","weekly",{disposition:'attachment; filename="unexpected.xlsx"'}],["student","weekly",{cache:"public"}],["student","mobile",{size:0}]]){
  binaryOverride=override;await assert.rejects(c.download(kind,format),e=>e.transport===true);assert.equal(c.state().stale,true);assert.equal(c.state().details,null);binaryOverride=null;await reopen();
 }
 console.log("Scoped report browser client: exact metadata revisions, stale review, zero/leading-zero, omission and malformed acknowledgement checks passed ("+calls+" requests).");
};
if(require.main===module)module.exports().catch(e=>{console.error(e);process.exitCode=1;});
