"use strict";
// Functional synthetic browser integration only. No token storage or arbitrary URL RPC.
(function (global) {
 const AUTH="/research/v1/auth/",SCOPE="/scoped/v1/",LIMIT=50;
 const ROUTES=new Set(["workspace/create","workspace/members/page","term/publish","term/archive","invite","revoke","account/page","account/read","account/change","grant-existing","workspace/page","term/page","files","file/read","file/create","catalog/page","catalog/detail","catalog/copy","catalog/course/change","catalog/instructor/change","catalog/course/create","catalog/instructor/create","demand/page","demand/save","evaluation/read","evaluation/save","report/snapshot","report/details/read","report/details/save","teaching/context/read","history","offering/page","offering/read","offering/create","offering/components","teaching/context/create","teaching/rules/read","teaching/rules/create","teaching/rules/change","teaching/policy/read","teaching/policy/save","teaching/sessions","teaching/session/create","teaching/session/edit","teaching/session/change","plan/preview","plan/apply","file/change"]);
 class ApiError extends Error{constructor(status){super("Request refused ("+status+")");this.status=status;}}
 const rev=n=>Number.isSafeInteger(n)&&n>=1;
 const need=(condition,message="Invalid selection or response")=>{if(!condition)throw Error(message);};
 const copy=v=>structuredClone(v);
 function minute(value){const s=digits(value);need(/^\d{1,2}:\d{2}$/.test(s),"Invalid clock");const [h,m]=s.split(":").map(Number);need(h>=0&&h<=24&&m<60&&(h<24||m===0),"Invalid clock");return h*60+m;}
 const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
 const received=(condition,message="Invalid service response; refresh required")=>{if(!condition){const e=Error(message);e.transport=true;throw e;}};
 const digits=value=>String(value).trim().replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/٫/g,".");
 function credits100(value){const s=digits(value);need(/^\d{1,5}(\.\d{1,2})?$/.test(s),"Invalid exact credits");const [a,b=""]=s.split(".");const n=Number(a)*100+Number(b.padEnd(2,"0"));need(n<=1000000);return n;}
 function nullableInt(value){const s=digits(value);if(!s)return null;need(/^\d{1,7}$/.test(s),"Invalid integer");const n=Number(s);need(n<=1000000);return n;}
 // The user explicitly supplies the shared credit signature; residuals are arithmetic only.
 function splitComponents(participants,theory100,practical100){
  need(Array.isArray(participants)&&participants.length===2&&Number.isSafeInteger(theory100)&&Number.isSafeInteger(practical100)&&theory100>=0&&practical100>=0&&theory100+practical100>0,"Explicit positive common credit required");
  need(participants.every(x=>Number.isSafeInteger(x.theory100)&&Number.isSafeInteger(x.practical100)&&x.theory100>=theory100&&x.practical100>=practical100),"Common credit exceeds a participant");
  const link=x=>({file:x.file,course:x.course}),components=[{theory100,practical100,participants:participants.map(link),evidenceRef:null}];
  for(const x of participants){const t=x.theory100-theory100,p=x.practical100-practical100;if(t||p)components.push({theory100:t,practical100:p,participants:[link(x)],evidenceRef:null});}
  return components;
 }
 // Reconcile exactly the revisions touched by each physical group clone and session.
 function planDeltas(pins,targets,assignments){
  const delta=new Map(pins.map(p=>[p.file,0])),byTarget=new Map(),groups=new Set(),parts=new Set();
  received(Array.isArray(assignments)&&assignments.length>0&&assignments.length<=32);
  const add=ids=>{for(const id of new Set(ids)){received(delta.has(id));delta.set(id,delta.get(id)+1);}};
  for(const a of assignments){const t=targets.find(t=>t.offering===a.template),x=a.assignment;
   received(t&&x&&Number.isSafeInteger(x.target)&&x.target>=0&&Number.isSafeInteger(x.part)&&x.part>=0&&typeof a.newGroup==="boolean"&&a.newGroup===(t.newGroups>0)&&typeof x.instructorFile==="string"&&x.slot&&Number.isSafeInteger(x.slot.day)&&Number.isSafeInteger(x.slot.startMinute)&&Number.isSafeInteger(x.slot.endMinute));
   const previous=byTarget.get(x.target);received(!previous||previous===a.template);byTarget.set(x.target,a.template);
   const part=x.target+":"+x.part;received(!parts.has(part));parts.add(part);
   if(a.newGroup&&!groups.has(x.target)){groups.add(x.target);add(t.files);}
   add([...t.files,x.instructorFile]);
  }
  for(const t of targets){const count=[...byTarget.values()].filter(id=>id===t.offering).length;received(count<=Math.max(1,t.newGroups));}
  return {delta,groups:[...groups]};
 }
 function parseRuleWindows(value){
  const lines=digits(value).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);need(lines.length>=1&&lines.length<=200,"Enter 1–200 explicit availability windows");
  const result=lines.map(line=>{const m=/^([0-6])\s+(\d{1,2}:\d{2})\s+(\d{1,2}:\d{2})$/.exec(line);need(m,"Use day start end");const startMinute=minute(m[2]),endMinute=minute(m[3]);need(startMinute<endMinute);return {day:Number(m[1]),startMinute,endMinute};});
  need(new Set(result.map(x=>JSON.stringify(x))).size===result.length,"Duplicate window");return result;
 }
 function shiftTemplate(source,day,startMinute){
  need(source&&Number.isSafeInteger(day)&&day>=0&&day<=6&&Number.isSafeInteger(startMinute)&&startMinute>=0&&startMinute<1440);const delta=startMinute-source.startMinute,endMinute=source.endMinute+delta;
  need(endMinute<=1440&&endMinute>startMinute,"Slot exceeds day");
  const shift=x=>({...x,startMinute:x.startMinute+delta,endMinute:x.endMinute+delta});
  return {...copy(source),day,startMinute,endMinute,segments:source.segments.map(shift),breaks:source.breaks.map(shift)};
 }
 // Read-only, page-local summary. Never turn a partial page or unknown demand into a whole-file total.
 function scopeOverview(s){
  if(!s?.session||s.stale||!s.file||!s.details)return null;
  const d=s.details,rows=d.demand;need(Array.isArray(rows));
  let requested=0,assigned=0,unknown=0,remaining=0,excess=0,known=0;
  for(const x of rows){need(Number.isSafeInteger(x.draftGroups)&&x.draftGroups>=0);if(x.requested===null){unknown++;continue;}
   need(Number.isSafeInteger(x.requested)&&x.requested>=0);known++;requested+=x.requested;assigned+=x.draftGroups;remaining+=Math.max(0,x.requested-x.draftGroups);excess+=Math.max(0,x.draftGroups-x.requested);}
  return {courses:d.courses.length,instructors:d.instructors.length,groups:d.offerings.length,contextSessions:d.sessions.filter(x=>x.state==="draft").length,
   demand:{known,unknown,requested,assigned,remaining,excess,page:d.pages.demand.length,more:!!d.more.demand},archived:!!(s.file.archived||s.term.archived)};
 }
 // Only the revision-pinned student projection is accepted. Copy an explicit allowlist into the view.
 function studentAgenda(snapshot){
  need(snapshot?.schema==="scoped-report-v1"&&snapshot.audience==="student"&&snapshot.publicationAllowed===false&&typeof snapshot.file==="string"&&Array.isArray(snapshot.offerings)&&snapshot.offerings.length<=1000);
  const items=[],ids=new Set(),key=x=>JSON.stringify([x.file,x.course]),str=x=>typeof x==="string"?x:"",valid=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
  function add(x){need(typeof x.id==="string"&&!ids.has(x.id)&&items.length<3000&&valid(x.day,0,6)&&valid(x.startMinute,0,1439)&&valid(x.endMinute,x.startMinute+1,1440));ids.add(x.id);items.push(x);}
  const groups=snapshot.offerings.slice().sort((a,b)=>a.id.localeCompare(b.id));
  need(new Set(groups.map(x=>x.id)).size===groups.length);
  for(const [index,o] of groups.entries()){
   need(Array.isArray(o.participants)&&o.participants.length>0&&o.participants.every(x=>x.file===snapshot.file)&&new Set(o.participants.map(key)).size===o.participants.length&&Array.isArray(o.sessions));
   for(const x of o.sessions){need(Array.isArray(x.courses)&&x.courses.length>0&&new Set(x.courses.map(key)).size===x.courses.length);
    const linked=x.courses.map(y=>{const p=o.participants.find(p=>key(p)===key(y));need(p,"Nonlocal course link");return p;});
    add({id:x.id,day:x.day,startMinute:x.startMinute,endMinute:x.endMinute,title:linked.map(p=>str(p.name)).join(" / "),instructor:str(x.instructor),room:str(x.room),group:str(o.groupNumber)||String(index+1),provisional:!str(o.groupNumber),external:false,coverageUnknown:x.coverageUnknown===true});
   }
  }
  for(const x of snapshot.externalDeliveries||[]){need(x.direction==="outbound"&&x.status==="confirmed"&&x.resourceBooking===false);
   add({id:"external:"+x.id,day:x.day,startMinute:x.startMinute,endMinute:x.endMinute,title:str(x.name),instructor:str(x.reportedInstructor),room:"",group:str(x.groupNumber),provisional:!str(x.groupNumber),external:true,coverageUnknown:false});
  }
  const start=Math.min(480,...items.map(x=>x.startMinute)),end=Math.max(1110,...items.map(x=>x.endMinute));
  const days=Array.from({length:7},(_,day)=>{const sessions=items.filter(x=>x.day===day).sort((a,b)=>a.startMinute-b.startMinute||b.endMinute-a.endMinute||a.id.localeCompare(b.id));let cluster=[],ends=[],max=-1;
   const flush=()=>{for(const x of cluster)x.lanes=ends.length;cluster=[];ends=[];max=-1;};
   for(const x of sessions){if(cluster.length&&x.startMinute>=max)flush();let lane=ends.findIndex(t=>t<=x.startMinute);if(lane<0)lane=ends.length;ends[lane]=x.endMinute;max=Math.max(max,x.endMinute);x.lane=lane;cluster.push(x);}flush();return {day,sessions};});
  return {start,end,days,count:items.length,revision:snapshot.revision,termLabel:str(snapshot.termLabel),fileLabel:str(snapshot.fileLabel)};
 }
 function createScopedBrowserClient(fetcher=global.fetch.bind(global)){
  let session=false,busy=false,stale=false,globalRole=null,membershipPage=null,accountPage=null,selectedAccount=null,workspaces=[],workspace=null,terms=[],term=null,files=[],file=null,workspaceAfter=null,termAfter=null,fileCursor=null,details=null,selectedOffering=null,evaluation=null,rule=null,preview=null,coord=null,reportDetail=null,catalogDetail=null,reuse=null;
  const clearTransient=()=>{membershipPage=null;selectedOffering=null;evaluation=null;rule=null;preview=null;coord=null;reportDetail=null;catalogDetail=null;reuse=null;};
  const clear=()=>{clearTransient();globalRole=null;membershipPage=null;accountPage=null;selectedAccount=null;workspaces=[];workspace=null;terms=[];term=null;files=[];file=null;workspaceAfter=null;termAfter=null;fileCursor=null;details=null;};
  const clearTerm=()=>{clearTransient();term=null;files=[];file=null;fileCursor=null;details=null;};
  const clearFile=()=>{clearTransient();file=null;details=null;};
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
  const base=()=>{need(session&&globalRole==="member"&&workspace&&term&&!stale);return {space:workspace.id,term:term.id,expectedRevision:workspace.revision,expectedTermRevision:term.revision};};
  const stamp=()=>{need(file);return {...base(),file:file.id,expectedFileRevision:file.revision};};
  const writable=()=>{need(file&&!file.archived&&!term.archived,"Archived or unselected file");return stamp();};
  function pinned(v,p,hasFile=false){if(v.revision!==p.expectedRevision||(Object.hasOwn(v,"termRevision")&&v.termRevision!==p.expectedTermRevision)||(hasFile&&v.fileRevision!==p.expectedFileRevision))throw new ApiError(409);return v;}
  async function loadWorkspaces(after=null){const v=await api("workspace/page",{limit:LIMIT,after});received(["root","member"].includes(v.globalRole));globalRole=v.globalRole;membershipPage=null;accountPage=null;selectedAccount=null;workspaces=page(v.items);received(workspaces.every(x=>rev(x.revision)&&(globalRole==="root"?x.role==="root":["manager","representative"].includes(x.role))));workspaceAfter=checkedCursor(v.nextAfter,after);workspace=null;terms=[];termAfter=null;clearTerm();stale=false;return copy(workspaces);}
  async function loadTerms(after=null){need(workspace);const v=await api("term/page",{space:workspace.id,expectedRevision:workspace.revision,limit:LIMIT,after});if(v.revision!==workspace.revision)throw new ApiError(409);terms=page(v.items);received(terms.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));termAfter=checkedCursor(v.nextAfter,after);clearTerm();return copy(terms);}
  async function loadFiles(cursor=null){const p=base(),v=pinned(await api("files",{...p,limit:LIMIT,cursor}),p);files=page(v.files);received(files.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));fileCursor=v.cursor??null;clearFile();return copy(files);}
  async function loadDetails(){clearTransient();const p=stamp();const [courses,instructors,demand,context,offerings]=await Promise.all([api("catalog/page",{stamp:p,kind:"course",limit:LIMIT,after:null}),api("catalog/page",{stamp:p,kind:"instructor",limit:LIMIT,after:null}),api("demand/page",{stamp:p,limit:LIMIT,after:null}),api("teaching/context/read",{stamp:p}),api("offering/page",{stamp:p,limit:LIMIT,after:null})]);for(const x of [courses,instructors,demand,context,offerings])pinned(x,p,true);const ctx=context.context;received(ctx===null||typeof ctx.id==="string"&&Array.isArray(ctx.files)&&ctx.files.some(x=>x.file===p.file&&x.revision===p.expectedFileRevision)&&Array.isArray(ctx.rooms));
   received(Array.isArray(offerings.items)&&offerings.items.length<=LIMIT&&offerings.items.every(x=>typeof x.id==="string"&&rev(x.revision)&&Array.isArray(x.courses)));
   let sessions=[],policy=null,sessionAfter=null;
   if(ctx){const at={...base(),context:ctx.id};const [s,r]=await Promise.all([api("teaching/sessions",{...at,limit:LIMIT,after:null}),api("teaching/policy/read",at)]);pinned(s,p);pinned(r,p);received(Array.isArray(s.items)&&s.items.length<=LIMIT);sessions=s.items;sessionAfter=s.nextAfter??null;policy=r.record;}
   details={pages:{courses:[null],instructors:[null],demand:[null],offerings:[null],sessions:[null]},courses:page(courses.items),instructors:page(instructors.items),demand:page(demand.items),context:ctx,offerings:offerings.items,sessions,policy,more:{courses:courses.nextAfter??null,instructors:instructors.nextAfter??null,demand:demand.nextAfter??null,offerings:offerings.nextAfter??null,sessions:sessionAfter}};return copy(details);}
  // Independent, revision-pinned pages; previous cursors are bounded by the visited pages.
  const detailKeys=["courses","instructors","demand","offerings","sessions"];
  function checkedCursor(v,prior){received(v==null||typeof v==="string"&&v.length>0&&v!==prior);return v??null;}
  async function detailPage(kind,direction){
   need(details&&detailKeys.includes(kind)&&["next","previous","first"].includes(direction));
   const p=stamp(), stack=details.pages[kind];
   const after=direction==="next"?details.more[kind]:direction==="first"?null:stack[stack.length-2];
   need(direction==="next"?!!after:stack.length>1);
   const request={stamp:p,limit:LIMIT,after};let v;
   if(kind==="courses"||kind==="instructors")v=pinned(await api("catalog/page",{...request,kind:kind==="courses"?"course":"instructor"}),p,true);
   else if(kind==="demand"||kind==="offerings")v=pinned(await api(kind==="demand"?"demand/page":"offering/page",request),p,true);
   else {need(details.context);v=pinned(await api("teaching/sessions",{...base(),context:details.context.id,limit:LIMIT,after}),p);}
   let items;
   if(kind==="offerings"||kind==="sessions"){received(Array.isArray(v.items)&&v.items.length<=LIMIT&&new Set(v.items.map(x=>x?.id)).size===v.items.length&&v.items.every(x=>typeof x?.id==="string"&&rev(x.revision)&&(kind!=="offerings"||Array.isArray(x.courses))));items=v.items;}
   else items=page(v.items);
   const next=checkedCursor(v.nextAfter,after);
   received(direction!=="next"||!stack.includes(after)&&(next===null||!stack.includes(next)));
   clearTransient();details[kind]=items;details.more[kind]=next;
   details.pages[kind]=direction==="next"?[...stack,after]:direction==="first"?[null]:stack.slice(0,-1);
   return copy(details);
  }
  // A second file is explicitly discovered and read at the same authorized scope revision.
  async function peerFiles(cursor=null){const p=writable(),v=pinned(await api("files",{...base(),limit:LIMIT,cursor}),p);const rows=page(v.files);received(rows.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));coord={files:rows.filter(x=>x.id!==file.id&&!x.archived),cursor:v.cursor??null,peer:null};return copy(coord);}
  async function peerRead(id,after=null){need(coord?.files.some(x=>x.id===id));const p=base(),row=coord.files.find(x=>x.id===id);if(after!==null)need(coord.peer?.file.id===id&&coord.peer.next===after);
   const v=pinned(await api("file/read",{space:p.space,term:p.term,id}),p);if(v.file?.id!==id||v.file.revision!==row.revision||v.file.archived||v.termArchived)throw new ApiError(409);
   const stamp={...p,file:id,expectedFileRevision:row.revision};const [cat,ctx]=await Promise.all([api("catalog/page",{stamp,kind:"course",limit:LIMIT,after}),api("teaching/context/read",{stamp})]);pinned(cat,stamp,true);pinned(ctx,stamp,true);
   const next=checkedCursor(cat.nextAfter,after);coord.peer={file:copy(v.file),courses:page(cat.items),next,context:ctx.context};return copy(coord.peer);
  }
  function peerPins(){writable();need(coord?.peer&&!coord.peer.file.archived);return [...localPins(),{file:coord.peer.file.id,expectedFileRevision:coord.peer.file.revision}];}
  function contextPins(ids){writable();need(details?.context&&ids.includes(file.id));const unique=[...new Set(ids)];return unique.map(id=>{const x=details.context.files.find(f=>f.file===id);need(x&&!x.archived&&rev(x.revision),"Every affected file must be active in the context");return {file:id,expectedFileRevision:x.revision};});}
  function adoptMany(v,pins){received(Array.isArray(v.files)&&v.files.length===pins.length&&new Set(v.files.map(x=>x.file)).size===pins.length&&v.revision===workspace.revision+1&&v.termRevision===term.revision&&pins.every(p=>v.files.some(x=>x.file===p.file&&x.revision===p.expectedFileRevision+1)));
   for(const f of files){const x=v.files.find(y=>y.file===f.id);if(x)f.revision=x.revision;}
   return adopt({...v,fileRevision:v.files.find(x=>x.file===file.id).revision});}
  function activeOffering(id){const o=details?.offerings.find(x=>x.id===id);need(o&&o.state==="draft");return o;}
  function sharedPins(o){need(o?.participants?.some(x=>x.file===file.id));const ids=[...new Set(o.participants.map(x=>x.file))];if(ids.length===1)return localPins();if(details.context&&ids.every(id=>details.context.files.some(x=>x.file===id)))return contextPins(ids);const pins=peerPins();need(ids.length===2&&pins.every(p=>ids.includes(p.file)),"Read the other participating file first");return pins;}
  function fullContext(){writable();need(details?.context);return {...base(),context:details.context.id};}
  function fullPins(){return contextPins(details.context.files.map(x=>x.file));}
  function selectedShared(id){activeOffering(id);const o=selectedOffering;need(o?.id===id&&o.participants.length===2&&new Set(o.participants.map(x=>x.file)).size===2);const pins=fullPins();need(pins.length===2&&o.participants.every(x=>pins.some(p=>p.file===x.file)),"Select a group covering the whole two-file context");return {o,pins};}
  async function previewTargets(requested){
   preview=null;const at=fullContext(),pins=fullPins();need(details.policy&&Array.isArray(requested)&&requested.length>=1&&requested.length<=12);
   need(new Set(requested.map(t=>t.offering)).size===requested.length&&requested.every(t=>typeof t.offering==="string"&&Number.isSafeInteger(t.newGroups)&&t.newGroups>=0&&t.newGroups<=12));
   const targets=[];
   for(const t of requested){activeOffering(t.offering);const v=pinned(await api("offering/read",{...base(),id:t.offering}),at),o=v.offering;
    received(o?.id===t.offering&&o.state==="draft"&&o.publicationAllowed===false&&Array.isArray(o.participants)&&o.participants.length>0&&Array.isArray(o.components));
    const ids=[...new Set(o.participants.map(x=>x.file))];need(ids.includes(file.id)&&ids.every(id=>pins.some(p=>p.file===id)),"Every participant must be active in the context");
    need(o.components.length>0,"Configure delivery components first");targets.push({...t,files:ids});
   }
   const slots=[...new Map(details.policy.policy.templates.map(({day,startMinute,endMinute})=>[day+":"+startMinute+":"+endMinute,{day,startMinute,endMinute}])).values()];
   need(slots.length>=1&&slots.length<=32,"Too many distinct policy slots for one bounded run");
   const plan={...at,files:pins,targets:requested.map(({offering,newGroups})=>({offering,newGroups})),slots};
   const value=pinned(await api("plan/preview",plan),plan);received(value.publicationAllowed===false&&Array.isArray(value.proposals));
   for(const candidate of value.proposals){received(typeof candidate.proposal==="string"&&Array.isArray(candidate.assignments));if(candidate.assignments.length)planDeltas(pins,targets,candidate.assignments);}
   preview={plan,value,targets};return copy(value);
  }
  function localContext(){need(details?.context?.files.length===1&&details.context.files[0].file===file.id,"Use a complete coordinated-file editor for shared contexts");return {...base(),context:details.context.id};}
  function localPins(){writable();return [{file:file.id,expectedFileRevision:file.revision}];}
  function localOffering(id){const o=details?.offerings.find(x=>x.id===id);need(o&&!o.shared&&o.state==="draft","Select a local active offering");return o;}
  function adoptLocal(v,steps=1){received(Number.isSafeInteger(steps)&&steps>0);const map=Array.isArray(v.files)?Object.fromEntries(v.files.map(x=>[x.file,x.revision])):v.files;
   received(map&&Object.keys(map).length===1&&map[file.id]===file.revision+steps&&v.revision===workspace.revision+steps);return adopt({...v,fileRevision:map[file.id]},steps);}
  async function getOffering(id){preview=null;selectedOffering=null;need(details?.offerings.some(o=>o.id===id));const p=base(),v=pinned(await api("offering/read",{...p,id}),p);received(v.offering?.id===id&&v.offering.publicationAllowed===false&&Array.isArray(v.offering.participants)&&Array.isArray(v.offering.components));selectedOffering=v.offering;return copy(selectedOffering);}
  function sessionInput(o,component,instructor,room,slot){activeOffering(o);need(details.instructors.some(i=>i.id===instructor)&&details.context?.rooms.some(r=>r.id===room));need(selectedOffering?.id===o&&selectedOffering.components.some(x=>x.id===component));const pins=contextPins([file.id,...selectedOffering.participants.map(x=>x.file)]);return {...base(),context:details.context.id,files:pins,offering:o,component,instructorFile:file.id,instructor,room,...slot};}
  function slot(day,start,end){const d=Number(day),a=minute(start),b=minute(end);need(Number.isInteger(d)&&d>=0&&d<=6&&a<b);return {day:d,startMinute:a,endMinute:b};}
  function adopt(v,steps=1){if(v.revision!==workspace.revision+steps||v.fileRevision!==file.revision+steps){const e=Error("Invalid write acknowledgement; refresh required");e.transport=true;throw e;}workspace.revision=v.revision;file.revision=v.fileRevision;const x=files.find(y=>y.id===file.id);if(x)x.revision=file.revision;fileCursor=null;details=null;clearTransient();return copy(v);}
  const rootOnly=()=>need(session&&!stale&&globalRole==="root","Root authority required");
  const membershipScope=()=>{need(session&&!stale&&workspace&&["root","manager"].includes(workspace.role),"Membership administration requires selected authorized workspace");return {space:workspace.id,expectedRevision:workspace.revision};};
  const currentMembers=()=>membershipPage&&workspace&&membershipPage.space===workspace.id&&membershipPage.revision===workspace.revision&&!stale?membershipPage:null;
  function accountView(x){received(x&&typeof x.id==="string"&&x.id&&typeof x.username==="string"&&["root","member"].includes(x.role)&&rev(x.generation)&&typeof x.active==="boolean");return {id:x.id,username:x.username,role:x.role,generation:x.generation,active:x.active};}
  function memberView(x){received(x&&typeof x.actor==="string"&&x.actor&&typeof x.name==="string"&&["manager","representative"].includes(x.role)&&typeof x.membershipActive==="boolean"&&typeof x.accountActive==="boolean"&&["none","accepted","cancelled","expired","invalid","pending"].includes(x.acceptanceState));return {actor:x.actor,name:x.name,role:x.role,membershipActive:x.membershipActive,accountActive:x.accountActive,acceptanceState:x.acceptanceState};}
  async function loadMembers(after=null){const p=membershipScope();membershipPage=null;const v=await api("workspace/members/page",{...p,limit:LIMIT,after});if(v.revision!==p.expectedRevision)throw new ApiError(409);received(Array.isArray(v.items)&&v.items.length<=LIMIT&&v.snapshotPinned===false);const items=v.items.map(memberView);received(new Set(items.map(x=>x.actor)).size===items.length);membershipPage={space:p.space,revision:v.revision,items,after:checkedCursor(v.nextAfter,after)};return copy(membershipPage);}
  async function loadAccounts(after=null){rootOnly();accountPage=null;selectedAccount=null;const v=await api("account/page",{limit:LIMIT,after});received(Array.isArray(v.accounts)&&v.accounts.length<=LIMIT&&v.snapshotPinned===false);const items=v.accounts.map(accountView);received(new Set(items.map(x=>x.id)).size===items.length);accountPage={items,after:checkedCursor(v.after,after)};return copy(accountPage);}
  function adoptMembership(v,p,target,role,active){received(v.revision===p.expectedRevision+1&&v.membership?.actor===target&&v.membership.role===role&&v.membership.active===active);
   workspace.revision=v.revision;workspaces=workspaces.map(x=>x.id===p.space?{...x,revision:v.revision}:x);membershipPage=null;selectedAccount=null;terms=[];termAfter=null;clearTerm();
  }
  const state=()=>copy({session,stale,globalRole,members:currentMembers(),accountPage:globalRole==="root"?accountPage:null,selectedAccount:globalRole==="root"?selectedAccount:null,workspaces,workspace,terms,term,files,file,workspaceAfter,termAfter,fileCursor,details,selectedOffering,evaluation,rule,coord,reportDetail,catalogDetail,reuse,preview:preview?.value??null});
  return {
   state,
   login:(username,secret)=>run(async()=>{clear();session=false;stale=false;const v=await send(AUTH+"login",{username,secret});received(v.ok===true);session=true;return loadWorkspaces();}),
   logout:()=>run(async()=>{try{if(session)await send(AUTH+"logout",{});}finally{session=false;stale=false;clear();}}),
   acceptInvitation:(username,invitation,password)=>run(async()=>{need(!session);clear();const v=await send(SCOPE+"auth/accept-invitation",{username,invitation,password});received(v.ok===true);return true;}),
   createWorkspace:name=>run(async()=>{rootOnly();const v=await api("workspace/create",{name});received(typeof v.id==="string"&&v.id&&typeof v.name==="string"&&v.revision===1);workspaces=[];workspace=null;workspaceAfter=null;terms=[];termAfter=null;membershipPage=null;clearTerm();return {id:v.id,name:v.name,revision:v.revision};}),
   publishTerm:name=>run(async()=>{rootOnly();const v=await api("term/publish",{name});received(typeof v.id==="string"&&v.id&&typeof v.name==="string"&&v.revision===1&&v.archived===false);terms=[];termAfter=null;clearTerm();return {id:v.id,name:v.name,revision:v.revision};}),
   archiveTerm:()=>run(async()=>{rootOnly();need(term&&!term.archived);const before=term,v=await api("term/archive",{term:before.id,expectedRevision:before.revision});received(v.id===before.id&&v.name===before.name&&v.revision===before.revision+1&&v.archived===true);term=copy(v);terms=terms.map(x=>x.id===v.id?copy(v):x);return copy(term);}),
   readMembers:()=>run(()=>loadMembers()),
   nextMembers:()=>run(()=>{const p=currentMembers();need(p?.after);return loadMembers(p.after);}),
   inviteMember:(name,role)=>run(async()=>{const p=membershipScope();need(workspace.role==="root"?["manager","representative"].includes(role):role==="representative");
    const v=await api("invite",{...p,name,role});received(typeof v.membership?.actor==="string"&&v.membership.actor&&typeof v.username==="string"&&v.username&&typeof v.invitation==="string"&&v.invitation&&v.expiresInSeconds===3600&&v.membership.acceptancePending===true);
    adoptMembership(v,p,v.membership.actor,role,true);return {username:v.username,secret:v.invitation,expiresInSeconds:v.expiresInSeconds};
   }),
   revokeMember:target=>run(async()=>{const p=membershipScope(),row=currentMembers()?.items.find(x=>x.actor===target);need(row?.membershipActive&&(workspace.role==="root"||row.role==="representative"));const v=await api("revoke",{...p,target});adoptMembership(v,p,target,row.role,false);return true;}),
   readAccounts:()=>run(()=>loadAccounts()),
   nextAccounts:()=>run(()=>{rootOnly();need(accountPage?.after);return loadAccounts(accountPage.after);}),
   readAccount:target=>run(async()=>{rootOnly();need(accountPage?.items.some(x=>x.id===target));selectedAccount=null;const v=accountView((await api("account/read",{target})).account);received(v.id===target);selectedAccount=v;return copy(v);}),
   changeAccount:(target,operation)=>run(async()=>{rootOnly();const before=selectedAccount;need(before?.id===target&&before.role==="member"&&["reset","disable","enable"].includes(operation)&&(operation==="reset"||before.active===(operation==="disable")));const v=await api("account/change",{target,operation,expectedGeneration:before.generation}),a=accountView(v.account);received(a.id===before.id&&a.username===before.username&&a.role==="member"&&a.generation===before.generation+1&&a.active===(operation==="reset"?before.active:operation==="enable")&&(operation==="reset"?typeof v.secret==="string"&&!!v.secret:!Object.hasOwn(v,"secret")));selectedAccount=null;accountPage=null;membershipPage=null;return operation==="reset"?{username:a.username,secret:v.secret}:null;}),
   grantExisting:(target,name,role)=>run(async()=>{rootOnly();const p=membershipScope();need(selectedAccount?.id===target&&selectedAccount.role==="member"&&selectedAccount.active&&["manager","representative"].includes(role));const v=await api("grant-existing",{...p,target,name,role});adoptMembership(v,p,target,role,true);return true;}),
   refresh:()=>run(()=>loadWorkspaces()),
   nextWorkspaces:()=>run(()=>{need(workspaceAfter);return loadWorkspaces(workspaceAfter);}),
   chooseWorkspace:id=>run(async()=>{const x=workspaces.find(w=>w.id===id);need(x);workspace=copy(x);membershipPage=null;selectedAccount=null;terms=[];termAfter=null;clearTerm();return loadTerms();}),
   nextTerms:()=>run(()=>{need(termAfter);return loadTerms(termAfter);}),
   chooseTerm:id=>run(async()=>{const x=terms.find(t=>t.id===id);need(x);term=copy(x);files=[];fileCursor=null;clearFile();return globalRole==="root"?copy(term):loadFiles();}),
   nextFiles:()=>run(()=>{need(fileCursor);return loadFiles(fileCursor);}),
   chooseFile:id=>run(async()=>{const x=files.find(f=>f.id===id);need(x);const p=base(),v=pinned(await api("file/read",{space:p.space,term:p.term,id}),p);if(v.file?.id!==id||v.file.revision!==x.revision||v.termArchived!==term.archived)throw new ApiError(409);file=copy(v.file);details=null;return loadDetails();}),
   createFile:name=>run(async()=>{const p=base();need(!term.archived);const v=await api("file/create",{...p,name});if(v.revision!==p.expectedRevision+1||!v.file?.id||v.file.revision!==1){const e=Error("Invalid create acknowledgement");e.transport=true;throw e;}workspace.revision=v.revision;file=copy(v.file);files=[copy(file)];fileCursor=null;details=null;return copy(file);}),
   loadDetails:()=>run(loadDetails),
   detailPage:(kind,direction)=>run(()=>detailPage(kind,direction)),
   firstFiles:()=>run(()=>loadFiles(null)),
   firstTerms:()=>run(()=>loadTerms(null)),
   firstWorkspaces:()=>run(()=>loadWorkspaces(null)),
   reuseFiles:(termId,next=false)=>run(async()=>{const target=writable(),sourceTerm=terms.find(x=>x.id===termId);need(sourceTerm,"Choose an authorized term from the current term page");const prior=next?reuse?.cursor:null;need(!next||reuse?.term.id===termId&&prior);const p={space:target.space,term:termId,expectedRevision:target.expectedRevision,expectedTermRevision:sourceTerm.revision};
    const v=pinned(await api("files",{...p,limit:LIMIT,cursor:prior}),p),rows=page(v.files);received(rows.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));reuse={term:copy(sourceTerm),files:rows.filter(x=>x.id!==target.file),cursor:checkedCursor(v.cursor,prior),source:null,preview:null};return copy(reuse);
   }),
   reuseSource:(id)=>run(async()=>{const target=writable(),row=reuse?.files.find(x=>x.id===id);need(row&&id!==target.file);reuse.preview=null;reuse.source=null;const p={space:target.space,term:reuse.term.id,expectedRevision:target.expectedRevision,expectedTermRevision:reuse.term.revision};const v=pinned(await api("file/read",{space:p.space,term:p.term,id}),p);if(v.file?.id!==id||v.file.revision!==row.revision||v.file.archived!==row.archived||v.termArchived!==reuse.term.archived)throw new ApiError(409);const source={...p,file:id,expectedFileRevision:row.revision};const [a,b]=await Promise.all(["course","instructor"].map(kind=>api("catalog/page",{stamp:source,kind,limit:LIMIT,after:null})));for(const x of [a,b])pinned(x,source,true);reuse.source={stamp:source,file:copy(v.file),courses:page(a.items),instructors:page(b.items),more:{courses:checkedCursor(a.nextAfter,null),instructors:checkedCursor(b.nextAfter,null)}};return copy(reuse.source);
   }),
   reuseNext:(kind)=>run(async()=>{writable();const s=reuse?.source;need(s&&["courses","instructors"].includes(kind)&&s.more[kind]);const prior=s.more[kind],v=pinned(await api("catalog/page",{stamp:s.stamp,kind:kind==="courses"?"course":"instructor",limit:LIMIT,after:prior}),s.stamp,true);s[kind]=page(v.items);s.more[kind]=checkedCursor(v.nextAfter,prior);reuse.preview=null;return copy(s);}),
   previewReuse:(courses,instructors)=>run(async()=>{const target=writable(),s=reuse?.source;need(s&&Array.isArray(courses)&&Array.isArray(instructors)&&courses.length+instructors.length>=1&&courses.length+instructors.length<=12);reuse.preview=null;const picks=[...courses.map(id=>({kind:"course",id})),...instructors.map(id=>({kind:"instructor",id}))];need(new Set(picks.map(x=>JSON.stringify([x.kind,x.id]))).size===picks.length&&picks.every(x=>s[x.kind==="course"?"courses":"instructors"].some(y=>y.id===x.id)));
    const records=[];for(let i=0;i<picks.length;i+=4){const part=await Promise.all(picks.slice(i,i+4).map(async x=>{const v=pinned(await api("catalog/detail",{stamp:s.stamp,...x}),s.stamp,true);received(v.publicationAllowed===false&&v.record?.id===x.id&&rev(v.record.recordRevision)&&typeof v.record.name==="string");return {...x,record:v.record};}));records.push(...part);}
    reuse.preview={source:copy(s.stamp),target,records};return copy(reuse.preview);
   }),
   applyReuse:()=>run(async()=>{const target=writable(),p=reuse?.preview;need(p&&JSON.stringify(p.target)===JSON.stringify(target),"Read and confirm a fresh copy preview");const picks=kind=>p.records.filter(x=>x.kind===kind).map(x=>({id:x.id,expectedRecordRevision:x.record.recordRevision}));
    const v=await api("catalog/copy",{source:p.source,target,courses:picks("course"),instructors:picks("instructor")});received(v.publicationAllowed===false&&v.termSpecificDataCopied===false&&Array.isArray(v.courses)&&Array.isArray(v.instructors));const all=[...v.courses,...v.instructors];received(new Set(all.map(x=>x.id)).size===all.length&&all.every(x=>typeof x.id==="string"&&x.id&&x.recordRevision===1&&x.origin?.term===p.source.term&&x.origin.file===p.source.file));
    for(const [kind,rows] of [["course",v.courses],["instructor",v.instructors]]){const expected=p.records.filter(x=>x.kind===kind);received(rows.length===expected.length&&expected.every(x=>rows.filter(y=>y.id!==x.id&&y.origin.id===x.id&&y.origin.recordRevision===x.record.recordRevision&&y.name===x.record.name&&(kind==="instructor"?y.max100===null&&y.appointment===x.record.appointment&&y.external===x.record.external&&y.department===x.record.department:y.code===x.record.code&&y.theory100===x.record.theory100&&y.practical100===x.record.practical100&&JSON.stringify(y.metadata)===JSON.stringify(x.record.metadata)&&Array.isArray(y.aliases)&&y.aliases.length===x.record.aliases.length&&y.aliases.every((a,i)=>a.state==="pending"&&a.evidence===null&&["title","curriculum","entryFrom","entryThrough"].every(k=>a[k]===x.record.aliases[i][k])))).length===1));}
    return adopt(v);
   }),
   readCatalog:(kind,id)=>run(async()=>{need(["course","instructor"].includes(kind)&&details?.[kind==="course"?"courses":"instructors"].some(x=>x.id===id));catalogDetail=null;const p=stamp(),v=pinned(await api("catalog/detail",{stamp:p,kind,id}),p,true),x=v.record;received(v.publicationAllowed===false&&x?.id===id&&rev(x.recordRevision)&&typeof x.name==="string"&&typeof v.archived==="boolean");
    if(kind==="course")received(typeof x.code==="string"&&Number.isSafeInteger(x.theory100)&&Number.isSafeInteger(x.practical100)&&x.metadata&&Object.keys(x.metadata).sort().join(",")==="cohort,curriculum,degree,major,track"&&Object.values(x.metadata).every(y=>y===null||typeof y==="string")&&Array.isArray(x.aliases)&&x.aliases.length<=20&&x.aliases.every(a=>a&&Object.keys(a).sort().join(",")==="curriculum,entryFrom,entryThrough,evidence,state,title"&&typeof a.title==="string"&&typeof a.curriculum==="string"&&["pending","confirmed","rejected"].includes(a.state)&&[a.entryFrom,a.entryThrough,a.evidence].every(y=>y===null||typeof y==="string")));
    else received(["faculty","visiting","assistant","unknown"].includes(x.appointment)&&typeof x.department==="string"&&typeof x.external==="boolean"&&(x.max100===null||Number.isSafeInteger(x.max100)));
    catalogDetail={kind,id,record:copy(x),archived:v.archived};return copy(catalogDetail);
   }),
   changeCourse:(id,fields,newAlias=null)=>run(async()=>{const d=catalogDetail;need(d?.kind==="course"&&d.id===id&&!d.archived);const x=d.record;need(fields&&Object.keys(fields).sort().join(",")==="code,metadata,name,practical100,theory100"&&typeof fields.code==="string"&&typeof fields.name==="string"&&Number.isSafeInteger(fields.theory100)&&Number.isSafeInteger(fields.practical100)&&fields.theory100>=0&&fields.practical100>=0&&fields.theory100+fields.practical100>0&&fields.theory100<=1000000&&fields.practical100<=1000000&&fields.metadata&&Object.keys(fields.metadata).sort().join(",")==="cohort,curriculum,degree,major,track"&&Object.values(fields.metadata).every(y=>y===null||typeof y==="string"));
    const aliases=copy(x.aliases);if(newAlias!==null){need(aliases.length<20&&typeof newAlias.title==="string"&&newAlias.title.trim()&&typeof newAlias.curriculum==="string"&&newAlias.curriculum.trim());const from=newAlias.entryFrom,through=newAlias.entryThrough;need([from,through].every(v=>v===null||typeof v==="string"&&/^\d{4}$/.test(v))&&(!from||!through||from<=through));need(!aliases.some(a=>a.title===newAlias.title&&a.curriculum===newAlias.curriculum&&a.entryFrom===from&&a.entryThrough===through),"Duplicate alias");aliases.push({title:newAlias.title,curriculum:newAlias.curriculum,entryFrom:from,entryThrough:through,state:"pending",evidence:null});}
    const v=await api("catalog/course/change",{stamp:writable(),id,expectedRecordRevision:x.recordRevision,...fields,aliases});received(v.publicationAllowed===false&&v.record?.id===id&&v.record.recordRevision===x.recordRevision+1&&JSON.stringify(v.record.origin)===JSON.stringify(x.origin)&&v.record.aliases?.length===aliases.length&&x.aliases.every((a,i)=>JSON.stringify(a)===JSON.stringify(v.record.aliases[i]))&&(newAlias===null||v.record.aliases.at(-1)?.state==="pending"&&v.record.aliases.at(-1)?.evidence===null));return adopt(v);
   }),
   changeInstructor:(id,fields)=>run(async()=>{const d=catalogDetail;need(d?.kind==="instructor"&&d.id===id&&!d.archived);const x=d.record;need(fields&&Object.keys(fields).sort().join(",")==="appointment,department,external,max100,name"&&typeof fields.name==="string"&&["faculty","visiting","assistant","unknown"].includes(fields.appointment)&&typeof fields.external==="boolean"&&(fields.department===null||typeof fields.department==="string")&&(!fields.external||!!fields.department?.trim())&&(fields.max100===null||Number.isSafeInteger(fields.max100)&&fields.max100>=0&&fields.max100<=1000000));const v=await api("catalog/instructor/change",{stamp:writable(),id,expectedRecordRevision:x.recordRevision,...fields});received(v.publicationAllowed===false&&v.record?.id===id&&v.record.recordRevision===x.recordRevision+1&&JSON.stringify(v.record.origin)===JSON.stringify(x.origin));return adopt(v);}),
   createCourse:(code,name,theory100,practical100)=>run(async()=>adopt(await api("catalog/course/create",{stamp:writable(),code,name,theory100,practical100}))),
   createInstructor:(name,appointment,max100)=>run(async()=>adopt(await api("catalog/instructor/create",{stamp:writable(),name,appointment,max100,external:false,department:null}))),
   saveDemand:(course,requested)=>run(async()=>{const row=details?.demand.find(x=>x.id===course);need(row);return adopt(await api("demand/save",{stamp:writable(),course,expectedDemandRevision:row.demandRevision??0,requested}));}),
   readEvaluation:(instructor,course)=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor)&&details?.courses.some(c=>c.id===course));const p=stamp();evaluation=null;evaluation={...copy(pinned(await api("evaluation/read",{stamp:p,instructor,course}),p,true)),instructor,course};return copy(evaluation);}),
   saveEvaluation:(instructor,course,expectedEvaluationRevision,scores)=>run(async()=>{need(evaluation?.instructor===instructor&&evaluation.course===course&&expectedEvaluationRevision===(evaluation.evaluation?.revision??0),"Read the exact evaluation first");need(details?.instructors.some(i=>i.id===instructor)&&details?.courses.some(c=>c.id===course));return adopt(await api("evaluation/save",{stamp:writable(),instructor,course,expectedEvaluationRevision,scores}));}),
   readOffering:id=>run(async()=>{if(id===null){selectedOffering=null;preview=null;return null;}return getOffering(id);}),
   clearPreview:()=>{need(!busy);preview=null;},
   peerFiles:()=>run(()=>peerFiles()),
   peerNextFiles:()=>run(()=>{need(coord?.cursor);return peerFiles(coord.cursor);}),
   peerRead:id=>run(()=>peerRead(id)),
   peerNextCourses:()=>run(()=>{need(coord?.peer?.next);return peerRead(coord.peer.file.id,coord.peer.next);}),
   createSharedOffering:(main,other,capacity,seats,otherSeats,program,cohort,otherProgram,otherCohort)=>run(async()=>{
    const pins=peerPins();need(details?.courses.some(x=>x.id===main)&&coord.peer.courses.some(x=>x.id===other));
    const part=(pin,course,kind,seats,programLabel,cohortLabel)=>({...pin,course,kind,seats,coverage:"pending",approvalRef:null,approver:null,programLabel,cohortLabel});
    const v=await api("offering/create",{...base(),capacity,participants:[part(pins[0],main,"main",seats,program,cohort),part(pins[1],other,"equivalent",otherSeats,otherProgram,otherCohort)]});return adoptMany(v,pins);
   }),
   createSharedContext:(name,rooms)=>run(async()=>{need(details&&!details.context&&coord?.peer&&coord.peer.context===null);const pins=peerPins();return adoptMany(await api("teaching/context/create",{...base(),name,files:pins,rooms}),pins);}),
   configureSplitComponent:(id,theory100,practical100)=>run(async()=>{activeOffering(id);const o=selectedOffering;need(o?.id===id&&o.components.length===0);const components=splitComponents(o.participants,theory100,practical100),pins=sharedPins(o);return adoptMany(await api("offering/components",{...base(),offering:id,expectedOfferingRevision:o.revision,files:pins,components}),pins);}),
   readSharedRule:instructor=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor));const p=fullContext();rule=null;rule={instructor,record:pinned(await api("teaching/rules/read",{...p,instructorFile:file.id,instructor}),p).rules};return copy(rule);}),
   editContextRule:(instructor,remove,includeOffering,availability,maxOccupiedMinutes)=>run(async()=>{
    const p=fullContext(),pins=fullPins();need(rule?.instructor===instructor&&rule.record&&rule.record.instructorFile===file.id&&rule.record.context===p.context&&details.instructors.some(i=>i.id===instructor),"Read the exact existing rule");
    const prior=rule.record.eligible.map(([file,course])=>({file,course})),key=x=>JSON.stringify([x.file,x.course]);
    need(Array.isArray(remove)&&new Set(remove).size===remove.length&&remove.every(k=>prior.some(x=>key(x)===k)),"Remove only displayed existing links");
    const eligible=new Map(prior.filter(x=>!remove.includes(key(x))).map(x=>[key(x),x]));
    if(includeOffering){activeOffering(includeOffering);need(selectedOffering?.id===includeOffering);for(const x of selectedOffering.participants){need(pins.some(p=>p.file===x.file));eligible.set(key(x),{file:x.file,course:x.course});}}
    need(eligible.size<=1000&&Array.isArray(availability)&&availability.length>=1&&availability.length<=200&& (maxOccupiedMinutes===null||Number.isSafeInteger(maxOccupiedMinutes)&&maxOccupiedMinutes>=0&&maxOccupiedMinutes<=10080));
    return adoptMany(await api("teaching/rules/change",{...p,files:pins,instructorFile:file.id,instructor,eligible:[...eligible.values()],availability,maxOccupiedMinutes}),pins);
   }),
   appendPolicySlot:(expectedPolicyRevision,sourceIndex,day,startMinute)=>run(async()=>{
    const p=fullContext(),pins=fullPins(),record=details.policy;need(record&&record.revision===expectedPolicyRevision&&Number.isSafeInteger(sourceIndex)&&sourceIndex>=0&&sourceIndex<record.policy.templates.length,"Read the exact policy first");
    const policy=copy(record.policy),extra=shiftTemplate(policy.templates[sourceIndex],day,startMinute);
    need(policy.templates.length<200&&!policy.templates.some(t=>t.day===extra.day&&t.startMinute===extra.startMinute&&t.endMinute===extra.endMinute&&t.theory100===extra.theory100&&t.practical100===extra.practical100),"Duplicate or excessive templates");
    policy.templates.push(extra);
    return adoptMany(await api("teaching/policy/save",{...p,files:pins,expectedPolicyRevision,policy}),pins);
   }),
   createSharedRule:(id,instructor,availability,maxOccupiedMinutes)=>run(async()=>{const {o,pins}=selectedShared(id);need(rule?.instructor===instructor&&rule.record===null,"Existing rules require complete editor");return adoptMany(await api("teaching/rules/create",{...fullContext(),files:pins,instructorFile:file.id,instructor,eligible:o.participants.map(x=>({file:x.file,course:x.course})),availability,maxOccupiedMinutes}),pins);}),
   createSharedPolicy:(id,reference,theoryMinutes,practicalMinutes,gap,slots,minimumDirectQuality,requireKnownCreditCap)=>run(async()=>{const {o,pins}=selectedShared(id);need(!details.policy&&o.components.length>0&&Number.isSafeInteger(theoryMinutes)&&theoryMinutes>0&&Number.isSafeInteger(practicalMinutes)&&practicalMinutes>0&&Number.isSafeInteger(gap)&&gap>=0);
    const signatures=[...new Map(o.components.map(x=>[x.theory100+":"+x.practical100,x])).values()],templates=[];
    for(const sig of signatures){const t=sig.theory100*theoryMinutes/100,p=sig.practical100*practicalMinutes/100;need(Number.isInteger(t)&&Number.isInteger(p)&&t+p>0,"Fractional minutes require explicit policy");for(const {day,startMinute} of slots){let at=startMinute;const segments=[],breaks=[];if(t){segments.push({startMinute:at,endMinute:at+t,kind:"theory"});at+=t;}if(t&&p&&gap){breaks.push({startMinute:at,endMinute:at+gap});at+=gap;}if(p){segments.push({startMinute:at,endMinute:at+p,kind:"practical"});at+=p;}need(at<=1440);templates.push({day,startMinute,endMinute:at,theory100:sig.theory100,practical100:sig.practical100,segments,breaks});}}
    return adoptMany(await api("teaching/policy/save",{...fullContext(),files:pins,expectedPolicyRevision:0,policy:{evidenceReference:reference,minutesPerTheoryCredit:theoryMinutes,minutesPerPracticalCredit:practicalMinutes,requireKnownCreditCap,minimumDirectQuality,templates,cohorts:[]}}),pins);
   }),
   configureSharedComponent:id=>run(async()=>{activeOffering(id);const o=selectedOffering;need(o?.id===id&&o.components.length===0&&o.participants.length>=2);const a=o.participants[0];need(o.participants.every(x=>x.theory100===a.theory100&&x.practical100===a.practical100),"Different credits require explicit additional components");const pins=sharedPins(o);return adoptMany(await api("offering/components",{...base(),offering:id,expectedOfferingRevision:o.revision,files:pins,components:[{theory100:a.theory100,practical100:a.practical100,participants:o.participants.map(x=>({file:x.file,course:x.course})),evidenceRef:null}]}),pins);}),
   createOffering:(course,capacity,seats,programLabel,cohortLabel)=>run(async()=>{need(details?.courses.some(x=>x.id===course));const p=writable(),v=await api("offering/create",{...base(),capacity,participants:[{file:p.file,course,expectedFileRevision:p.expectedFileRevision,kind:"main",seats,coverage:"pending",approvalRef:null,approver:null,programLabel,cohortLabel}]});return adoptLocal(v);}),
   configureComponent:id=>run(async()=>{localOffering(id);need(selectedOffering?.id===id&&selectedOffering.components.length===0&&selectedOffering.participants.length===1);const a=selectedOffering.participants[0];need(a.file===file.id);return adoptLocal(await api("offering/components",{...base(),offering:id,expectedOfferingRevision:selectedOffering.revision,files:localPins(),components:[{theory100:a.theory100,practical100:a.practical100,participants:[{file:a.file,course:a.course}],evidenceRef:null}]}));}),
   createContext:(name,rooms)=>run(async()=>{need(details&&!details.context);return adoptLocal(await api("teaching/context/create",{...base(),name,files:localPins(),rooms}));}),
   readRule:instructor=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor));const p=localContext();rule=null;rule={instructor,record:pinned(await api("teaching/rules/read",{...p,instructorFile:file.id,instructor}),p).rules};return copy(rule);}),
   saveRule:(instructor,course,availability,maxOccupiedMinutes)=>run(async()=>{need(rule?.instructor===instructor&&details.courses.some(x=>x.id===course));if(rule.record){const a=rule.record.availability;need(rule.record.eligible.length===1&&a.length>=1&&a.length<=2&&(a.length===1||a[0][1]===a[1][1]&&a[0][2]===a[1][2]),"Use complete rule editor");}return adoptLocal(await api(rule.record?"teaching/rules/change":"teaching/rules/create",{...localContext(),files:localPins(),instructorFile:file.id,instructor,eligible:[{file:file.id,course}],availability,maxOccupiedMinutes}));}),
   savePolicy:(course,reference,theoryMinutes,practicalMinutes,gap,slots,minimumDirectQuality,requireKnownCreditCap)=>run(async()=>{const x=details?.courses.find(x=>x.id===course);need(!details?.policy,"Existing policy is read-only in this limited editor");need(x&&theoryMinutes>0&&practicalMinutes>0&&gap!==null);const t=x.theory100*theoryMinutes/100,p=x.practical100*practicalMinutes/100;need(Number.isInteger(t)&&Number.isInteger(p)&&(gap===0||t>0&&p>0));const templates=slots.map(({day,startMinute})=>{let at=startMinute;const segments=[],breaks=[];if(t){segments.push({startMinute:at,endMinute:at+t,kind:"theory"});at+=t;}if(gap){breaks.push({startMinute:at,endMinute:at+gap});at+=gap;}if(p){segments.push({startMinute:at,endMinute:at+p,kind:"practical"});at+=p;}need(at<=1440);return {day,startMinute,endMinute:at,theory100:x.theory100,practical100:x.practical100,segments,breaks};});return adoptLocal(await api("teaching/policy/save",{...localContext(),files:localPins(),expectedPolicyRevision:details.policy?.revision??0,policy:{evidenceReference:reference,minutesPerTheoryCredit:theoryMinutes,minutesPerPracticalCredit:practicalMinutes,requireKnownCreditCap,minimumDirectQuality,templates,cohorts:[]}}));}),
   createSession:(o,component,instructor,room,day,start,end)=>run(async()=>{const input=sessionInput(o,component,instructor,room,slot(day,start,end));return adoptMany(await api("teaching/session/create",input),input.files);}),
   editSession:(id,instructor,room,day,start,end)=>run(async()=>{const x=details?.sessions.find(x=>x.id===id);need(x&&x.state==="draft"&&!x.locked&&x.instructorFile===file.id);await getOffering(x.offering);const input=sessionInput(x.offering,x.component,instructor,room,slot(day,start,end));return adoptMany(await api("teaching/session/edit",{id,expectedSessionRevision:x.revision,session:input}),input.files);}),
   changeSession:(id,operation)=>run(async()=>{const x=details?.sessions.find(x=>x.id===id);need(x&&x.state==="draft"&&x.instructorFile===file.id&&["lock","unlock","cancel"].includes(operation));const o=await getOffering(x.offering),pins=contextPins([file.id,...o.participants.map(p=>p.file)]);return adoptMany(await api("teaching/session/change",{...base(),context:details.context.id,files:pins,id,expectedSessionRevision:x.revision,operation}),pins);}),
   previewPlan:(offering,newGroups)=>run(()=>previewTargets([{offering,newGroups}])),
   previewBatch:targets=>run(()=>previewTargets(targets)),
   applyPlan:id=>run(async()=>{need(preview?.value.proposals.some(p=>p.proposal===id&&p.assignments.length>0));
    const {plan,targets}=preview,candidate=preview.value.proposals.find(p=>p.proposal===id),{delta,groups}=planDeltas(plan.files,targets,candidate.assignments);
    const v=await api("plan/apply",{plan,proposal:id}),steps=candidate.assignments.length+groups.length;
    received(v.proposal===id&&v.publicationAllowed===false&&v.termRevision===term.revision&&v.revision===workspace.revision+steps&&Array.isArray(v.sessions)&&v.sessions.length===candidate.assignments.length&&Array.isArray(v.createdOfferings)&&v.createdOfferings.length===groups.length&&new Set(v.createdOfferings).size===groups.length&&v.files&&!Array.isArray(v.files)&&Object.keys(v.files).length===plan.files.length&&plan.files.every(p=>v.files[p.file]===p.expectedFileRevision+delta.get(p.file)));
    const cloned=new Map(groups.map((g,i)=>[g,v.createdOfferings[i]])),seen=new Set();
    for(let i=0;i<v.sessions.length;i++){const s=v.sessions[i],a=candidate.assignments[i],x=a.assignment;received(s&&typeof s.id==="string"&&!seen.has(s.id)&&s.offering===(a.newGroup?cloned.get(x.target):a.template)&&s.instructorFile===x.instructorFile&&s.instructor===x.instructor&&s.room===x.room&&s.day===x.slot.day&&s.startMinute===x.slot.startMinute&&s.endMinute===x.slot.endMinute&&s.state==="draft"&&s.publicationAllowed===false&&(!a.newGroup?s.component===a.sourceComponent:typeof s.component==="string"));seen.add(s.id);}
    received(delta.get(file.id)===steps);for(const f of files)if(Object.hasOwn(v.files,f.id))f.revision=v.files[f.id];return adopt({...v,fileRevision:v.files[file.id]},steps);
   }),
   history:(cursor=null)=>run(async()=>{const p=base(),v=pinned(await api("history",{space:p.space,expectedRevision:p.expectedRevision,limit:LIMIT,cursor}),p);received(Array.isArray(v.events)&&v.events.length<=LIMIT);return copy(v);}),
   archiveFile:()=>run(async()=>{const p=writable(),v=await api("file/change",{...base(),id:p.file,expectedFileRevision:p.expectedFileRevision,operation:"archive",name:null});received(v.file?.id===p.file&&v.file.archived===true&&v.file.revision===p.expectedFileRevision+1);adopt({...v,fileRevision:v.file.revision});file=copy(v.file);files=files.map(x=>x.id===file.id?copy(file):x);return copy(file);}),
   readReportDetail:(kind,entity)=>run(async()=>{
    reportDetail=null;const p=stamp();need(details&&["header","offering","session","pending"].includes(kind));
    let equivalents=[];
    if(kind==="header"){need(entity===null);}
    if(kind==="pending")need(details.courses.some(x=>x.id===entity));
    if(kind==="session")need(details.sessions.some(x=>x.id===entity&&x.state==="draft")&&details.offerings.some(o=>o.id===details.sessions.find(x=>x.id===entity).offering));
    if(kind==="offering"){activeOffering(entity);const o=pinned(await api("offering/read",{...base(),id:entity}),p).offering;received(o?.id===entity&&Array.isArray(o.participants)&&o.participants.some(x=>x.file===p.file));equivalents=o.participants.filter(x=>x.kind==="equivalent").map(x=>({file:x.file,course:x.course,name:x.name}));}
    const v=pinned(await api("report/details/read",{stamp:p,kind,entity}),p,true);
    received(typeof v.current==="boolean"&&(v.record===null||rev(v.record.revision)&&v.record.fields&&typeof v.record.fields==="object"&&!Array.isArray(v.record.fields))&&(!v.current||v.record!==null));
    reportDetail={kind,entity,record:v.record,current:v.current,equivalents};return copy(reportDetail);
   }),
   saveReportDetail:(kind,entity,fields,confirmStale=false)=>run(async()=>{
    const d=reportDetail;need(d?.kind===kind&&d.entity===entity&&(!d.record||d.current||confirmStale),"Read the exact record and explicitly review stale fields");
    const keys={header:["major","degree","track","programCode","headName"],pending:["notes","capacity"],session:["givenName","familyName"],offering:["notes","examDate","examTime","groupNumber","equivalents"]}[kind];
    need(keys&&fields&&Object.keys(fields).length===keys.length&&keys.every(k=>Object.hasOwn(fields,k)));
    if(kind==="offering"){need(Array.isArray(fields.equivalents)&&fields.equivalents.length===d.equivalents.length);const key=x=>JSON.stringify([x.file,x.course]);need(new Set(fields.equivalents.map(key)).size===d.equivalents.length&&fields.equivalents.every(e=>d.equivalents.some(x=>key(x)===key(e))&&Object.keys(e).length===4&&Object.hasOwn(e,"type")&&Object.hasOwn(e,"programCode")));}
    const expectedRecordRevision=d.record?.revision??0,v=await api("report/details/save",{stamp:writable(),kind,entity,expectedRecordRevision,fields});
    received(v.publicationAllowed===false&&v.record?.revision===expectedRecordRevision+1);
    return adopt(v);
   }),
   report:audience=>run(async()=>{need(["student","education"].includes(audience));const p=stamp(),v=pinned(await api("report/snapshot",{...p,audience}),p,true);received(v.schema==="scoped-report-v1"&&v.space===p.space&&v.term===p.term&&v.file===p.file&&v.audience===audience&&v.publicationAllowed===false);return copy(v);}),
   download:(kind,format="weekly")=>run(async()=>{need(["student","education"].includes(kind)&&["weekly","mobile"].includes(format));const p=stamp(),res=await send("/scoped/v1/download/"+kind,kind==="student"?{...p,format}:p,true),type=res.headers.get("content-type"),suffix=kind==="education"&&type==="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"?"xlsx":kind==="student"&&type==="image/png"?"png":kind==="student"&&type==="application/zip"?"zip":null;received(suffix);const name="vahedchi-"+kind+"-r"+p.expectedRevision+"."+suffix;received(res.headers.get("content-disposition")==='attachment; filename="'+name+'"');const blob=await res.blob();received(blob.size>0&&blob.size<=64*1024*1024+64*512);return {blob,name};})
  };
 }
 global.VahedchiScopedClient={createScopedBrowserClient,credits100,nullableInt,minute,clock,ApiError,splitComponents,planDeltas,parseRuleWindows,shiftTemplate,scopeOverview,studentAgenda};
 if(typeof module!=="undefined"&&module.exports)module.exports=global.VahedchiScopedClient;
})(globalThis);
