"use strict";
// Functional synthetic browser integration only. No token storage or arbitrary URL RPC.
(function (global) {
 const AUTH="/research/v1/auth/",SCOPE="/scoped/v1/",LIMIT=50;
 const ROUTES=new Set(["workspace/page","term/page","files","file/read","file/create","catalog/page","catalog/course/create","catalog/instructor/create","demand/page","demand/save","evaluation/read","evaluation/save","report/snapshot","teaching/context/read","history"]);
 class ApiError extends Error{constructor(status){super("Request refused ("+status+")");this.status=status;}}
 const rev=n=>Number.isSafeInteger(n)&&n>=1;
 const need=(condition,message="Invalid selection or response")=>{if(!condition)throw Error(message);};
 const copy=v=>structuredClone(v);
 const received=(condition,message="Invalid service response; refresh required")=>{if(!condition){const e=Error(message);e.transport=true;throw e;}};
 const digits=value=>String(value).trim().replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/٫/g,".");
 function credits100(value){const s=digits(value);need(/^\d{1,5}(\.\d{1,2})?$/.test(s),"Invalid exact credits");const [a,b=""]=s.split(".");const n=Number(a)*100+Number(b.padEnd(2,"0"));need(n<=1000000);return n;}
 function nullableInt(value){const s=digits(value);if(!s)return null;need(/^\d{1,7}$/.test(s),"Invalid integer");const n=Number(s);need(n<=1000000);return n;}
 function createScopedBrowserClient(fetcher=global.fetch.bind(global)){
  let session=false,busy=false,stale=false,workspaces=[],workspace=null,terms=[],term=null,files=[],file=null,workspaceAfter=null,termAfter=null,fileCursor=null,details=null;
  const clear=()=>{workspaces=[];workspace=null;terms=[];term=null;files=[];file=null;workspaceAfter=null;termAfter=null;fileCursor=null;details=null;};
  const clearTerm=()=>{term=null;files=[];file=null;fileCursor=null;details=null;};
  const clearFile=()=>{file=null;details=null;};
  const invalid=e=>{if(e.status===401||e.status===403||e.status===404){session=false;clear();stale=false;}else if(e.status===409){clear();stale=true;}else if(e.status===undefined||e.status>=500){clear();stale=true;}};
  async function run(fn){need(!busy,"Operation already running");busy=true;try{return await fn();}catch(e){if(e instanceof ApiError||e.transport)invalid(e);throw e;}finally{busy=false;}}
  async function send(path,body,binary=false){
   let res;try{res=await fetcher(path,{method:"POST",credentials:"same-origin",mode:"same-origin",cache:"no-store",redirect:"error",headers:{"content-type":"application/json","accept":binary?"application/octet-stream":"application/json"},body:JSON.stringify(body)});}
   catch{const e=Error("Connection failed; refresh required");e.transport=true;throw e;}
   if(!res.ok)throw new ApiError(res.status);
   if(res.headers.get("cache-control")!=="no-store"){const e=Error("Unsafe response cache policy");e.transport=true;throw e;}
   if(binary)return res;
   let v;try{need((res.headers.get("content-type")||"").startsWith("application/json"));const text=await res.text();need(text.length<=8*1024*1024);v=JSON.parse(text);need(v&&typeof v==="object"&&!Array.isArray(v));}catch{const e=Error("Invalid service response; refresh required");e.transport=true;throw e;}return v;
  }
  const api=(route,body)=>{need(session,"Sign in required");need(ROUTES.has(route));return send(SCOPE+route,body);};
  const page=(items,max=LIMIT)=>{received(Array.isArray(items)&&items.length<=max);const seen=new Set();for(const x of items){received(x&&typeof x.id==="string"&&x.id&&!seen.has(x.id)&&typeof x.name==="string");seen.add(x.id);}return items;};
  const base=()=>{need(session&&workspace&&term&&!stale);return {space:workspace.id,term:term.id,expectedRevision:workspace.revision,expectedTermRevision:term.revision};};
  const stamp=()=>{need(file);return {...base(),file:file.id,expectedFileRevision:file.revision};};
  const writable=()=>{need(file&&!file.archived&&!term.archived,"Archived or unselected file");return stamp();};
  function pinned(v,p,hasFile=false){if(v.revision!==p.expectedRevision||(Object.hasOwn(v,"termRevision")&&v.termRevision!==p.expectedTermRevision)||(hasFile&&v.fileRevision!==p.expectedFileRevision))throw new ApiError(409);return v;}
  async function loadWorkspaces(after=null){const v=await api("workspace/page",{limit:LIMIT,after});workspaces=page(v.items);received(workspaces.every(x=>rev(x.revision)&&["root","manager","representative"].includes(x.role)));workspaceAfter=v.nextAfter??null;workspace=null;terms=[];termAfter=null;clearTerm();stale=false;return copy(workspaces);}
  async function loadTerms(after=null){need(workspace);const v=await api("term/page",{space:workspace.id,expectedRevision:workspace.revision,limit:LIMIT,after});if(v.revision!==workspace.revision)throw new ApiError(409);terms=page(v.items);received(terms.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));termAfter=v.nextAfter??null;clearTerm();return copy(terms);}
  async function loadFiles(cursor=null){const p=base(),v=pinned(await api("files",{...p,limit:LIMIT,cursor}),p);files=page(v.files);received(files.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));fileCursor=v.cursor??null;clearFile();return copy(files);}
  async function loadDetails(){const p=stamp();const [courses,instructors,demand,context]=await Promise.all([api("catalog/page",{stamp:p,kind:"course",limit:LIMIT,after:null}),api("catalog/page",{stamp:p,kind:"instructor",limit:LIMIT,after:null}),api("demand/page",{stamp:p,limit:LIMIT,after:null}),api("teaching/context/read",{stamp:p})]);for(const x of [courses,instructors,demand,context])pinned(x,p,true);details={courses:page(courses.items),instructors:page(instructors.items),demand:page(demand.items),context:context.context,more:{courses:courses.nextAfter??null,instructors:instructors.nextAfter??null,demand:demand.nextAfter??null}};return copy(details);}
  function adopt(v){if(v.revision!==workspace.revision+1||v.fileRevision!==file.revision+1){const e=Error("Invalid write acknowledgement; refresh required");e.transport=true;throw e;}workspace.revision=v.revision;file.revision=v.fileRevision;const x=files.find(y=>y.id===file.id);if(x)x.revision=file.revision;fileCursor=null;details=null;return copy(v);}
  const state=()=>copy({session,stale,workspaces,workspace,terms,term,files,file,workspaceAfter,termAfter,fileCursor,details});
  return {
   state,
   login:(username,secret)=>run(async()=>{clear();session=false;stale=false;const v=await send(AUTH+"login",{username,secret});received(v.ok===true);session=true;return loadWorkspaces();}),
   logout:()=>run(async()=>{try{if(session)await send(AUTH+"logout",{});}finally{session=false;stale=false;clear();}}),
   refresh:()=>run(()=>loadWorkspaces()),
   nextWorkspaces:()=>run(()=>{need(workspaceAfter);return loadWorkspaces(workspaceAfter);}),
   chooseWorkspace:id=>run(async()=>{const x=workspaces.find(w=>w.id===id);need(x);workspace=copy(x);terms=[];termAfter=null;clearTerm();return loadTerms();}),
   nextTerms:()=>run(()=>{need(termAfter);return loadTerms(termAfter);}),
   chooseTerm:id=>run(async()=>{const x=terms.find(t=>t.id===id);need(x);term=copy(x);files=[];fileCursor=null;clearFile();return loadFiles();}),
   nextFiles:()=>run(()=>{need(fileCursor);return loadFiles(fileCursor);}),
   chooseFile:id=>run(async()=>{const x=files.find(f=>f.id===id);need(x);const p=base(),v=pinned(await api("file/read",{space:p.space,term:p.term,id}),p);if(v.file?.id!==id||v.file.revision!==x.revision||v.termArchived!==term.archived)throw new ApiError(409);file=copy(v.file);details=null;return loadDetails();}),
   createFile:name=>run(async()=>{const p=base();need(!term.archived);const v=await api("file/create",{...p,name});if(v.revision!==p.expectedRevision+1||!v.file?.id||v.file.revision!==1){const e=Error("Invalid create acknowledgement");e.transport=true;throw e;}workspace.revision=v.revision;file=copy(v.file);files=[copy(file)];fileCursor=null;details=null;return copy(file);}),
   loadDetails:()=>run(loadDetails),
   createCourse:(code,name,theory100,practical100)=>run(async()=>adopt(await api("catalog/course/create",{stamp:writable(),code,name,theory100,practical100}))),
   createInstructor:(name,appointment,max100)=>run(async()=>adopt(await api("catalog/instructor/create",{stamp:writable(),name,appointment,max100,external:false,department:null}))),
   saveDemand:(course,requested)=>run(async()=>{const row=details?.demand.find(x=>x.id===course);need(row);return adopt(await api("demand/save",{stamp:writable(),course,expectedDemandRevision:row.demandRevision??0,requested}));}),
   readEvaluation:(instructor,course)=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor)&&details?.courses.some(c=>c.id===course));const p=stamp();return copy(pinned(await api("evaluation/read",{stamp:p,instructor,course}),p,true));}),
   saveEvaluation:(instructor,course,expectedEvaluationRevision,scores)=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor)&&details?.courses.some(c=>c.id===course));return adopt(await api("evaluation/save",{stamp:writable(),instructor,course,expectedEvaluationRevision,scores}));}),
   report:audience=>run(async()=>{need(["student","education"].includes(audience));const p=stamp(),v=pinned(await api("report/snapshot",{...p,audience}),p,true);received(v.schema==="scoped-report-v1"&&v.space===p.space&&v.term===p.term&&v.file===p.file&&v.audience===audience&&v.publicationAllowed===false);return copy(v);}),
   download:kind=>run(async()=>{need(["student","education"].includes(kind));const p=stamp(),res=await send("/scoped/v1/download/"+kind,kind==="student"?{...p,format:"weekly"}:p,true),type=res.headers.get("content-type"),suffix=kind==="education"&&type==="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"?"xlsx":kind==="student"&&type==="image/png"?"png":kind==="student"&&type==="application/zip"?"zip":null;received(suffix);const name="vahedchi-"+kind+"-r"+p.expectedRevision+"."+suffix;received(res.headers.get("content-disposition")==='attachment; filename="'+name+'"');const blob=await res.blob();received(blob.size>0&&blob.size<=64*1024*1024+64*512);return {blob,name};})
  };
 }
 global.VahedchiScopedClient={createScopedBrowserClient,credits100,nullableInt,ApiError};
 if(typeof module!=="undefined"&&module.exports)module.exports=global.VahedchiScopedClient;
})(globalThis);
