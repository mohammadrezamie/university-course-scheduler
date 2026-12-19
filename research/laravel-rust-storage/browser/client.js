"use strict";
// Functional synthetic browser integration only. No token storage or arbitrary URL RPC.
(function (global) {
 const AUTH="/research/v1/auth/",SCOPE="/scoped/v1/",LIMIT=50;
 const ROUTES=new Set(["legacy/file/page","legacy/global/page","external/page","external/save","offering/review","offering/cancel","teaching/policy/revalidate","workspace/create","workspace/members/page","term/publish","term/archive","term/assign-semester","invite","revoke","account/page","account/read","account/change","grant-existing","workspace/page","term/page","files","file/read","file/create","catalog/page","catalog/course/create","catalog/instructor/create","catalog/detail","catalog/course/change","catalog/instructor/change","catalog/copy","demand/page","demand/save","evaluation/read","evaluation/save","report/snapshot","registration/read","registration/configure","registration/preview","registration/checkpoint","registration/finalize-preview","registration/finalize","registration/open-round","registration/restore-time-preview","registration/restore-time","registration/history","registration/snapshot","report/details/read","report/details/save","teaching/context/read","history","offering/page","offering/read","offering/create","offering/components","teaching/context/create","teaching/room/change","teaching/rules/read","teaching/commitments/read","teaching/commitments/save","teaching/choices/read","teaching/choices/save","teaching/rules/create","teaching/rules/change","teaching/policy/read","teaching/policy/compile","teaching/policy/save","teaching/sessions","teaching/session/create","teaching/session/preview","teaching/session/edit","teaching/session/edit-preview","teaching/repair/preview","teaching/repair/apply","teaching/session/change","plan/options","plan/preview","plan/apply","file/change"]);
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
 // Capacity-only advisory; never claim availability or create groups from this result.
 const ROOM_CEILINGS=Object.freeze({small:30,medium:45,large:55});
 function roomCapacityClass(capacity){if(!Number.isSafeInteger(capacity)||capacity<=0)return null;return capacity<=30?"small":capacity<=45?"medium":capacity<=55?"large":null;}
 function semesterInfo(value){
  const code=digits(value);if(!/^\d{3}[123]$/.test(code)||Number(code.slice(0,3))===0)return null;
  const year=1000+Number(code.slice(0,3)),season=Number(code[3]);
  return {code,year,nextYear:year+1,season,label:code+" — "+["","نیمسال اول","نیمسال دوم","تابستان"][season]+" "+year+"–"+(year+1)};
 }
 function validSemester(v){if(v===undefined)return true;const x=semesterInfo(v?.code);return !!x&&v.code===x.code&&v.academicYear===x.year&&v.nextYear===x.nextYear&&v.season===x.season&&v.label===x.label;}
 function termDisplay(t){return t.semester?.label? t.semester.label+(semesterInfo(t.name)?.code===t.semester.code?"":" · "+t.name):t.name;}
 function capacityDemandPreview(students,capacities){
  need(Number.isSafeInteger(students)&&students>=0&&students<=1000000,"Invalid student headcount");
  need(Array.isArray(capacities)&&capacities.length<=100,"Invalid room capacities");
  const usable=[...new Set(capacities.filter(c=>roomCapacityClass(c)!==null))].sort((a,b)=>a-b);
  if(students===0)return {students,groups:0,allocation:[],unserved:0,capacityOnly:true};
  if(!usable.length)return {students,groups:null,allocation:[],unserved:students,capacityOnly:true};
  const groups=Math.ceil(students/usable.at(-1)),low=Math.floor(students/groups),highCount=students%groups,allocation=[];
  for(const [size,count] of [[low+1,highCount],[low,groups-highCount]])if(count){
   const capacity=usable.find(c=>c>=size);need(capacity!==undefined,"Invalid group estimate");
   allocation.push({studentsPerGroup:size,groups:count,capacity,roomClass:roomCapacityClass(capacity)});
  }
  return {students,groups,allocation,unserved:0,capacityOnly:true};
 }
 // The user explicitly supplies the shared credit signature; residuals are arithmetic only.
 function splitComponents(participants,theory100,practical100){
  need(Array.isArray(participants)&&participants.length===2&&Number.isSafeInteger(theory100)&&Number.isSafeInteger(practical100)&&theory100>=0&&practical100>=0&&theory100+practical100>0,"Explicit positive common credit required");
  need(participants.every(x=>Number.isSafeInteger(x.theory100)&&Number.isSafeInteger(x.practical100)&&x.theory100>=theory100&&x.practical100>=practical100),"Common credit exceeds a participant");
  const link=x=>({file:x.file,course:x.course}),components=[{theory100,practical100,participants:participants.map(link),evidenceRef:null}];
  for(const x of participants){const t=x.theory100-theory100,p=x.practical100-practical100;if(t||p)components.push({theory100:t,practical100:p,participants:[link(x)],evidenceRef:null});}
  return components;
 }
 function explicitComponents(parts,text){
  need(Array.isArray(parts)&&parts.length>0&&parts.length<=20);
  const totals=parts.map(()=>[0,0]);
  const lines=digits(text).split(/\r?\n/);
  need(lines.length<=50);
  let count=0;
  const components=lines.map(line=>{
   const [theory,practice,...indexes]=line.trim().split(/\s+/);
   const theory100=credits100(theory),practical100=credits100(practice);
   need(theory100+practical100>0&&indexes.length>0&&new Set(indexes).size===indexes.length);
   const participants=indexes.map(index=>{
    const i=Number(index)-1;
    need(/^[1-9]\d?$/.test(index)&&parts[i]&&++count<=200);
    totals[i][0]+=theory100;totals[i][1]+=practical100;
    return {file:parts[i].file,course:parts[i].course};
   });
   return {theory100,practical100,participants,evidenceRef:null};
  });
  need(parts.every((p,i)=>totals[i][0]===p.theory100&&totals[i][1]===p.practical100));
  return components;
 }
 // Reconcile exactly the revisions touched by each physical group clone and session.
 function planDeltas(pins,targets,assignments){
  const delta=new Map(pins.map(p=>[p.file,0])),byTarget=new Map(),groups=new Set(),parts=new Set(),fitted=new Map();
  received(Array.isArray(assignments)&&assignments.length>0&&assignments.length<=32);
  const add=ids=>{for(const id of new Set(ids)){received(delta.has(id));delta.set(id,delta.get(id)+1);}};
  for(const a of assignments){const t=targets.find(t=>t.offering===a.template),x=a.assignment;
   received(t&&x&&Number.isSafeInteger(x.target)&&x.target>=0&&Number.isSafeInteger(x.part)&&x.part>=0&&typeof a.newGroup==="boolean"&&a.newGroup===(t.newGroups>0)&&typeof x.instructorFile==="string"&&x.slot&&Number.isSafeInteger(x.slot.day)&&Number.isSafeInteger(x.slot.startMinute)&&Number.isSafeInteger(x.slot.endMinute));
   if(t.fitRooms){
    const size=x.sizing;
    received(t.autoDemand&&t.newGroups>0&&targets.length===1&&Number.isSafeInteger(size?.seats)&&Number.isSafeInteger(size.roomCapacity)&&size.seats>0&&size.seats<=size.roomCapacity&&size.roomCapacity<=55);
    received(Array.isArray(t.componentIds)&&t.componentIds.length>0&&x.part<t.componentIds.length&&t.componentIds[x.part]===a.sourceComponent);
    const shares=size.shares;
    if(t.participants?.length>1){
     received(Array.isArray(shares)&&shares.length===t.participants.length&&shares.every((v,i)=>
      v?.file===t.participants[i].file&&v.course===t.participants[i].course&&Number.isSafeInteger(v.seats)&&v.seats>0&&v.seats<=size.seats));
     received(shares.reduce((sum,v)=>sum+v.seats,0)===size.seats);
    }else received(shares===undefined);
    const group=fitted.get(x.target)||{seats:size.seats,shares,seen:0,expected:t.componentIds.length};
    received(group.seats===size.seats&&(!shares||shares.every((v,i)=>v.seats===group.shares[i].seats)));
    group.seen++;fitted.set(x.target,group);
   }else received(x.sizing===undefined);
   const previous=byTarget.get(x.target);received(!previous||previous===a.template);byTarget.set(x.target,a.template);
   const part=x.target+":"+x.part;received(!parts.has(part));parts.add(part);
   if(a.newGroup&&!groups.has(x.target)){groups.add(x.target);add(t.files);}
   add([...t.files,x.instructorFile]);
  }
  for(const t of targets){const count=[...byTarget.values()].filter(id=>id===t.offering).length;received(count<=Math.max(1,t.newGroups));}
  for(const g of fitted.values())received(g.seen===g.expected);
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
 // Read-only planner review. Best-proposal reasons never describe other alternatives.
 const planReasons=Object.freeze({"offering-cancelled":"گروه لغوشده","policy-requires-components":"اجزای تدریس تعریف نشده","unbound-existing-session":"جلسه قبلی بدون جزء مشخص","capacity-unknown-or-zero":"ظرفیت نامشخص یا صفر","demand-unknown":"تقاضا نامشخص","existing-demand-excess":"گروه‌های موجود بیش از تقاضا","already-scheduled":"قبلاً زمان‌بندی شده","no-remaining-demand":"تقاضای باقیمانده ندارد","no-feasible-candidate":"گزینه مجاز پیدا نشد","demand-reserved-by-best-proposal":"تقاضا به گروه دیگری اختصاص یافته","not-selected-bounded-search":"در جست‌وجوی محدود انتخاب نشد","not-selected-joint-constraints":"با محدودیت‌های مشترک انتخاب نشد"});
 function proposalReviewSummary(preview,selected){
  const count=Array.isArray(preview?.targets)&&preview.targets.length<=12?preview.targets.length:null;
  const n=selected?.unassignedTargets;
  const unassigned=Number.isSafeInteger(n)&&n>=0&&n<=12&&(count===null||n<=count)?n:null;
  const enabled=selected?.qualityRankingEnabled;
  const m=selected?.qualityMetrics,validScore=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100;
  const quality=enabled===true&&m?.enabled===true&&m.basis==="direct-measured-course-scores"&&[m.minimumCourseMean,m.overallMean,m.crossCourseSpread].every(validScore)&&m.minimumCourseMean<=m.overallMean?{minimum:m.minimumCourseMean,mean:m.overallMean,spread:m.crossCourseSpread}:null;
  const qualityStatus=enabled===false?"در رتبه‌بندی از امتیاز کیفیت استفاده نشده است.":enabled===true?(quality?"رتبه‌بندی بر پایه امتیازهای مستقیم؛ تأیید رسمی نیست.":"رتبه‌بندی کیفیت فعال است؛ شاخص‌های تفصیلی در این پاسخ موجود نیست."):"وضعیت رتبه‌بندی کیفیت نامشخص است.";
  const outcomes=preview?.bestProposalOutcomes,targets=preview?.targets;
  let reasons=null;
  if(count!==null&&Array.isArray(outcomes)&&outcomes.length===count&&new Set(outcomes.map(x=>x?.target)).size===count&&outcomes.every(x=>Number.isSafeInteger(x?.target)&&x.target>=0&&x.target<count&&targets.some(t=>t?.target===x.target)&&typeof x.assigned==="boolean"&&typeof x.reason==="string")){
   const totals=new Map();for(const x of outcomes){if(x.assigned)continue;const label=Object.hasOwn(planReasons,x.reason)?planReasons[x.reason]:"دلیل دیگر یا نامشخص";totals.set(label,(totals.get(label)||0)+1);}
   reasons=[...totals].map(([label,count])=>({label,count}));
  }
  return {unassigned,qualityStatus,quality,reasons};
 }
 // The visible archived suffix is searchable too; keep identity and stored names unchanged.
 const fileDisplayName=x=>x.name+(x.archived?" (بایگانی)":"");
 // Filter only the currently authorized page; normalization is for matching, never identity.
 function filterFilePage(rows,query){
  const norm=x=>digits(x).normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u064b-\u065f\u0670\u0640\u200c\u200d]/g,'').replace(/\s+/g,' ').toLowerCase();
  const q=norm(query);return rows.filter(x=>norm(x.name).includes(q)||norm(fileDisplayName(x)).includes(q));
 }
 // Read only explicitly scoped history. Search metadata, never silently search private before/after values.
 function filterHistoryPage(rows,query,role){
  const q=digits(query).toLowerCase();return rows.filter(e=>(!role||e.role===role)&&[e.operation,e.actor,e.entity,e.term??"",String(e.revision),e.at].some(x=>x.toLowerCase().includes(q)));
 }
 function historyPageView(v,p,cursor){
  received(Array.isArray(v.events)&&v.events.length<=LIMIT);
  let after=cursor?.after??0;const ids=new Set();
  for(const e of v.events){
   received(e&&typeof e.id==="string"&&e.id&&!ids.has(e.id)&&rev(e.revision)&&e.revision>after&&e.revision<=p.expectedRevision&&[e.actor,e.role,e.operation,e.at].every(x=>typeof x==="string"&&x.length>0)&&typeof e.entity==="string"&&(e.entity.length>0||e.operation==="saveReportDetails"&&e.after?.kind==="header"&&typeof e.after.file==="string"&&e.after.file.length>0&&e.before?.kind==="header"&&e.before.file===e.after.file)&&(e.term===null||typeof e.term==="string")&&Array.isArray(e.changedFields)&&e.changedFields.every(x=>typeof x==="string")&&Object.hasOwn(e,"before")&&Object.hasOwn(e,"after"));ids.add(e.id);after=e.revision;
  }
  const next=v.cursor??null;
  received(next===null||typeof next==="object"&&!Array.isArray(next)&&Object.keys(next).sort().join(",")==="after,revision,space"&&next.space===p.space&&next.revision===p.expectedRevision&&next.after===after&&v.events.length===LIMIT);
  return copy({revision:v.revision,events:v.events,cursor:next});
 }
 // Read-only, page-local summary. Never turn a partial page or unknown demand into a whole-file total.
 function instructorGroups(rows){
  const labels={faculty:"هیئت علمی",visiting:"مدعو",assistant:"دستیار",external:"بیرون از گروه",unknown:"نوع همکاری نامشخص"};
  const groups=new Map(Object.entries(labels).map(([id,title])=>[id,{id,title,people:[]}]));
  for(const x of rows){
   const appointment=["faculty","visiting","assistant"].includes(x.appointment)?x.appointment:"unknown";
   const category=x.external?"external":appointment;
   groups.get(category).people.push({id:x.id,name:x.name,
    detail:[x.external?labels[appointment]:"",x.department||"گروه آموزشی نامشخص",
     x.max100==null?"سقف واحد نامشخص":"سقف واحد "+(x.max100/100).toLocaleString("fa-IR")].filter(Boolean).join(" · ")});
  }
  return [...groups.values()].filter(x=>x.people.length);
 }
 function scopeOverview(s){
  if(!s?.session||s.stale||!s.file||!s.details)return null;
  const d=s.details,rows=d.demand;need(Array.isArray(rows));
  let requested=0,assigned=0,unknown=0,remaining=0,excess=0,known=0;
  for(const x of rows){need(Number.isSafeInteger(x.draftGroups)&&x.draftGroups>=0);if(x.requested===null){unknown++;continue;}
   need(Number.isSafeInteger(x.requested)&&x.requested>=0);known++;requested+=x.requested;assigned+=x.draftGroups;remaining+=Math.max(0,x.requested-x.draftGroups);excess+=Math.max(0,x.draftGroups-x.requested);}
  return {courses:d.courses.length,instructors:d.instructors.length,groups:d.offerings.length,contextSessions:d.sessions.filter(x=>x.state==="draft").length,
   locked:d.sessions.filter(x=>x.state==="draft"&&x.locked).length,
   cancelled:d.sessions.filter(x=>x.state==="cancelled").length,
   demand:{known,unknown,requested,assigned,remaining,excess,page:d.pages.demand.length,more:!!d.more.demand},archived:!!(s.file.archived||s.term.archived)};
 }
 // Exact session timing: reserve the whole occupied interval, do not infer missing teaching evidence.
 function sessionTiming(x){
  if(x.teachingSegments==null){need(x.teachingMinutes==null,"Missing timing segments");return {teachingMinutes:null,segments:[],breaks:[]};}
  need(Array.isArray(x.teachingSegments)&&x.teachingSegments.length>=1&&x.teachingSegments.length<=20,"Invalid teaching segments");
  let at=x.startMinute,total=0;const breaks=[],segments=[];
  for(const s of x.teachingSegments){
   need(Number.isSafeInteger(s.startMinute)&&Number.isSafeInteger(s.endMinute)&&s.startMinute>=at&&s.endMinute>s.startMinute&&s.endMinute<=x.endMinute&&["theory","practical"].includes(s.kind),"Invalid teaching segment");
   if(s.startMinute>at)breaks.push({startMinute:at,endMinute:s.startMinute});segments.push({startMinute:s.startMinute,endMinute:s.endMinute,kind:s.kind});total+=s.endMinute-s.startMinute;at=s.endMinute;
  }
  need(segments[0].startMinute===x.startMinute&&at===x.endMinute&&total===x.teachingMinutes,"Invalid teaching totals");
  return {teachingMinutes:total,segments,breaks};
 }
 function educationReview(s){
  need(s?.schema==="scoped-report-v1"&&s.audience==="education"&&s.publicationAllowed===false&&typeof s.file==="string"&&[s.revision,s.termRevision,s.fileRevision].every(rev)&&Array.isArray(s.offerings)&&s.offerings.length<=1000&&Array.isArray(s.demand)&&s.demand.length<=3000);
  const str=x=>typeof x==="string"?x:"",key=p=>JSON.stringify([p.file,p.course]),counts=new Map(),groups=new Set(),sessionIds=new Set(),courseIds=new Set();
  const header=["major","degree","track","programCode","headName"].map(k=>str(s.header?.[k]));
  let sessions=0,participants=0,unassignedComponents=0,unknownComponents=0,missingGroup=0,missingExam=0,missingInstructor=0,unknownSeats=0,unknownPhysicalCapacity=0,unmet=0,unknownDemand=0;
  for(const o of s.offerings){
   need(typeof o.id==="string"&&!groups.has(o.id)&&Array.isArray(o.participants)&&o.participants.length>0&&Array.isArray(o.sessions)&&Array.isArray(o.components));groups.add(o.id);participants+=o.participants.length;need(participants<=3000);
   need(o.physicalCapacity==null||Number.isSafeInteger(o.physicalCapacity)&&o.physicalCapacity>=0&&o.physicalCapacity<=1000000);
   if(o.physicalCapacity==null)unknownPhysicalCapacity++;
   const keys=new Set();let main=0;
   for(const p of o.participants){need(typeof p.file==="string"&&typeof p.course==="string"&&!keys.has(key(p))&&["main","equivalent"].includes(p.kind)&&(p.seats===null||Number.isSafeInteger(p.seats)&&p.seats>=0));keys.add(key(p));if(p.kind==="main")main++;if(p.seats===null)unknownSeats++;if(p.file===s.file)counts.set(p.course,(counts.get(p.course)||0)+1);}
   need(main===1&&o.participants.some(p=>p.file===s.file));
   if(!str(o.groupNumber))missingGroup++;if(!str(o.details?.examDate)||!str(o.details?.examTime))missingExam++;
   if(!o.components.length)unknownComponents++;for(const comp of o.components){need(Number.isSafeInteger(comp.activeDraftSessions)&&comp.activeDraftSessions>=0);if(!comp.activeDraftSessions)unassignedComponents++;}
   for(const x of o.sessions){need(typeof x.id==="string"&&!sessionIds.has(x.id)&&++sessions<=3000&&Array.isArray(x.courses)&&x.courses.length&&x.courses.every(p=>keys.has(key(p)))&&new Set(x.courses.map(key)).size===x.courses.length);sessionIds.add(x.id);if(!str(x.details?.givenName)||!str(x.details?.familyName))missingInstructor++;}
  }
  for(const d of s.demand){need(typeof d.course==="string"&&!courseIds.has(d.course)&&(d.requested===null||Number.isSafeInteger(d.requested)&&d.requested>=0&&d.requested<=1000000));courseIds.add(d.course);if(d.requested===null)unknownDemand++;else unmet+=Math.max(0,d.requested-(counts.get(d.course)||0));}
  need(Array.isArray(s.externalDeliveries)&&s.externalDeliveries.every(e=>e.resourceBooking===false&&["inbound","outbound"].includes(e.direction)&&["pending","confirmed"].includes(e.status)));
  return {header,groups:groups.size,sessions,participants,unassignedComponents,unknownComponents,missingGroup,missingExam,missingInstructor,unknownSeats,unknownPhysicalCapacity,unmet,unknownDemand,external:s.externalDeliveries.length,revision:s.revision,termRevision:s.termRevision,fileRevision:s.fileRevision,archived:!!s.archived,termLabel:str(s.termLabel),fileLabel:str(s.fileLabel)};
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
    add({id:x.id,day:x.day,startMinute:x.startMinute,endMinute:x.endMinute,title:linked.map(p=>str(p.name)).join(" / "),courses:linked.map(p=>({id:p.course,name:str(p.name),cohort:str(p.cohortLabel)})),instructor:str(x.instructor),room:str(x.room),group:str(o.groupNumber)||String(index+1),provisional:!str(o.groupNumber),external:false,coverageUnknown:x.coverageUnknown===true,...sessionTiming(x)});
   }
  }
  for(const x of snapshot.externalDeliveries||[]){need(x.direction==="outbound"&&x.status==="confirmed"&&x.resourceBooking===false);
   add({id:"external:"+x.id,day:x.day,startMinute:x.startMinute,endMinute:x.endMinute,title:str(x.name),instructor:str(x.reportedInstructor),room:"",group:str(x.groupNumber),provisional:!str(x.groupNumber),external:true,coverageUnknown:false,teachingMinutes:null,segments:[],breaks:[]});
  }
  const start=Math.min(480,...items.map(x=>x.startMinute)),end=Math.max(1110,...items.map(x=>x.endMinute));
  const days=Array.from({length:7},(_,day)=>{const sessions=items.filter(x=>x.day===day).sort((a,b)=>a.startMinute-b.startMinute||b.endMinute-a.endMinute||a.id.localeCompare(b.id));let cluster=[],ends=[],max=-1;
   const flush=()=>{for(const x of cluster)x.lanes=ends.length;cluster=[];ends=[];max=-1;};
   for(const x of sessions){if(cluster.length&&x.startMinute>=max)flush();let lane=ends.findIndex(t=>t<=x.startMinute);if(lane<0)lane=ends.length;ends[lane]=x.endMinute;max=Math.max(max,x.endMinute);x.lane=lane;cluster.push(x);}flush();return {day,sessions};});
  return {start,end,days,count:items.length,revision:snapshot.revision,termLabel:str(snapshot.termLabel),fileLabel:str(snapshot.fileLabel)};
 }
 function createScopedBrowserClient(fetcher=global.fetch.bind(global)){
  let timePreview=null,registrationPreview=null,generatedPolicyPreview=null;
  let manualPage=null,groupParts=[],external=null,contextPeers=[],batchPage=null,batchPicks=[],moveReview=null,moveBoard=null,repairReview=null,repairSearch=null;
  let session=false,busy=false,stale=false,globalRole=null,membershipPage=null,accountPage=null,selectedAccount=null,workspaces=[],workspace=null,terms=[],term=null,files=[],file=null,workspaceAfter=null,termAfter=null,fileCursor=null,filePages=[],details=null,selectedOffering=null,evaluation=null,rule=null,commitmentEditor=null,choiceEditor=null,preview=null,coord=null,reportDetail=null,catalogDetail=null,reuse=null;
  function portfolioWarnings(v){
   received(Array.isArray(v.warnings)&&v.warnings.length<=1024&&v.warnings.every(x=>typeof x==="string"&&x.length>0&&x.length<=600));
   return v.warnings;
  }
  const clearTransient=()=>{timePreview=null;registrationPreview=null;generatedPolicyPreview=null;moveBoard=null;moveReview=null;repairReview=null;repairSearch=null;manualPage=null;groupParts=[];external=null;contextPeers=[];batchPage=null;batchPicks=[];membershipPage=null;selectedOffering=null;evaluation=null;rule=null;commitmentEditor=null;choiceEditor=null;preview=null;coord=null;reportDetail=null;catalogDetail=null;reuse=null;};
  const clear=()=>{clearTransient();globalRole=null;membershipPage=null;accountPage=null;selectedAccount=null;workspaces=[];workspace=null;terms=[];term=null;files=[];file=null;workspaceAfter=null;termAfter=null;fileCursor=null;filePages=[];details=null;};
  const clearTerm=()=>{clearTransient();term=null;files=[];file=null;fileCursor=null;filePages=[];details=null;};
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
  async function loadTerms(after=null){need(workspace);const v=await api("term/page",{space:workspace.id,expectedRevision:workspace.revision,limit:LIMIT,after});if(v.revision!==workspace.revision)throw new ApiError(409);terms=page(v.items);received(terms.every(x=>rev(x.revision)&&typeof x.archived==="boolean"&&validSemester(x.semester)));termAfter=checkedCursor(v.nextAfter,after);clearTerm();return copy(terms);}
  function checkedFileCursor(v,p,rows,stack){
   if(v==null)return null;
   received(typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")==="after,revision,space,term,termRevision"&&v.space===p.space&&v.term===p.term&&v.revision===p.expectedRevision&&v.termRevision===p.expectedTermRevision&&typeof v.after==="string"&&v.after===rows.at(-1)?.id&&rows.length===LIMIT&&!stack.some(x=>x?.after===v.after));return copy(v);
  }
  async function loadFiles(cursor=null,stack=[null]){
   const p=base(),v=pinned(await api("files",{...p,limit:LIMIT,cursor}),p),rows=page(v.files);
   received(rows.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));
   received(v.termRevision===p.expectedTermRevision);const next=checkedFileCursor(v.cursor,p,rows,stack);
   files=rows;fileCursor=next;filePages=stack;clearFile();return copy(files);
  }
  // Enumerate the complete active term file set without mutating the visible page.
  async function registrationPins(p){
   let cursor=null;const stack=[null],seen=new Set(),pins=[];
   for(let i=0;i<100;i++){
    const v=pinned(await api("files",{...p,limit:LIMIT,cursor}),p),rows=page(v.files);
    received(v.termRevision===p.expectedTermRevision&&rows.every(x=>rev(x.revision)&&typeof x.archived==="boolean"&&!seen.has(x.id)));
    for(const x of rows){seen.add(x.id);if(!x.archived)pins.push({file:x.id,expectedFileRevision:x.revision});}
    need(pins.length<=250,"Too many active files for one checkpoint");
    cursor=checkedFileCursor(v.cursor,p,rows,stack);
    if(!cursor){need(pins.length>0);return pins;}stack.push(cursor);
   }
   throw Error("File inventory exceeds checkpoint enumeration bound");
  }
  function checkedRegistrationPlan(v,p){
   received(v.publicationAllowed===false&&v.termRevision===p.expectedTermRevision&&Number.isSafeInteger(v.planRevision)&&v.planRevision>=0&&Array.isArray(v.rounds)&&v.rounds.length<=1000);
   received(v.rounds.every((x,i)=>typeof x.id==="string"&&x.id&&typeof x.label==="string"&&["main","supplementary","addDrop"].includes(x.phase)&&(x.date===null||typeof x.date==="string")&&v.rounds.findIndex(r=>r.id===x.id)===i));
   if(Object.hasOwn(v,"latest"))received(v.latest===null||rev(v.latest.seq)&&rev(v.latest.edition)&&Number.isSafeInteger(v.latest.roundIndex)&&v.latest.roundIndex>=0&&v.latest.roundIndex<v.rounds.length);
   if(v.activeRound!==undefined){const a=v.activeRound;received(a&&["unmanaged","finalized","draft"].includes(a.state));if(a.state!=="unmanaged")received(rev(a.finalizedSeq)&&Number.isSafeInteger(a.finalizedRoundIndex)&&a.finalizedRoundIndex>=0&&a.finalizedRoundIndex<v.rounds.length&&typeof a.roundId==="string");if(a.state==="draft")received(rev(a.openedRevision)&&typeof a.correction==="boolean"&&a.roundIndex===a.finalizedRoundIndex+(a.correction?0:1)&&v.rounds[a.roundIndex]?.id===a.roundId);if(a.state==="finalized")received(rev(a.finalizedRevision)&&v.rounds[a.finalizedRoundIndex]?.id===a.roundId);}
   return v;
  }
  function checkedRegistrationManifest(m,p){
   received(m?.schema==="registration-checkpoint-v1"&&m.space===p.space&&m.term===p.term&&m.status==="internal-review-checkpoint"&&m.publicationAllowed===false&&rev(m.seq)&&rev(m.edition)&&rev(m.sourceRevision)&&rev(m.termRevision)&&rev(m.planRevision)&&m.round&&typeof m.round.label==="string"&&Array.isArray(m.files)&&m.files.length>=1&&m.files.length<=250);
   received(new Set(m.files.map(f=>f.file)).size===m.files.length&&m.files.every(f=>typeof f.file==="string"&&rev(f.fileRevision)&&["student","education"].every(a=>/^[a-f0-9]{64}$/.test(f.digests?.[a]))));return m;
  }
  async function loadDetails(){clearTransient();const p=stamp();const [courses,instructors,demand,context,offerings]=await Promise.all([api("catalog/page",{stamp:p,kind:"course",limit:LIMIT,after:null}),api("catalog/page",{stamp:p,kind:"instructor",limit:LIMIT,after:null}),api("demand/page",{stamp:p,limit:LIMIT,after:null}),api("teaching/context/read",{stamp:p}),api("offering/page",{stamp:p,limit:LIMIT,after:null})]);for(const x of [courses,instructors,demand,context,offerings])pinned(x,p,true);const ctx=context.context;received(ctx===null||typeof ctx.id==="string"&&Array.isArray(ctx.files)&&ctx.files.some(x=>x.file===p.file&&x.revision===p.expectedFileRevision)&&Array.isArray(ctx.rooms));
   received(Array.isArray(offerings.items)&&offerings.items.length<=LIMIT&&offerings.items.every(x=>typeof x.id==="string"&&rev(x.revision)&&Array.isArray(x.courses)));
   let sessions=[],policy=null,sessionAfter=null,commitmentReview=null,teachingChoiceReview=null,scheduleReview=null;
   if(ctx){const at={...base(),context:ctx.id};const [s,r]=await Promise.all([api("teaching/sessions",{...at,limit:LIMIT,after:null}),api("teaching/policy/read",at)]);pinned(s,p);pinned(r,p);received(Array.isArray(s.items)&&s.items.length<=LIMIT);sessions=s.items;sessionAfter=s.nextAfter??null;policy=r.record;commitmentReview=Array.isArray(s.commitmentReview)?s.commitmentReview:null;teachingChoiceReview=s.teachingChoiceReview??null;scheduleReview=s.scheduleReview??null;}
   details={pages:{courses:[null],instructors:[null],demand:[null],offerings:[null],sessions:[null]},courses:page(courses.items),instructors:page(instructors.items),demand:page(demand.items),context:ctx,offerings:offerings.items,sessions,policy,commitmentReview,teachingChoiceReview,scheduleReview,more:{courses:courses.nextAfter??null,instructors:instructors.nextAfter??null,demand:demand.nextAfter??null,offerings:offerings.nextAfter??null,sessions:sessionAfter}};return copy(details);}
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
  async function peerFiles(cursor=null){const p=writable(),v=pinned(await api("files",{...base(),limit:LIMIT,cursor}),p);const rows=page(v.files);received(rows.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));received(v.termRevision===p.expectedTermRevision);coord={files:rows.filter(x=>x.id!==file.id&&!x.archived),cursor:checkedFileCursor(v.cursor,p,rows,[cursor]),peer:null};return copy(coord);}
  async function peerRead(id,after=null){need(coord?.files.some(x=>x.id===id));const p=base(),row=coord.files.find(x=>x.id===id);if(after!==null)need(coord.peer?.file.id===id&&coord.peer.next===after);
   const v=pinned(await api("file/read",{space:p.space,term:p.term,id}),p);if(v.file?.id!==id||v.file.revision!==row.revision||v.file.archived||v.termArchived)throw new ApiError(409);
   const stamp={...p,file:id,expectedFileRevision:row.revision};const [cat,ctx]=await Promise.all([api("catalog/page",{stamp,kind:"course",limit:LIMIT,after}),api("teaching/context/read",{stamp})]);pinned(cat,stamp,true);pinned(ctx,stamp,true);
   const next=checkedCursor(cat.nextAfter,after);coord.peer={file:copy(v.file),courses:page(cat.items),next,context:ctx.context};return copy(coord.peer);
  }
  // Independent read-only source navigation, without switching the active target.
  async function reuseTerms(after=null,stack=[null]){
   const p=writable(),v=await api("term/page",{space:p.space,expectedRevision:p.expectedRevision,limit:LIMIT,after});
   if(v.revision!==p.expectedRevision)throw new ApiError(409);
   const rows=page(v.items);received(rows.every(x=>rev(x.revision)&&typeof x.archived==="boolean"&&validSemester(x.semester)));
   const next=checkedCursor(v.nextAfter,after);received(next===null||!stack.includes(next));
   reuse={terms:rows,termNext:next,termStack:stack,term:null,files:[],fileNext:null,fileStack:[],source:null,kind:"course",rows:[],rowNext:null,rowStack:[],picks:[]};return copy(reuse);
  }
  async function reuseFiles(t,cursor=null,stack=[null]){
   const p=writable(),source={space:p.space,term:t.id,expectedRevision:p.expectedRevision,expectedTermRevision:t.revision};
   const v=pinned(await api("files",{...source,limit:LIMIT,cursor}),source),rows=page(v.files);
   received(v.termRevision===t.revision&&rows.every(x=>rev(x.revision)&&typeof x.archived==="boolean"));
   const next=checkedFileCursor(v.cursor,source,rows,stack);
   Object.assign(reuse,{term:copy(t),files:rows.filter(x=>x.id!==p.file),fileNext:next,fileStack:stack,source:null,rows:[],rowNext:null,rowStack:[],picks:[]});return copy(reuse);
  }
  function reuseStamp(){
   const p=writable();need(reuse?.term&&reuse.source&&reuse.source.id!==p.file);
   return {space:p.space,term:reuse.term.id,file:reuse.source.id,expectedRevision:p.expectedRevision,expectedTermRevision:reuse.term.revision,expectedFileRevision:reuse.source.revision};
  }
  async function reuseRows(kind,after=null,stack=[null]){
   need(["course","instructor"].includes(kind));const p=reuseStamp(),v=pinned(await api("catalog/page",{stamp:p,kind,limit:LIMIT,after}),p,true),rows=page(v.items),next=checkedCursor(v.nextAfter,after);
   received(v.archived===(reuse.term.archived||reuse.source.archived)&&(next===null||next===rows.at(-1)?.id&&rows.length===LIMIT&&!stack.includes(next)));
   Object.assign(reuse,{kind,rows,rowNext:next,rowStack:stack});return copy(reuse);
  }
  async function reuseSelectFile(id){
   const p=writable(),t=reuse?.term,row=reuse?.files.find(x=>x.id===id);need(t&&row&&id!==p.file);
   const source={space:p.space,term:t.id,expectedRevision:p.expectedRevision,expectedTermRevision:t.revision};
   const v=pinned(await api("file/read",{space:p.space,term:t.id,id}),source);
   if(v.termRevision!==t.revision||v.termArchived!==t.archived||v.file?.id!==id||v.file.revision!==row.revision||v.file.archived!==row.archived)throw new ApiError(409);
   reuse.source=copy(v.file);reuse.picks=[];return reuseRows("course");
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
  function selectedShared(id){activeOffering(id);const o=selectedOffering;need(o?.id===id&&o.participants.some(x=>x.file===file.id));const pins=fullPins();need(o.participants.every(x=>pins.some(p=>p.file===x.file)),"Select a group in this context");return {o,pins};}
  function policySlots(indices){
   let slots=[...new Map(details.policy.policy.templates.map(({day,startMinute,endMinute})=>[day+":"+startMinute+":"+endMinute,{day,startMinute,endMinute}])).values()];
   if(indices?.length){
    need(new Set(indices).size===indices.length&&indices.every(i=>Number.isSafeInteger(i)&&i>=0&&i<slots.length));
    slots=indices.map(i=>slots[i]);
   }
   need(slots.length>=1&&slots.length<=32,"Too many distinct policy slots for one bounded run");
   return slots;
  }
  async function previewTargets(requested,indices){
   preview=null;const at=fullContext(),pins=fullPins();need(details.policy&&Array.isArray(requested)&&requested.length>=1&&requested.length<=12);
   need(new Set(requested.map(t=>t.offering)).size===requested.length&&requested.every(t=>typeof t.offering==="string"&&Number.isSafeInteger(t.newGroups)&&t.newGroups>=0&&t.newGroups<=12&&(t.autoDemand===undefined||typeof t.autoDemand==="boolean")&&(!t.autoDemand||requested.length===1&&t.newGroups>0)));
   const targets=[];
   for(const t of requested){
    const picked=batchPicks.find(x=>x.id===t.offering);
    if(!picked)activeOffering(t.offering);
    const v=pinned(await api("offering/read",{...base(),id:t.offering}),at),o=v.offering;
    received(o?.id===t.offering&&o.state==="draft"&&o.publicationAllowed===false&&Array.isArray(o.participants)&&o.participants.length>0&&Array.isArray(o.components));
    const ids=[...new Set(o.participants.map(x=>x.file))];need(ids.includes(picked?.sourceFile??file.id)&&ids.every(id=>pins.some(p=>p.file===id)),"Every participant must be active in the context");
    need(o.components.length>0,"Configure delivery components first");if(t.fitRooms)need(o.participants.length<=20&&o.components.length<=32&&o.participants.every(x=>Number.isSafeInteger(x.seats)&&x.seats>0),"Check participant seats and delivery components");
    targets.push({...t,files:ids,participants:o.participants,componentIds:o.components.map(x=>x.id)});
   }
   const slots=policySlots(indices);
   const plan={...at,files:pins,targets:requested.map(({offering,newGroups,autoDemand,fitRooms})=>({offering,newGroups,...(autoDemand?{autoDemand:true}:{}),...(fitRooms?{fitRooms:true}:{})})),slots};
   const value=pinned(await api("plan/preview",plan),plan);received(value.publicationAllowed===false&&Array.isArray(value.proposals));
   for(const candidate of value.proposals){received(typeof candidate.proposal==="string"&&Array.isArray(candidate.assignments));if(candidate.assignments.length)planDeltas(pins,targets,candidate.assignments);
    if(requested[0].fitRooms){
     const seats=candidate.assignments.reduce((sum,{assignment:x})=>{
      const room=details.context.rooms.find(r=>r.id===x.room);
      received(room&&Object.hasOwn(ROOM_CEILINGS,room.class)&&room.capacity===x.sizing.roomCapacity&&room.capacity<=ROOM_CEILINGS[room.class]);
      return sum+(x.part===0?x.sizing.seats:0);
     },0);
     const budgets=value.targets[0].headcountBudgets,parts=targets[0].participants;
     received(Array.isArray(budgets)&&budgets.length===parts.length);
     let demand=0;
     for(const [i,part] of parts.entries()){
      const budget=budgets.find(x=>x.file===part.file&&x.course===part.course);
      const used=candidate.assignments.reduce((n,{assignment:x})=>n+(x.part===0?(x.sizing.shares?.[i].seats??x.sizing.seats):0),0);
      received(Number.isSafeInteger(budget?.remainingStudents)&&budget.remainingStudents>=used);
      demand+=budget.remainingStudents;
     }
     received(candidate.studentCoverage===seats&&Number.isSafeInteger(candidate.unservedStudents)&&candidate.unservedStudents>=0&&demand===seats+candidate.unservedStudents);
    }
   }
   preview={plan,value,targets};return copy(value);
  }
  function localContext(){need(details?.context?.files.length===1&&details.context.files[0].file===file.id,"Use a complete coordinated-file editor for shared contexts");return {...base(),context:details.context.id};}
  function localPins(){writable();return [{file:file.id,expectedFileRevision:file.revision}];}
  function localOffering(id){const o=details?.offerings.find(x=>x.id===id);need(o&&!o.shared&&o.state==="draft","Select a local active offering");return o;}
  function adoptLocal(v,steps=1){received(Number.isSafeInteger(steps)&&steps>0);const map=Array.isArray(v.files)?Object.fromEntries(v.files.map(x=>[x.file,x.revision])):v.files;
   received(map&&Object.keys(map).length===1&&map[file.id]===file.revision+steps&&v.revision===workspace.revision+steps);return adopt({...v,fileRevision:map[file.id]},steps);}
  async function getOffering(id){moveReview=null;preview=null;selectedOffering=null;need(details?.offerings.some(o=>o.id===id));const p=base(),v=pinned(await api("offering/read",{...p,id}),p);received(v.offering?.id===id&&v.offering.publicationAllowed===false&&Array.isArray(v.offering.participants)&&Array.isArray(v.offering.components));selectedOffering=v.offering;return copy(selectedOffering);}
  function sessionInput(o,component,instructor,room,slot,prior=null){
   activeOffering(o);
   need(details.context?.rooms.some(r=>r.id===room));
   need(selectedOffering?.id===o&&selectedOffering.components.some(x=>x.id===component));
   const choice=manualPage?.component===component&&manualPage.plan.targets[0].offering===o?
    manualPage.items.find(x=>x.instructor===instructor):null;
   need(choice||prior?.instructor===instructor||details.instructors.some(i=>i.id===instructor));
   const instructorFile=prior?.instructor===instructor?prior.instructorFile:choice?.instructorFile??file.id;
   const pins=contextPins([instructorFile,...(prior?[prior.instructorFile]:[]),...selectedOffering.participants.map(x=>x.file)]);
   return {...base(),context:details.context.id,files:pins,offering:o,component,instructorFile,instructor,room,...slot};
  }
  function slot(day,start,end){const d=Number(day),a=minute(start),b=minute(end);need(Number.isInteger(d)&&d>=0&&d<=6&&a<b);return {day:d,startMinute:a,endMinute:b};}
  function adopt(v,steps=1,fileSteps=steps){if(v.revision!==workspace.revision+steps||v.fileRevision!==file.revision+fileSteps){const e=Error("Invalid write acknowledgement; refresh required");e.transport=true;throw e;}workspace.revision=v.revision;file.revision=v.fileRevision;const x=files.find(y=>y.id===file.id);if(x)x.revision=file.revision;fileCursor=null;filePages=[];details=null;clearTransient();return copy(v);}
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
  // Validate the exact batch acknowledgement against the frozen proposal and
  // independently computed file revision deltas; never trust a partial reply.
  function verifyPortfolioImpact(v){
   received(typeof v?.worsens==="boolean"&&typeof v.improves==="boolean"&&!(v.worsens&&v.improves)&&Number.isSafeInteger(v.unresolvedInstructors)&&v.unresolvedInstructors>=0);
  }
  function verifyRepair(v,body,originals,delta,previewing){
   verifyPortfolioImpact(v.portfolioImpact);
   received(!v.portfolioImpact.worsens);
   const next=body.expectedRevision+body.changes.length;
   received(v.preview===previewing&&v.termRevision===body.expectedTermRevision&&v.resultRevision===next&&v.revision===(previewing?body.expectedRevision:next)&&v.publicationAllowed===false&&v.resourceBooking===false);
   received(Array.isArray(v.resultFiles)&&v.resultFiles.length===body.files.length&&new Set(v.resultFiles.map(x=>x.file)).size===body.files.length&&body.files.every(p=>v.resultFiles.some(x=>x.file===p.file&&x.revision===p.expectedFileRevision+delta.get(p.file))));
   received(v.commitmentImpact?.worsens===false&&typeof v.commitmentImpact.improves==="boolean"&&Array.isArray(v.commitmentImpact.before)&&Array.isArray(v.commitmentImpact.after));
   received(Array.isArray(v.sessions)&&v.sessions.length===body.changes.length&&body.changes.every((x,i)=>{
    const y=v.sessions[i],old=originals[i];
    return y?.id===x.id&&y.context===body.context&&y.revision===x.expectedSessionRevision+1&&y.state==="draft"&&y.locked===false&&y.publicationAllowed===false&&y.resourceBooking===false&&y.offering===old.offering&&y.component===old.component&&
     ["instructorFile","instructor","room","day","startMinute","endMinute"].every(k=>y[k]===x[k])&&["capacityUnresolved","eligibilityAvailabilityChecked","occupiedLimitKnown"].every(k=>typeof y[k]==="boolean");
   }));
  }
  async function evaluateRepair(rows){
    const pin=writable(),board=moveBoard,at=fullContext(),pins=fullPins();
    need(board&&JSON.stringify(pin)===JSON.stringify(board.pin)&&Array.isArray(rows)&&rows.length>=2&&rows.length<=8&&new Set(rows.map(x=>x.id)).size===rows.length);
    const originals=[],changes=[],delta=new Map(pins.map(p=>[p.file,0])),offerings=new Map();
    for(const row of rows){
     const old=board.sessions.find(x=>x.id===row.id);
     need(old?.state==="draft"&&!old.locked&&details.context.rooms.some(r=>r.id===row.room)&&board.instructors.some(t=>t.id===row.instructor&&t.instructorFile===row.instructorFile));
     const change={id:old.id,expectedSessionRevision:old.revision,instructorFile:row.instructorFile,instructor:row.instructor,room:row.room,...slot(row.day,row.start,row.end)};
     need(["instructorFile","instructor","room","day","startMinute","endMinute"].some(k=>old[k]!==change[k]),"Each selected session needs a change");
     let o=offerings.get(old.offering);
     if(!o){
      o=pinned(await api("offering/read",{...base(),id:old.offering}),pin).offering;
      received(o?.id===old.offering&&o.state==="draft"&&o.publicationAllowed===false&&Array.isArray(o.participants)&&o.participants.some(p=>p.file===pin.file));
      offerings.set(old.offering,o);
     }
     for(const id of new Set([...o.participants.map(p=>p.file),old.instructorFile,change.instructorFile])){
      need(delta.has(id));delta.set(id,delta.get(id)+1);
     }
     originals.push(old);changes.push(change);
    }
    const body={...at,files:pins,changes};
    let v;
    try{v=await api("teaching/repair/preview",body);}
    catch(e){
     if(!(e instanceof ApiError)||![409,422].includes(e.status))throw e;
     const current=pinned(await api("teaching/sessions",{...at,limit:1,after:null}),pin);
     received(current.termRevision===pin.expectedTermRevision&&current.context===at.context&&current.publicationAllowed===false);
     return {refused:true,status:e.status};
    }
    verifyRepair(v,body,originals,delta,true);
    return {pin,body,originals,delta,value:v};
  }
  const state=()=>copy({manualPage,groupParts,external,contextPeers,batchPage,batchPicks,session,stale,globalRole,members:currentMembers(),accountPage:globalRole==="root"?accountPage:null,selectedAccount:globalRole==="root"?selectedAccount:null,workspaces,workspace,terms,term,files,file,workspaceAfter,termAfter,fileCursor,filePage:filePages.length,details,selectedOffering,evaluation,rule,commitmentEditor,choiceEditor,coord,reportDetail,catalogDetail,reuse,moveBoard,repairSearch,repairReview:repairReview?.value??null,moveReview:moveReview?{id:moveReview.id,mode:moveReview.mode,offset:moveReview.offset,total:moveReview.total,examined:moveReview.examined,options:moveReview.choices.map(({body,evidence})=>({day:body.session.day,startMinute:body.session.startMinute,endMinute:body.session.endMinute,instructor:body.session.instructor,instructorFile:body.session.instructorFile,room:body.session.room,portfolioImpact:evidence.portfolioImpact,commitmentImproves:evidence.commitmentImpact?.improves===true,commitmentChecked:evidence.commitmentImpact?.worsens===false,conditional:evidence.portfolioImpact.unresolvedInstructors>0||evidence.commitmentImpact?.worsens!==false||evidence.capacityUnresolved||!evidence.eligibilityAvailabilityChecked||!evidence.occupiedLimitKnown||!evidence.policyTiming.creditCapKnown||evidence.policyTiming.softCohortConflicts>0,capacityUnresolved:evidence.capacityUnresolved,availabilityChecked:evidence.eligibilityAvailabilityChecked,occupiedLimitKnown:evidence.occupiedLimitKnown,creditCapKnown:evidence.policyTiming.creditCapKnown,softCohortConflicts:evidence.policyTiming.softCohortConflicts}))}:null,preview:preview?.value??null});
  return {
   state,
   login:(username,secret)=>run(async()=>{clear();session=false;stale=false;const v=await send(AUTH+"login",{username,secret});received(v.ok===true);session=true;return loadWorkspaces();}),
   logout:()=>run(async()=>{try{if(session)await send(AUTH+"logout",{});}finally{session=false;stale=false;clear();}}),
   acceptInvitation:(username,invitation,password)=>run(async()=>{need(!session);clear();const v=await send(SCOPE+"auth/accept-invitation",{username,invitation,password});received(v.ok===true);return true;}),
   createWorkspace:name=>run(async()=>{rootOnly();const v=await api("workspace/create",{name});received(typeof v.id==="string"&&v.id&&typeof v.name==="string"&&v.revision===1);workspaces=[];workspace=null;workspaceAfter=null;terms=[];termAfter=null;membershipPage=null;clearTerm();return {id:v.id,name:v.name,revision:v.revision};}),
   publishTerm:name=>run(async()=>{rootOnly();const v=await api("term/publish",{name});received(typeof v.id==="string"&&v.id&&typeof v.name==="string"&&v.revision===1&&v.archived===false);terms=[];termAfter=null;clearTerm();return {id:v.id,name:v.name,revision:v.revision};}),
   assignSemester:code=>run(async()=>{rootOnly();need(term&&!term.archived&&!term.semester);const parsed=semesterInfo(code);need(parsed);const before=term,v=await api("term/assign-semester",{term:before.id,code:parsed.code,expectedRevision:before.revision,confirmed:true});received(v.id===before.id&&v.name===before.name&&v.revision===before.revision+1&&v.archived===false&&validSemester(v.semester)&&v.semester?.code===parsed.code);term=copy(v);terms=terms.map(x=>x.id===v.id?copy(v):x);files=[];fileCursor=null;filePages=[];clearFile();return copy(term);}),
   archiveTerm:()=>run(async()=>{rootOnly();need(term&&!term.archived);const before=term,v=await api("term/archive",{term:before.id,expectedRevision:before.revision});received(v.id===before.id&&v.name===before.name&&v.revision===before.revision+1&&v.archived===true&&validSemester(v.semester)&&JSON.stringify(v.semester)===JSON.stringify(before.semester));term=copy(v);terms=terms.map(x=>x.id===v.id?copy(v):x);return copy(term);}),
   legacyPage:(cursor=null)=>run(async()=>{
    need(session&&!stale);
    const root=globalRole==="root";
    const p=root?null:stamp();
    const scope=root?{}:{space:p.space,term:p.term,file:p.file,expectedRevision:p.expectedRevision};
    const position=root?cursor:cursor?.after;
    if(cursor!==null){
     need(Number.isSafeInteger(position)&&position>=0);
     if(!root)need(cursor.space===p.space&&cursor.term===p.term&&cursor.file===p.file);
    }
    const limit=5;
    const v=await api(root?"legacy/global/page":"legacy/file/page",{...scope,limit,after:cursor});
    received(v.historical===true&&Array.isArray(v.items)&&v.items.length<=limit&&
     (root||!Object.hasOwn(v,"manifest")));
    let last=position??-1;
    for(const row of v.items){
     received(Number.isSafeInteger(row?.ordinal)&&row.ordinal===last+1&&
      Object.hasOwn(row,"key")&&Object.hasOwn(row,"body"));
     last=row.ordinal;
    }
    const next=v.nextAfter;
    if(next!==null){
     received(v.items.length===limit&&(root?next===last:
      next?.space===p.space&&next.term===p.term&&next.file===p.file&&next.after===last));
    }
    return {items:v.items,next};
   }),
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
   chooseTerm:id=>run(async()=>{const x=terms.find(t=>t.id===id);need(x);term=copy(x);files=[];fileCursor=null;filePages=[];clearFile();return globalRole==="root"?copy(term):loadFiles();}),
   nextFiles:()=>run(()=>{need(fileCursor&&filePages.length);return loadFiles(fileCursor,[...filePages,fileCursor]);}),
   previousFiles:()=>run(()=>{need(filePages.length>1);const stack=filePages.slice(0,-1);return loadFiles(stack[stack.length-1],stack);}),
   chooseFile:id=>run(async()=>{const x=files.find(f=>f.id===id);need(x);const p=base(),v=pinned(await api("file/read",{space:p.space,term:p.term,id}),p);if(v.file?.id!==id||v.file.revision!==x.revision||v.termArchived!==term.archived)throw new ApiError(409);file=copy(v.file);details=null;return loadDetails();}),
   createFile:name=>run(async()=>{const p=base();need(!term.archived);const v=await api("file/create",{...p,name});if(v.revision!==p.expectedRevision+1||!v.file?.id||v.file.revision!==1){const e=Error("Invalid create acknowledgement");e.transport=true;throw e;}workspace.revision=v.revision;file=copy(v.file);files=[copy(file)];fileCursor=null;filePages=[];details=null;return copy(file);}),
   loadDetails:()=>run(loadDetails),
   detailPage:(kind,direction)=>run(()=>detailPage(kind,direction)),
   firstFiles:()=>run(()=>loadFiles(null)),
   firstTerms:()=>run(()=>loadTerms(null)),
   firstWorkspaces:()=>run(()=>loadWorkspaces(null)),
   reuseTerms:()=>run(()=>reuseTerms()),
   reuseTermPage:direction=>run(()=>{need(reuse&&["next","previous"].includes(direction));const stack=reuse.termStack;need(direction==="next"?reuse.termNext:stack.length>1);return direction==="next"?reuseTerms(reuse.termNext,[...stack,reuse.termNext]):reuseTerms(stack.at(-2),stack.slice(0,-1));}),
   reuseChooseTerm:id=>run(()=>{const t=reuse?.terms.find(x=>x.id===id);need(t);return reuseFiles(t);}),
   reuseFilePage:direction=>run(()=>{need(reuse?.term&&["next","previous"].includes(direction));const stack=reuse.fileStack;need(direction==="next"?reuse.fileNext:stack.length>1);return direction==="next"?reuseFiles(reuse.term,reuse.fileNext,[...stack,reuse.fileNext]):reuseFiles(reuse.term,stack.at(-2),stack.slice(0,-1));}),
   reuseChooseFile:id=>run(()=>reuseSelectFile(id)),
   reuseKind:kind=>run(()=>reuseRows(kind)),
   reuseRecordPage:direction=>run(()=>{need(reuse?.source&&["next","previous"].includes(direction));const stack=reuse.rowStack;need(direction==="next"?reuse.rowNext:stack.length>1);return direction==="next"?reuseRows(reuse.kind,reuse.rowNext,[...stack,reuse.rowNext]):reuseRows(reuse.kind,stack.at(-2),stack.slice(0,-1));}),
   reusePick:id=>run(async()=>{
    const p=reuseStamp(),kind=reuse.kind;need(reuse.rows.some(x=>x.id===id)&&reuse.picks.length<40&&!reuse.picks.some(x=>x.kind===kind&&x.record.id===id));
    const v=pinned(await api("catalog/detail",{stamp:p,kind,id}),p,true),x=v.record;
    received(v.publicationAllowed===false&&v.archived===(reuse.term.archived||reuse.source.archived)&&x?.id===id&&rev(x.recordRevision)&&typeof x.name==="string"&&Object.hasOwn(x,"origin"));
    if(kind==="course")received(typeof x.code==="string"&&[x.theory100,x.practical100].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000)&&x.metadata&&Array.isArray(x.aliases)&&x.aliases.length<=20);
    else received(["faculty","visiting","assistant","unknown"].includes(x.appointment)&&typeof x.department==="string"&&typeof x.external==="boolean"&&(x.max100===null||Number.isSafeInteger(x.max100)));
    reuse.picks.push({kind,record:copy(x)});return copy(reuse);
   }),
   reuseRemove:(kind,id)=>run(()=>{need(reuse?.picks.some(x=>x.kind===kind&&x.record.id===id));reuse.picks=reuse.picks.filter(x=>x.kind!==kind||x.record.id!==id);return copy(reuse);}),
   reuseCommit:()=>run(async()=>{
    const target=writable(),source=reuseStamp(),picks=reuse.picks;need(picks.length>=1&&picks.length<=40);
    const list=kind=>picks.filter(x=>x.kind===kind).map(x=>({id:x.record.id,expectedRecordRevision:x.record.recordRevision}));
    const v=await api("catalog/copy",{source,target,courses:list("course"),instructors:list("instructor")});
    received(v.termSpecificDataCopied===false&&v.publicationAllowed===false&&Array.isArray(v.courses)&&Array.isArray(v.instructors)&&v.courses.length===list("course").length&&v.instructors.length===list("instructor").length);
    for(const [kind,rows] of [["course",v.courses],["instructor",v.instructors]]){
     const seen=new Set(),origins=new Set();for(const x of rows){const o=x.origin,pick=picks.find(y=>y.kind===kind&&y.record.id===o?.id)?.record;
      received(pick&&o.term===source.term&&o.file===source.file&&o.recordRevision===pick.recordRevision&&!origins.has(o.id)&&typeof x.id==="string"&&x.id!==o.id&&!seen.has(x.id)&&x.recordRevision===1&&x.name===pick.name);
      seen.add(x.id);origins.add(o.id);
      if(kind==="course")received(x.code===pick.code&&x.theory100===pick.theory100&&x.practical100===pick.practical100&&JSON.stringify(x.metadata)===JSON.stringify(pick.metadata)&&JSON.stringify(x.aliases)===JSON.stringify(pick.aliases.map(a=>({...a,state:"pending",evidence:null}))));
      else received(x.appointment===pick.appointment&&x.department===pick.department&&x.external===pick.external&&x.max100===null);
     }
    }
    return adopt(v);
   }),
   readCatalog:(kind,id)=>run(async()=>{
    need(["course","instructor"].includes(kind)&&details?.[kind==="course"?"courses":"instructors"].some(x=>x.id===id));catalogDetail=null;
    const p=stamp(),v=pinned(await api("catalog/detail",{stamp:p,kind,id}),p,true),x=v.record;
    received(v.publicationAllowed===false&&v.archived===(file.archived||term.archived)&&x?.id===id&&rev(x.recordRevision)&&typeof x.name==="string"&&Object.hasOwn(x,"origin"));
    if(kind==="course")received(typeof x.code==="string"&&[x.theory100,x.practical100].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000)&&x.metadata&&["major","degree","track","cohort","curriculum"].every(k=>x.metadata[k]===null||typeof x.metadata[k]==="string")&&Array.isArray(x.aliases)&&x.aliases.length<=20);
    else received(["faculty","visiting","assistant","unknown"].includes(x.appointment)&&typeof x.department==="string"&&typeof x.external==="boolean"&&(x.max100===null||Number.isSafeInteger(x.max100)&&x.max100>=0&&x.max100<=1000000));
    catalogDetail={kind,id,record:copy(x)};return copy(catalogDetail);
   }),
   changeCatalog:(kind,id,fields)=>run(async()=>{
    const p=writable(),d=catalogDetail;need(d?.kind===kind&&d.id===id&&details?.[kind==="course"?"courses":"instructors"].some(x=>x.id===id),"Read exact record first");
    let payload;
    if(kind==="course"){need(Object.keys(fields).sort().join(",")==="code,metadata,name,practical100,theory100");payload={...fields,aliases:copy(d.record.aliases)};}
    else {need(kind==="instructor"&&Object.keys(fields).sort().join(",")==="appointment,department,external,max100,name");payload=fields;}
    const v=await api("catalog/"+kind+"/change",{stamp:p,id,expectedRecordRevision:d.record.recordRevision,...payload});
    received(v.publicationAllowed===false&&v.record?.id===id&&v.record.recordRevision===d.record.recordRevision+1&&JSON.stringify(v.record.origin)===JSON.stringify(d.record.origin)&&(kind!=="course"||JSON.stringify(v.record.aliases)===JSON.stringify(d.record.aliases)));
    return adopt(v);
   }),
   renameFile:name=>run(async()=>{const p=writable(),v=await api("file/change",{...base(),id:p.file,expectedFileRevision:p.expectedFileRevision,operation:"rename",name});received(v.file?.id===p.file&&v.file.archived===false&&v.file.revision===p.expectedFileRevision+1&&typeof v.file.name==="string"&&v.file.name!==file.name);adopt({...v,fileRevision:v.file.revision});file=copy(v.file);files=files.map(x=>x.id===file.id?copy(file):x);return copy(file);}),
   createCourse:(code,name,theory100,practical100)=>run(async()=>adopt(await api("catalog/course/create",{stamp:writable(),code,name,theory100,practical100}))),
   createInstructor:(name,appointment,max100,external=false,department=null)=>run(async()=>adopt(await api("catalog/instructor/create",{stamp:writable(),name,appointment,max100,external,department}))),
   saveDemand:(course,requested,mode="groups",confirmModeChange=false)=>run(async()=>{const row=details?.demand.find(x=>x.id===course);need(row&&["groups","students"].includes(mode)&&(requested===null||Number.isSafeInteger(requested)&&requested>=0&&requested<=1000000));need(!row.demandRevision||(row.mode??"groups")===mode||confirmModeChange===true,"Confirm demand unit change");const fields=mode==="students"?{requested:null,mode,requestedStudents:requested,confirmModeChange}:{requested,...(confirmModeChange?{mode,confirmModeChange}: {})};return adopt(await api("demand/save",{stamp:writable(),course,expectedDemandRevision:row.demandRevision??0,...fields}));}),
   readEvaluation:(instructor,course)=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor)&&details?.courses.some(c=>c.id===course));const p=stamp();evaluation=null;evaluation={...copy(pinned(await api("evaluation/read",{stamp:p,instructor,course}),p,true)),instructor,course};return copy(evaluation);}),
   saveEvaluation:(instructor,course,expectedEvaluationRevision,scores)=>run(async()=>{need(evaluation?.instructor===instructor&&evaluation.course===course&&expectedEvaluationRevision===(evaluation.evaluation?.revision??0),"Read the exact evaluation first");need(details?.instructors.some(i=>i.id===instructor)&&details?.courses.some(c=>c.id===course));return adopt(await api("evaluation/save",{stamp:writable(),instructor,course,expectedEvaluationRevision,scores}));}),
   externalPage:(next=false)=>run(async()=>{
    const p=stamp(),after=next?external?.nextAfter:null;
    need(!next||after);
    const v=pinned(await api("external/page",{stamp:p,limit:LIMIT,after}),p,true);
    received(v.resourceBooking===false&&Array.isArray(v.items)&&v.items.length<=LIMIT);
    received(v.items.every(x=>x.id&&rev(x.revision)&&x.details&&["inbound","outbound"].includes(x.direction)));
    received(v.nextAfter===null||v.nextAfter===v.items.at(-1)?.id&&v.nextAfter!==after);
    external=v;
    return copy(v);
   }),
   saveExternal:(id,course,direction,fields,link)=>run(async()=>{
    const p=writable(),prior=external?.items.find(x=>x.id===id);
    need(id?prior&&prior.details.status!=="cancelled":details.courses.some(x=>x.id===course));
    if(link)need(selectedOffering?.id===link&&selectedOffering.state==="draft");
    const body={stamp:p,id:id||null,course:prior?.course??course,direction:prior?.direction??direction,
     expectedRecordRevision:prior?.revision??0,details:{...fields,localOffering:link||null,
      expectedOfferingRevision:link?selectedOffering.revision:null}};
    const v=await api("external/save",body);
    received(v.record?.revision===body.expectedRecordRevision+1&&v.record.course===body.course&&
     v.record.direction===body.direction&&(!id||v.record.id===id)&&v.publicationAllowed===false&&v.resourceBooking===false);
    return adopt(v);
   }),
   revalidatePolicy:()=>run(async()=>{
    need(details?.context);
    const p={...base(),context:details.context.id};
    const v=pinned(await api("teaching/policy/revalidate",p),p);
    received(v.publicationAllowed===false&&v.policyRevision===(details.policy?.revision??null)&&
     Array.isArray(v.issues)&&Number.isSafeInteger(v.checkedSessions)&&v.checkedSessions>=0&&
     v.valid===(details.policy?v.issues.length===0:null));
    return copy(v);
   }),
   compilePolicy:(fields,generation)=>run(async()=>{
    generatedPolicyPreview=null;const at=fullContext(),pins=fullPins(),record=details.policy,expectedPolicyRevision=record?.revision??0;
    const policy={...fields,cohorts:copy(record?.policy?.cohorts??[]),templates:[],generation:copy(generation)};
    const request={...at,files:pins,expectedPolicyRevision,policy};
    const v=pinned(await api("teaching/policy/compile",request),at);
    received(v.publicationAllowed===false&&v.policyRevision===expectedPolicyRevision&&typeof v.activationBlocked==="boolean"&&typeof v.reviewDigest==="string"&&/^[a-f0-9]{64}$/.test(v.reviewDigest)&&v.policy&&Array.isArray(v.policy.templates)&&v.policy.templates.length>=1&&v.policy.templates.length<=200);
    const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
    received(JSON.stringify(canonical(v.policy.generation))===JSON.stringify(canonical(generation)));
    received(JSON.stringify(canonical(v.policy.rateHierarchy))===JSON.stringify(canonical(policy.rateHierarchy))&&
     v.policy.minutesPerTheoryCredit===policy.minutesPerTheoryCredit&&v.policy.minutesPerPracticalCredit===policy.minutesPerPracticalCredit);
    for(const t of v.policy.templates)received(Number.isInteger(t.day)&&t.day>=0&&t.day<=6&&Number.isInteger(t.startMinute)&&Number.isInteger(t.endMinute)&&t.startMinute>=0&&t.endMinute<=1440&&t.startMinute<t.endMinute&&Array.isArray(t.segments)&&t.segments.length>=1&&t.segments.length<=20&&Array.isArray(t.breaks));
    generatedPolicyPreview={at,pins,expectedPolicyRevision,policy:copy(v.policy),reviewDigest:v.reviewDigest,blocked:v.activationBlocked};return copy(v);
   }),
   confirmCompiledPolicy:policy=>run(async()=>{
    const at=fullContext(),pins=fullPins(),x=generatedPolicyPreview;
    need(x&&!x.blocked&&JSON.stringify(x.at)===JSON.stringify(at)&&JSON.stringify(x.pins)===JSON.stringify(pins)&&JSON.stringify(x.policy)===JSON.stringify(policy),"Preview current policy before confirmation");
    const v=await api("teaching/policy/save",{...at,files:pins,expectedPolicyRevision:x.expectedPolicyRevision,policy:x.policy,reviewDigest:x.reviewDigest,confirmed:true});
    received(v.publicationAllowed===false&&v.record?.revision===x.expectedPolicyRevision+1);
    generatedPolicyPreview=null;return adoptMany(v,pins);
   }),
   revisePolicy:(changes,cohort)=>run(async()=>{
    const at=fullContext(),pins=fullPins(),record=details.policy;
    need(record);
    const policy={...copy(record.policy),...changes};
    if(cohort){
     need(details.courses.some(x=>x.id===cohort.course)&&cohort.cohort);
     policy.cohorts=policy.cohorts.filter(x=>x.file!==file.id||x.course!==cohort.course||x.cohort!==cohort.cohort);
     if(cohort.mode!=="remove")policy.cohorts.push({...cohort,file:file.id});
    }
    const v=await api("teaching/policy/save",{...at,files:pins,expectedPolicyRevision:record.revision,policy});
    received(v.publicationAllowed===false&&v.record?.revision===record.revision+1);
    return adoptMany(v,pins);
   }),
   cancelOffering:()=>run(async()=>{
    const o=selectedOffering;
    activeOffering(o.id);
    const pins=sharedPins(o);
    const v=await api("offering/cancel",{...base(),id:o.id,expectedOfferingRevision:o.revision,files:pins});
    received(v.offering?.id===o.id&&v.offering.state==="cancelled");
    return adoptMany(v,pins);
   }),
   reviewOffering:(capacity,responsibleDepartment,decisions)=>run(async()=>{
    const o=selectedOffering;
    activeOffering(o.id);
    need(decisions.length===o.participants.length);
    const participants=o.participants.map(({file,course},i)=>({...decisions[i],file,course}));
    const ids=new Set(participants.map(x=>x.file));
    if(details.context){
     let after=null;
     do{
      const p={...base(),context:details.context.id};
      const v=pinned(await api("teaching/sessions",{...p,after,limit:LIMIT}),p);
      received(Array.isArray(v.items)&&v.items.length<=LIMIT);
      for(const row of v.items)if(row.offering===o.id&&row.state==="draft")ids.add(row.instructorFile);
      received(v.context===p.context && (v.nextAfter===null ||
       typeof v.nextAfter==="string" && v.nextAfter>(after??"") &&
       v.nextAfter===v.items.at(-1)?.id && v.items.length===LIMIT));
      after=v.nextAfter;
     }while(after);
    }
    const pins=details.context&&[...ids].every(id=>details.context.files.some(x=>x.file===id))?contextPins([...ids]):sharedPins(o);
    const v=await api("offering/review",{...base(),offering:o.id,expectedOfferingRevision:o.revision,
     files:pins,capacity,responsibleDepartment,participants});
    received(v.offering?.id===o.id&&v.institutionApproved===false&&v.publicationAllowed===false);
    return adoptMany(v,pins);
   }),
   readOffering:id=>run(async()=>{manualPage=null;if(id===null){selectedOffering=null;preview=null;return null;}return getOffering(id);}),
   clearPreview:()=>{need(!busy);preview=null;},
   peerFiles:()=>run(()=>peerFiles()),
   peerNextFiles:()=>run(()=>{need(coord?.cursor);return peerFiles(coord.cursor);}),
   peerRead:id=>run(()=>peerRead(id)),
   peerNextCourses:()=>run(()=>{need(coord?.peer?.next);return peerRead(coord.peer.file.id,coord.peer.next);}),
   addParticipant:(source,id,seats,programLabel,cohortLabel)=>run(async()=>{
    writable();
    const local=source==="local";
    need(local||source==="peer");
    const origin=local?file:coord?.peer?.file;
    const course=(local?details.courses:coord?.peer?.courses)?.find(x=>x.id===id);
    need(origin&&course&&groupParts.length<20&&programLabel.trim()&&cohortLabel.trim());
    need(groupParts.length?details.context?.files.some(x=>x.file===origin.id&&x.revision===origin.revision&&!x.archived):local);
    need(!groupParts.some(x=>x.file===origin.id&&x.course===id));
    groupParts.push({file:origin.id,course:id,name:course.name,expectedFileRevision:origin.revision,
     kind:groupParts.length?"equivalent":"main",seats,coverage:"pending",approvalRef:null,
     approver:null,programLabel,cohortLabel});
   }),
   undoParticipant:()=>run(async()=>{groupParts.pop();}),
   createConsolidated:capacity=>run(async()=>{
    need(groupParts.length>=2&&groupParts[0].file===file.id);
    const pins=contextPins(groupParts.map(x=>x.file));
    const participants=groupParts.map(({name,...row})=>row);
    need(participants.every(x=>pins.some(p=>p.file===x.file&&p.expectedFileRevision===x.expectedFileRevision)));
    need(capacity===null||participants.reduce((n,x)=>n+(x.seats??0),0)<=capacity);
    return adoptMany(await api("offering/create",{...base(),capacity,participants}),pins);
   }),
   configureExplicit:text=>run(async()=>{
    const o=selectedOffering;
    activeOffering(o.id);
    need(!o.components.length);
    const pins=sharedPins(o),components=explicitComponents(o.participants,text);
    return adoptMany(await api("offering/components",{...base(),offering:o.id,
     expectedOfferingRevision:o.revision,files:pins,components}),pins);
   }),
   createSharedOffering:(main,other,capacity,seats,otherSeats,program,cohort,otherProgram,otherCohort)=>run(async()=>{
    const pins=peerPins();need(details?.courses.some(x=>x.id===main)&&coord.peer.courses.some(x=>x.id===other));
    const part=(pin,course,kind,seats,programLabel,cohortLabel)=>({...pin,course,kind,seats,coverage:"pending",approvalRef:null,approver:null,programLabel,cohortLabel});
    const v=await api("offering/create",{...base(),capacity,participants:[part(pins[0],main,"main",seats,program,cohort),part(pins[1],other,"equivalent",otherSeats,otherProgram,otherCohort)]});return adoptMany(v,pins);
   }),
   pinContextPeer:()=>run(async()=>{
    writable();
    const peer=coord?.peer;
    need(details&&!details.context&&peer&&peer.context===null&&contextPeers.length<99&&
     !contextPeers.some(x=>x.id===peer.file.id));
    contextPeers.push(copy(peer.file));
   }),
   resetContextPeers:()=>run(async()=>{contextPeers=[];}),
   createSharedContext:(name,rooms)=>run(async()=>{
    need(details&&!details.context);
    let pins;
    if(contextPeers.length){
     pins=[...localPins(),...contextPeers.map(x=>({file:x.id,expectedFileRevision:x.revision}))];
    }else{
     need(coord?.peer&&coord.peer.context===null);
     pins=peerPins();
    }
    return adoptMany(await api("teaching/context/create",{...base(),name,files:pins,rooms}),pins);}),
   configureSplitComponent:(id,theory100,practical100)=>run(async()=>{activeOffering(id);const o=selectedOffering;need(o?.id===id&&o.components.length===0);const components=splitComponents(o.participants,theory100,practical100),pins=sharedPins(o);return adoptMany(await api("offering/components",{...base(),offering:id,expectedOfferingRevision:o.revision,files:pins,components}),pins);}),
   discardPortfolio:()=>{need(!busy);choiceEditor=null;commitmentEditor=null;},
   readChoices:instructor=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor));const p=fullContext();choiceEditor=null;const v=pinned(await api("teaching/choices/read",{...p,instructorFile:file.id,instructor}),p);received(Number.isSafeInteger(v.choiceRevision)&&v.choiceRevision>=0&&v.limits&&Array.isArray(v.limits.quotas)&&v.limits.quotas.length<=24&&Array.isArray(v.courses)&&v.publicationAllowed===false);choiceEditor={instructor,revision:v.choiceRevision,limits:v.limits,courses:v.courses,review:v.review,warnings:portfolioWarnings(v)};return copy(choiceEditor);}),
   saveChoices:(instructor,limits)=>run(async()=>{const p=fullContext(),pins=fullPins(),ed=choiceEditor;need(ed?.instructor===instructor&&Array.isArray(limits.quotas)&&limits.quotas.length<=24);const v=await api("teaching/choices/save",{...p,files:pins,instructorFile:file.id,instructor,expectedChoiceRevision:ed.revision,limits});received(v.choiceRevision===ed.revision+1&&v.publicationAllowed===false&&Array.isArray(v.warnings));adoptMany(v,pins);return copy(v.warnings);}),
   readCommitments:instructor=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor));const p=fullContext();commitmentEditor=null;choiceEditor=null;const v=pinned(await api("teaching/commitments/read",{...p,instructorFile:file.id,instructor}),p);received(Array.isArray(v.items)&&Array.isArray(v.courses)&&v.items.length<=1000&&v.courses.length<=1000);commitmentEditor={instructor,items:v.items,courses:v.courses,warnings:portfolioWarnings(v)};return copy(commitmentEditor);}),
   saveCommitment:(instructor,courseFile,course,count,fixedSlots)=>run(async()=>{const p=fullContext(),pins=fullPins();need(commitmentEditor?.instructor===instructor&&Number.isSafeInteger(count)&&count>=0&&count<=100&&Array.isArray(fixedSlots)&&fixedSlots.length<=200);const choice=commitmentEditor.courses.find(x=>x.file===courseFile&&x.course===course),old=commitmentEditor.items.find(x=>x.courseFile===courseFile&&x.course===course);need(choice&&(count>0?choice.eligible:old?.active)&&(!count?fixedSlots.length===0:true));const v=await api("teaching/commitments/save",{...p,files:pins,instructorFile:file.id,instructor,courseFile,course,expectedCommitmentRevision:old?.revision??0,groupCount:count,fixedSlots});received(v.commitment?.courseFile===courseFile&&v.commitment?.course===course&&v.commitment?.groupCount===count&&v.commitment?.revision===(old?.revision??0)+1);return adoptMany(v,pins);}),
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
   changeRoom:(id,roomClass,capacity)=>run(async()=>{const at=fullContext(),pins=fullPins(),room=details.context.rooms.find(x=>x.id===id);need(room&&["root","manager"].includes(workspace.role)&&Object.hasOwn(ROOM_CEILINGS,roomClass)&&Number.isSafeInteger(capacity)&&capacity>0&&capacity<=ROOM_CEILINGS[roomClass]);const v=await api("teaching/room/change",{...at,files:pins,room:id,expectedRoomRevision:room.roomRevision??0,class:roomClass,capacity,confirmed:true});received(v.publicationAllowed===false&&v.room?.id===id&&v.room.name===room.name&&v.room.capacity===capacity&&v.room.class===roomClass&&v.room.roomRevision===(room.roomRevision??0)+1);return adoptMany(v,pins);}),
   createContext:(name,rooms)=>run(async()=>{need(details&&!details.context);return adoptLocal(await api("teaching/context/create",{...base(),name,files:localPins(),rooms}));}),
   readRule:instructor=>run(async()=>{need(details?.instructors.some(i=>i.id===instructor));const p=localContext();rule=null;rule={instructor,record:pinned(await api("teaching/rules/read",{...p,instructorFile:file.id,instructor}),p).rules};return copy(rule);}),
   saveRule:(instructor,course,availability,maxOccupiedMinutes)=>run(async()=>{const ids=Array.isArray(course)?course:[course];need(rule?.instructor===instructor&&ids.length>=1&&ids.length<=1000&&new Set(ids).size===ids.length&&ids.every(id=>details.courses.some(x=>x.id===id)||rule.record?.eligible.some(([f,c])=>f===file.id&&c===id)));if(rule.record){const a=rule.record.availability;need(rule.record.eligible.every(([f])=>f===file.id)&&a.length>=1&&a.length<=2&&(a.length===1||a[0][1]===a[1][1]&&a[0][2]===a[1][2]),"Use complete rule editor");}return adoptLocal(await api(rule.record?"teaching/rules/change":"teaching/rules/create",{...localContext(),files:localPins(),instructorFile:file.id,instructor,eligible:ids.map(course=>({file:file.id,course})),availability,maxOccupiedMinutes}));}),
   savePolicy:(course,reference,theoryMinutes,practicalMinutes,gap,slots,minimumDirectQuality,requireKnownCreditCap)=>run(async()=>{const x=details?.courses.find(x=>x.id===course);need(!details?.policy,"Existing policy is read-only in this limited editor");need(x&&theoryMinutes>0&&practicalMinutes>0&&gap!==null);const t=x.theory100*theoryMinutes/100,p=x.practical100*practicalMinutes/100;need(Number.isInteger(t)&&Number.isInteger(p)&&(gap===0||t>0&&p>0));const templates=slots.map(({day,startMinute})=>{let at=startMinute;const segments=[],breaks=[];if(t){segments.push({startMinute:at,endMinute:at+t,kind:"theory"});at+=t;}if(gap){breaks.push({startMinute:at,endMinute:at+gap});at+=gap;}if(p){segments.push({startMinute:at,endMinute:at+p,kind:"practical"});at+=p;}need(at<=1440);return {day,startMinute,endMinute:at,theory100:x.theory100,practical100:x.practical100,segments,breaks};});return adoptLocal(await api("teaching/policy/save",{...localContext(),files:localPins(),expectedPolicyRevision:details.policy?.revision??0,policy:{evidenceReference:reference,minutesPerTheoryCredit:theoryMinutes,minutesPerPracticalCredit:practicalMinutes,requireKnownCreditCap,minimumDirectQuality,templates,cohorts:[]}}));}),
   manualOptions:(component,indices,more=false)=>run(async()=>{
    const o=selectedOffering;
    activeOffering(o.id);
    need(o.components.some(x=>x.id===component)&&details.policy);
    const plan={...fullContext(),files:fullPins(),targets:[{offering:o.id,newGroups:0}],slots:policySlots(indices)};
    const offset=more?manualPage?.nextOffset:0;
    if(more)need(offset&&manualPage.component===component&&JSON.stringify(plan)===JSON.stringify(manualPage.plan));
    manualPage=null;
    const v=pinned(await api("plan/options",{plan,component,offset}),plan);
    received(v.component===component&&v.termRevision===plan.expectedTermRevision&&v.publicationAllowed===false&&
     v.resourceBooking===false&&Array.isArray(v.items)&&v.items.length<=25&&Number.isSafeInteger(v.total)&&
     v.total>=offset+v.items.length&&v.total<=50000&&Array.isArray(v.demand)&&v.diagnostic?.template===o.id&&
     (v.nextOffset===null?v.total===offset+v.items.length:v.nextOffset===offset+25&&v.items.length===25&&v.total>v.nextOffset));
    for(const x of v.items){
     received(plan.files.some(p=>p.file===x.instructorFile)&&typeof x.instructor==="string"&&typeof x.name==="string"&&
      details.context.rooms.some(r=>r.id===x.room)&&plan.slots.some(t=>t.day===x.slot.day&&
       t.startMinute===x.slot.startMinute&&t.endMinute===x.slot.endMinute));
    }
    manualPage={...v,plan};
   }),
   clearManualOptions:()=>{need(!busy);manualPage=null;},
   previewSession:(o,component,instructor,room,day,start,end)=>run(async()=>{
    const input=sessionInput(o,component,instructor,room,slot(day,start,end));
    const v=pinned(await api("teaching/session/preview",input),input);
    received(v.publicationAllowed===false&&v.resourceBooking===false&&v.occupiedMinutes===input.endMinute-input.startMinute);
    return copy(v);
   }),
   createSession:(o,component,instructor,room,day,start,end)=>run(async()=>{const input=sessionInput(o,component,instructor,room,slot(day,start,end));return adoptMany(await api("teaching/session/create",input),input.files);}),
   // Read a complete bounded selected-file board independently of the operational detail pages.
   loadMoveBoard:()=>run(async()=>{
    moveBoard=null;moveReview=null;repairReview=null;repairSearch=null;const pin=stamp(),context=details?.context;
    need(context,"Select a teaching context");
    const at={...base(),context:context.id};
    async function collect(read,limit,bound,valid,fullEnvelope=true){
     const rows=[],ids=new Set();let after=null;
     do{
      const v=await read(after);received((!fullEnvelope||v.termRevision===pin.expectedTermRevision&&v.publicationAllowed===false)&&Array.isArray(v.items)&&v.items.length<=limit);
      for(const row of v.items){
       received(row&&typeof row.id==="string"&&row.id.length>0&&!ids.has(row.id)&&
        (rows.length===0||row.id>rows.at(-1).id)&&valid(row));
       need(rows.length<bound,"Weekly board exceeds supported bound");
       ids.add(row.id);rows.push(row);
      }
      const next=checkedCursor(v.nextAfter,after);
      received(next===null||v.items.length===limit&&next===v.items.at(-1)?.id);
      after=next;
     }while(after!==null);
     return rows;
    }
    const offerings=await collect(async after=>pinned(await api("offering/page",{stamp:pin,limit:LIMIT,after}),pin,true),LIMIT,1000,
     o=>rev(o.revision)&&["draft","cancelled"].includes(o.state)&&Array.isArray(o.courses)&&o.courses.length>0&&o.courses.every(y=>typeof y.name==="string"&&Number.isSafeInteger(y.theory100)&&Number.isSafeInteger(y.practical100)));
    // Enumerate each active context file at its own pinned revision. Never merge
    // teachers by display name, and never search outside this authorized context.
    need(context.files.length<=100,"Too many context files");
    const instructors=[];
    for(const f of context.files.filter(f=>!f.archived)){
     need(rev(f.revision),"Invalid context file revision");
     const source={...pin,file:f.file,expectedFileRevision:f.revision};
     const rows=await collect(async after=>pinned(await api("catalog/page",{stamp:source,kind:"instructor",limit:LIMIT,after}),source,true),LIMIT,1000,
      x=>typeof x.name==="string",false);
     need(instructors.length+rows.length<=1000,"Context instructor catalog exceeds supported bound");
     instructors.push(...rows.map(t=>({...t,instructorFile:f.file,fileName:f.name||f.file})));
    }
    const sessions=await collect(async after=>{
     const v=pinned(await api("teaching/sessions",{...at,limit:100,after}),pin);
     received(v.context===context.id&&v.resourceBooking===false);return v;
    },100,3000,x=>rev(x.revision)&&["draft","cancelled"].includes(x.state)&&typeof x.locked==="boolean"&&
     ["offering","instructorFile","instructor","room"].every(k=>typeof x[k]==="string")&&
     Number.isInteger(x.day)&&x.day>=0&&x.day<=6&&Number.isInteger(x.startMinute)&&Number.isInteger(x.endMinute)&&
     x.startMinute>=0&&x.startMinute<x.endMinute&&x.endMinute<=1440);
    const final=pinned(await api("teaching/sessions",{...at,limit:1,after:null}),pin);
    received(final.termRevision===pin.expectedTermRevision&&final.context===context.id&&final.publicationAllowed===false&&final.resourceBooking===false);
    const own=new Set(offerings.filter(o=>o.state==="draft").map(o=>o.id));
    moveBoard={pin,offerings,instructors,sessions:sessions.filter(x=>x.state==="draft"&&own.has(x.offering))};
    return moveBoard.sessions.length;
   }),
   // Enumerate only policy templates that preserve the existing component, occupied duration and relative segments/breaks.
   // A negative preview is not a stale-state signal by itself; re-pin the scope after the bounded read-only scan.
   moveOptions:(id,offset=0,mode="time")=>run(async()=>{
    moveReview=null;const pin=writable(),board=moveBoard,x=board?.sessions.find(x=>x.id===id),source=x?.policyTiming?.template;
    need(board&&JSON.stringify(pin)===JSON.stringify(board.pin)&&["time","room","teacher"].includes(mode),"Load the current complete weekly board first");
    need(x?.state==="draft"&&!x.locked&&source&&x.component&&details.policy&&Number.isSafeInteger(offset)&&offset>=0&&offset%32===0);
    const o=pinned(await api("offering/read",{...base(),id:x.offering}),pin).offering;
    received(o?.id===x.offering&&o.state==="draft"&&o.publicationAllowed===false&&Array.isArray(o.participants)&&
     o.participants.some(p=>p.file===pin.file)&&Array.isArray(o.components)&&o.components.some(y=>y.id===x.component));
    need(details.context.rooms.some(r=>r.id===x.room));
    const pins=contextPins([x.instructorFile,...o.participants.map(p=>p.file)]);
    const shape=t=>JSON.stringify([t.theory100,t.practical100,t.endMinute-t.startMinute,
     t.segments.map(y=>[y.kind,y.startMinute-t.startMinute,y.endMinute-t.startMinute]),
     t.breaks.map(y=>[y.startMinute-t.startMinute,y.endMinute-t.startMinute])]);
    const same=shape(source),seen=new Set(),slots=[];
    for(const t of details.policy.policy.templates){
     if(shape(t)!==same||t.day===x.day&&t.startMinute===x.startMinute&&t.endMinute===x.endMinute)continue;
     const key=JSON.stringify([t.day,t.startMinute,t.endMinute]);if(seen.has(key))continue;
     seen.add(key);slots.push({day:t.day,startMinute:t.startMinute,endMinute:t.endMinute});
    }
    slots.sort((a,b)=>a.day-b.day||a.startMinute-b.startMinute||a.endMinute-b.endMinute);
    // Change one dimension at a time; room and instructor alternatives preserve
    // the exact original timing and component. Instructor catalog is scoped to
    // the active authorized context; cross-file alternatives retain source identity.
    const original={day:x.day,startMinute:x.startMinute,endMinute:x.endMinute};
    const candidates=mode==="time"?slots:mode==="room"?details.context.rooms.filter(r=>r.id!==x.room).map(r=>({...original,room:r.id})):
      board.instructors.filter(t=>x.instructorFile!==t.instructorFile||t.id!==x.instructor).map(t=>({...original,instructorFile:t.instructorFile,instructor:t.id}));
    need(candidates.length<=1000&&(offset===0||offset<candidates.length));
    const page=candidates.slice(offset,offset+32),choices=[];
    for(const target of page){
     const input={...base(),context:details.context.id,files:pins,offering:x.offering,component:x.component,instructorFile:x.instructorFile,instructor:x.instructor,room:x.room,...target};
     input.files=contextPins([x.instructorFile,input.instructorFile,...o.participants.map(p=>p.file)]);
     const body={id,expectedSessionRevision:x.revision,session:input};
     try{
      const evidence=pinned(await api("teaching/session/edit-preview",body),input);
      received(evidence.termRevision===pin.expectedTermRevision&&evidence.publicationAllowed===false&&evidence.resourceBooking===false&&
       evidence.occupiedMinutes===x.endMinute-x.startMinute&&typeof evidence.capacityUnresolved==="boolean"&&
       typeof evidence.eligibilityAvailabilityChecked==="boolean"&&typeof evidence.occupiedLimitKnown==="boolean"&&
       typeof evidence.policyTiming?.creditCapKnown==="boolean"&&Number.isSafeInteger(evidence.policyTiming.softCohortConflicts)&&evidence.policyTiming.softCohortConflicts>=0&&
       evidence.policyTiming?.template?.day===target.day&&evidence.policyTiming.template.startMinute===target.startMinute&&
       evidence.policyTiming.template.endMinute===target.endMinute&&shape(evidence.policyTiming.template)===same);
      // Recommendations never worsen any individual confirmed obligation.
      verifyPortfolioImpact(evidence.portfolioImpact);
      if(evidence.portfolioImpact.worsens)continue;
      if(evidence.commitmentImpact?.worsens===true||(mode!=="time"&&evidence.commitmentImpact?.worsens!==false))continue;
      choices.push({body,evidence});
     }catch(e){if(!(e instanceof ApiError)||![409,422].includes(e.status))throw e;}
    }
    choices.sort((a,b)=>Number(b.evidence.commitmentImpact?.improves===true)-Number(a.evidence.commitmentImpact?.improves===true)||Number(b.evidence.portfolioImpact.improves)-Number(a.evidence.portfolioImpact.improves));
    const current=pinned(await api("teaching/sessions",{...base(),context:details.context.id,limit:1,after:null}),pin);
    received(current.termRevision===pin.expectedTermRevision&&Array.isArray(current.items));
    moveReview={id,mode,offset,total:candidates.length,examined:page.length,pin,choices};return choices.length;
   }),
   clearMoveReview:()=>{need(!busy);moveReview=null;},
   applyMove:(id,index)=>run(async()=>{
    const review=moveReview,choice=review?.choices[index],pin=writable(),x=moveBoard?.sessions.find(y=>y.id===id);
    need(review?.id===id&&Number.isSafeInteger(index)&&choice&&JSON.stringify(pin)===JSON.stringify(review.pin)&&
     x?.state==="draft"&&!x.locked&&x.revision===choice.body.expectedSessionRevision);
    const body=choice.body,input=body.session;moveReview=null;
    const v=await api("teaching/session/edit",body),y=v.session;
    received(y?.id===id&&y.revision===x.revision+1&&y.state==="draft"&&y.locked===false&&y.publicationAllowed===false&&
     ["offering","component","instructorFile","instructor","room","day","startMinute","endMinute"].every(k=>y[k]===input[k]));
    return adoptMany(v,input.files);
   }),
   clearRepairReview:()=>{need(!busy);repairReview=null;repairSearch=null;},
   previewRepair:rows=>run(async()=>{
    repairReview=null;repairSearch=null;
    const v=await evaluateRepair(rows);
    if(v.refused)return v;
    repairReview=v;return copy(v.value);
   }),
   // Bounded explicit search: only swap two existing slots, keep each room,
   // instructor, offering and component. Every candidate goes through the
   // real atomic server preview. Never claim a complete repair search.
   suggestRepairSwap:id=>run(async()=>{
    repairReview=null;repairSearch=null;
    const pin=writable(),board=moveBoard,x=board?.sessions.find(y=>y.id===id);
    need(board&&JSON.stringify(board.pin)===JSON.stringify(pin)&&x?.state==="draft"&&!x.locked&&x.component);
    const shape=t=>t?JSON.stringify([t.theory100,t.practical100,t.endMinute-t.startMinute,t.segments.map(y=>[y.kind,y.startMinute-t.startMinute,y.endMinute-t.startMinute]),t.breaks.map(y=>[y.startMinute-t.startMinute,y.endMinute-t.startMinute])]):null;
    const signature=shape(x.policyTiming?.template);
    need(signature!==null,"A current teaching template is required");
    const candidates=board.sessions.filter(y=>y.id!==id&&!y.locked&&y.state==="draft"&&y.component&&shape(y.policyTiming?.template)===signature&&
     (y.day!==x.day||y.startMinute!==x.startMinute||y.endMinute!==x.endMinute));
    candidates.sort((a,b)=>a.day-b.day||a.startMinute-b.startMinute||a.id.localeCompare(b.id));
    const row=(old,target)=>({id:old.id,instructorFile:old.instructorFile,instructor:old.instructor,room:old.room,day:target.day,start:clock(target.startMinute),end:clock(target.endMinute)});
    const feasible=[];
    for(const y of candidates.slice(0,8)){
     const v=await evaluateRepair([row(x,y),row(y,x)]);
     if(!v.refused)feasible.push(v);
    }
    const warning=v=>v.value.sessions.reduce((sum,y)=>sum+Number(y.capacityUnresolved)+Number(!y.eligibilityAvailabilityChecked)+Number(!y.occupiedLimitKnown)+Number(y.policyTiming?.creditCapKnown!==true)+(y.policyTiming?.softCohortConflicts??0),0);
    feasible.sort((a,b)=>Number(b.value.commitmentImpact.improves)-Number(a.value.commitmentImpact.improves)||Number(b.value.portfolioImpact.improves)-Number(a.value.portfolioImpact.improves)||warning(a)-warning(b));
    const at=fullContext(),current=pinned(await api("teaching/sessions",{...at,limit:1,after:null}),pin);
    received(current.termRevision===pin.expectedTermRevision&&current.context===at.context&&current.publicationAllowed===false);
    repairReview=feasible[0]??null;repairSearch={examined:Math.min(8,candidates.length),total:candidates.length,feasible:feasible.length};
    return copy({review:repairReview?.value??null,search:repairSearch});
   }),
   applyRepair:()=>run(async()=>{
    const reviewed=repairReview,pin=writable();
    need(reviewed&&JSON.stringify(pin)===JSON.stringify(reviewed.pin),"A fresh batch preview is required");
    repairReview=null;repairSearch=null;
    const {body,originals,delta,value}=reviewed,v=await api("teaching/repair/apply",body);
    verifyRepair(v,body,originals,delta,false);
    received(JSON.stringify(v.commitmentImpact)===JSON.stringify(value.commitmentImpact));
    received(JSON.stringify(v.portfolioImpact)===JSON.stringify(value.portfolioImpact));
    for(const f of files){const next=v.resultFiles.find(x=>x.file===f.id);if(next)f.revision=next.revision;}
    return adopt({...v,fileRevision:v.resultFiles.find(x=>x.file===file.id).revision},body.changes.length,delta.get(file.id));
   }),
   editSession:(id,instructor,room,day,start,end)=>run(async()=>{const x=details?.sessions.find(x=>x.id===id);need(x&&x.state==="draft"&&!x.locked);await getOffering(x.offering);const input=sessionInput(x.offering,x.component,instructor,room,slot(day,start,end),x);return adoptMany(await api("teaching/session/edit",{id,expectedSessionRevision:x.revision,session:input}),input.files);}),
   changeSession:(id,operation)=>run(async()=>{const x=details?.sessions.find(x=>x.id===id);need(x&&x.state==="draft"&&["lock","unlock","cancel"].includes(operation));const o=await getOffering(x.offering),pins=contextPins([x.instructorFile,...o.participants.map(p=>p.file)]);return adoptMany(await api("teaching/session/change",{...base(),context:details.context.id,files:pins,id,expectedSessionRevision:x.revision,operation}),pins);}),
   previewPlan:(offering,newGroups,indices,autoDemand=false,fitRooms=false)=>run(()=>previewTargets([{offering,newGroups,...(autoDemand?{autoDemand:true}:{}),...(fitRooms?{fitRooms:true}:{})}],indices)),
   batchOfferings:(sourceFile,next=false)=>run(async()=>{
    const pin=fullPins().find(x=>x.file===sourceFile);
    need(pin);
    if(next)need(batchPage?.sourceFile===sourceFile&&batchPage.next);
    const after=next?batchPage.next:null;
    const p={...base(),...pin};
    const v=pinned(await api("offering/page",{stamp:p,limit:LIMIT,after}),p,true);
    received(Array.isArray(v.items)&&v.items.length<=LIMIT&&v.items.every(x=>
     typeof x.id==="string"&&rev(x.revision)&&Array.isArray(x.courses)));
    const cursor=checkedCursor(v.nextAfter,after);
    received(!cursor||cursor===v.items.at(-1)?.id&&cursor>(after??""));
    batchPage={sourceFile,next:cursor,items:v.items.filter(x=>x.state==="draft"&&x.componentCount>0)};
   }),
   pickBatchOffering:id=>run(async()=>{
    const row=batchPage?.items.find(x=>x.id===id);
    need(row&&batchPicks.length<12&&!batchPicks.some(x=>x.id===id));
    batchPicks.push({...copy(row),sourceFile:batchPage.sourceFile});
    preview=null;
   }),
   clearBatch:()=>run(async()=>{batchPicks=[];batchPage=null;preview=null;}),
   previewBatch:(targets,indices)=>run(()=>previewTargets(targets,indices)),
   applyPlan:id=>run(async()=>{need(preview?.value.proposals.some(p=>p.proposal===id&&p.assignments.length>0));
    const {plan,targets}=preview,candidate=preview.value.proposals.find(p=>p.proposal===id),{delta,groups}=planDeltas(plan.files,targets,candidate.assignments);
    const v=await api("plan/apply",{plan,proposal:id}),steps=candidate.assignments.length+groups.length;
    received(v.proposal===id&&v.publicationAllowed===false&&v.termRevision===term.revision&&v.revision===workspace.revision+steps&&Array.isArray(v.sessions)&&v.sessions.length===candidate.assignments.length&&Array.isArray(v.createdOfferings)&&v.createdOfferings.length===groups.length&&new Set(v.createdOfferings).size===groups.length&&v.files&&!Array.isArray(v.files)&&Object.keys(v.files).length===plan.files.length&&plan.files.every(p=>v.files[p.file]===p.expectedFileRevision+delta.get(p.file)));
    const cloned=new Map(groups.map((g,i)=>[g,v.createdOfferings[i]])),seen=new Set();
    for(let i=0;i<v.sessions.length;i++){const s=v.sessions[i],a=candidate.assignments[i],x=a.assignment;received(s&&typeof s.id==="string"&&!seen.has(s.id)&&s.offering===(a.newGroup?cloned.get(x.target):a.template)&&s.instructorFile===x.instructorFile&&s.instructor===x.instructor&&s.room===x.room&&s.day===x.slot.day&&s.startMinute===x.slot.startMinute&&s.endMinute===x.slot.endMinute&&s.state==="draft"&&s.publicationAllowed===false&&(!a.newGroup?s.component===a.sourceComponent:typeof s.component==="string"));seen.add(s.id);}
    for(const f of files)if(f.id!==file.id&&Object.hasOwn(v.files,f.id))f.revision=v.files[f.id];
    return adopt({...v,fileRevision:v.files[file.id]},steps,delta.get(file.id));
   }),
   history:(cursor=null)=>run(async()=>{
    need(session&&!stale&&workspace&&["root","member"].includes(globalRole));const p={space:workspace.id,expectedRevision:workspace.revision};
    need(cursor===null||cursor.space===p.space&&cursor.revision===p.expectedRevision&&rev(cursor.after)&&cursor.after<=p.expectedRevision);
    const v=pinned(await api("history",{...p,limit:LIMIT,cursor}),p);return historyPageView(v,p,cursor);
   }),
   archiveFile:()=>run(async()=>{const p=writable(),v=await api("file/change",{...base(),id:p.file,expectedFileRevision:p.expectedFileRevision,operation:"archive",name:null});received(v.file?.id===p.file&&v.file.archived===true&&v.file.revision===p.expectedFileRevision+1);adopt({...v,fileRevision:v.file.revision});file=copy(v.file);files=files.map(x=>x.id===file.id?copy(file):x);return copy(file);}),
   registrationTimePreview:(snapshot,id,additional=[],expectedFinalizedSeq=snapshot?.manifest?.seq)=>run(async()=>{
    const p=base();writable();timePreview=null;
    const seq=snapshot?.manifest?.seq,x=details?.sessions.find(x=>x.id===id);
    need(rev(expectedFinalizedSeq)&&seq<=expectedFinalizedSeq&&rev(seq)&&snapshot?.finalization?.seq===seq&&snapshot.snapshot.file===file.id&&snapshot.snapshot.audience==="education"&&x?.state==="draft"&&!x.locked&&x.component);
    const previous=x=>snapshot.snapshot.offerings.find(o=>o.id===x.offering)?.sessions.find(y=>y.id===x.id&&y.component===x.component);
    const prior=previous(x);
    need(prior&&Array.isArray(additional)&&additional.length<=7&&new Set([id,...additional]).size===1+additional.length);
    if(additional.length){
     const pins=fullPins(),delta=new Map(pins.map(p=>[p.file,0])),originals=[],changes=[];
     for(const key of [id,...additional]){
      const old=details.sessions.find(y=>y.id===key);
      need(old?.state==="draft"&&!old.locked&&old.component);
      const slot=previous(old),offering=await getOffering(old.offering);
      need(slot&&offering.participants.some(y=>y.file===file.id));
      for(const f of new Set([old.instructorFile,...offering.participants.map(y=>y.file)])){
       need(delta.has(f));delta.set(f,delta.get(f)+1);
      }
      originals.push(old);
      changes.push({id:key,expectedSessionRevision:old.revision,instructorFile:old.instructorFile,instructor:old.instructor,room:old.room,day:slot.day,startMinute:slot.startMinute,endMinute:slot.endMinute});
     }
     const body={...fullContext(),files:pins,changes};
     const target={...p,context:body.context,file:file.id,seq,id,expectedFinalizedSeq,expectedSessionRevision:x.revision,files:pins,
      additional:changes.slice(1).map(({id,expectedSessionRevision})=>({id,expectedSessionRevision}))};
     const v=await api("registration/restore-time-preview",target),q=v.review;
     received(v.publicationAllowed===false&&/^[a-f0-9]{64}$/.test(v.reviewDigest)&&q?.schema==="registration-time-batch-v1"&&q.publicationAllowed===false&&
      q.context===target.context&&q.space===p.space&&q.term===p.term&&q.revision===p.expectedRevision&&q.termRevision===p.expectedTermRevision&&
      q.source?.seq===seq&&q.source.baselineSeq===expectedFinalizedSeq&&q.source.file===file.id&&q.source.manifestDigest===snapshot.reviewDigest&&q.source.snapshotDigest===snapshot.snapshotDigest&&
      Object.keys(q.files||{}).length===pins.length&&pins.every(f=>q.files[f.file]===f.expectedFileRevision)&&
      Array.isArray(q.changes)&&q.changes.length===changes.length&&q.changes.every((d,i)=>
       ["id","revision","offering","component","instructorFile","instructor","room","day","startMinute","endMinute"].every(k=>d.before?.[k]===originals[i][k])&&
       ["day","startMinute","endMinute"].every(k=>Number.isSafeInteger(d.after?.[k])&&d.after[k]===changes[i][k])));
     verifyRepair(v.result,body,originals,delta,true);
     timePreview={target,reviewDigest:v.reviewDigest,review:q,body,originals,delta,result:v.result};
     return copy(q);
    }
    const o=await getOffering(x.offering),files=contextPins([x.instructorFile,...o.participants.map(y=>y.file)]);
    const target={...p,context:details.context.id,file:file.id,seq,id,expectedFinalizedSeq,expectedSessionRevision:x.revision,files};
    const v=await api("registration/restore-time-preview",target),q=v.review;
    received(v.publicationAllowed===false&&/^[a-f0-9]{64}$/.test(v.reviewDigest)&&q?.schema==="registration-time-correction-v1"&&q.publicationAllowed===false&&
     q.space===p.space&&q.term===p.term&&q.revision===p.expectedRevision&&q.termRevision===p.expectedTermRevision&&
     q.source?.seq===seq&&q.source.baselineSeq===expectedFinalizedSeq&&q.source.file===file.id&&q.source.manifestDigest===snapshot.reviewDigest&&q.source.snapshotDigest===snapshot.snapshotDigest&&
     Object.keys(q.files||{}).length===files.length&&files.every(f=>q.files[f.file]===f.expectedFileRevision)&&
     ["id","revision","offering","component","instructorFile","instructor","room","day","startMinute","endMinute"].every(k=>q.before?.[k]===x[k])&&
     ["day","startMinute","endMinute"].every(k=>Number.isSafeInteger(prior[k])&&q.after?.[k]===prior[k]));
    timePreview={target,reviewDigest:v.reviewDigest,review:q};return copy(q);
   }),
   registrationTimeConfirm:(seq,id,additional=[])=>run(async()=>{
    const p=base(),v=timePreview;writable();timePreview=null;
    need(v&&v.target.seq===seq&&v.target.id===id&&v.target.file===file.id&&Object.entries(p).every(([k,x])=>v.target[k]===x));
    need(JSON.stringify(additional)===JSON.stringify((v.target.additional??[]).map(x=>x.id)));
    const result=await api("registration/restore-time",{target:v.target,reviewDigest:v.reviewDigest,confirmed:true});
    if(v.body){
     verifyRepair(result,v.body,v.originals,v.delta,false);
     received(JSON.stringify(result.commitmentImpact)===JSON.stringify(v.result.commitmentImpact));
     for(const f of files){const next=result.resultFiles.find(x=>x.file===f.id);if(next)f.revision=next.revision;}
     return adopt({...result,fileRevision:result.resultFiles.find(x=>x.file===file.id).revision},v.body.changes.length,v.delta.get(file.id));
    }
    received(result.session?.revision===v.target.expectedSessionRevision+1&&result.session.publicationAllowed===false&&
     ["id","offering","component","instructorFile","instructor","room"].every(k=>result.session[k]===v.review.before[k])&&
     ["day","startMinute","endMinute"].every(k=>result.session[k]===v.review.after[k]));
    return adoptMany(result,v.target.files);
   }),
   registrationRead:()=>run(async()=>{registrationPreview=null;const p=base();return copy(checkedRegistrationPlan(pinned(await api("registration/read",p),p),p));}),
   registrationConfigure:(rounds,expectedPlanRevision)=>run(async()=>{
    const p=base();writable();need(Array.isArray(rounds)&&rounds.length>=1&&rounds.length<=1000&&Number.isSafeInteger(expectedPlanRevision)&&expectedPlanRevision>=0);
    const v=checkedRegistrationPlan(await api("registration/configure",{scope:p,expectedPlanRevision,rounds}),p);
    received(v.revision===p.expectedRevision+1&&v.planRevision===expectedPlanRevision+1);
    return adopt({...v,fileRevision:file.revision},1,0);
   }),
   registrationOpenRound:(planRevision,finalizedSeq,roundId,correction)=>run(async()=>{const p=base();writable();need(rev(planRevision)&&rev(finalizedSeq)&&typeof roundId==="string"&&typeof correction==="boolean");const v=await api("registration/open-round",{scope:p,expectedPlanRevision:planRevision,expectedFinalizedSeq:finalizedSeq,roundId,correction,confirmed:true}),a=v.activeRound;received(v.publicationAllowed===false&&v.revision===p.expectedRevision+1&&v.termRevision===p.expectedTermRevision&&a?.state==="draft"&&a.finalizedSeq===finalizedSeq&&a.roundId===roundId&&a.correction===correction&&a.openedRevision===v.revision);return adopt({...v,fileRevision:file.revision},1,0);}),
   registrationPrepare:(planRevision,previous,roundId,correction)=>run(async()=>{
    registrationPreview=null;const p=base();writable();need(rev(planRevision)&&Number.isSafeInteger(previous)&&previous>=0&&typeof roundId==="string"&&roundId&&typeof correction==="boolean");
    const pins=await registrationPins(p),capture={scope:p,expectedPlanRevision:planRevision,expectedPrevious:previous,roundId,correction,files:pins};
    const v=await api("registration/preview",capture),m=checkedRegistrationManifest(v.manifest,p);
    received(v.publicationAllowed===false&&/^[a-f0-9]{64}$/.test(v.reviewDigest)&&m.sourceRevision===p.expectedRevision&&m.termRevision===p.expectedTermRevision&&m.planRevision===planRevision&&m.previous===previous&&m.seq===previous+1&&m.round.id===roundId&&m.correction===correction&&m.files.length===pins.length&&pins.every(x=>m.files.some(y=>y.file===x.file&&y.fileRevision===x.expectedFileRevision)));
    registrationPreview={capture,reviewDigest:v.reviewDigest,manifest:m};return copy(v);
   }),
   registrationConfirm:()=>run(async()=>{
    const p=base();writable();const x=registrationPreview;need(x&&JSON.stringify(x.capture.scope)===JSON.stringify(p),"Read exact checkpoint first");
    const v=await api("registration/checkpoint",{capture:x.capture,reviewDigest:x.reviewDigest,confirmed:true}),m=checkedRegistrationManifest(v.manifest,p);
    received(v.publicationAllowed===false&&v.revision===p.expectedRevision+1&&v.termRevision===p.expectedTermRevision&&v.reviewDigest===x.reviewDigest&&JSON.stringify(m)===JSON.stringify(x.manifest));
    return adopt({...v,fileRevision:file.revision},1,0);
   }),
   registrationFinalizePreview:(seq,manifestDigest)=>run(async()=>{const p=base();writable();need(rev(seq)&&/^[a-f0-9]{64}$/.test(manifestDigest));const target={...p,seq,manifestDigest},v=await api("registration/finalize-preview",target),q=v.review;received(v.publicationAllowed===false&&q?.schema==="registration-finalization-review-v1"&&q.space===p.space&&q.term===p.term&&q.seq===seq&&q.revision===p.expectedRevision&&q.termRevision===p.expectedTermRevision&&q.manifestDigest===manifestDigest&&typeof q.ready==="boolean"&&Array.isArray(q.blockers)&&q.ready===(q.blockers.length===0)&&/^[a-f0-9]{64}$/.test(v.reviewDigest));return copy({target,...v});}),
   registrationFinalize:review=>run(async()=>{const p=base();writable();need(review?.review?.ready===true&&review.target?.space===p.space&&review.target.term===p.term&&review.target.expectedRevision===p.expectedRevision&&review.target.expectedTermRevision===p.expectedTermRevision);const v=await api("registration/finalize",{target:review.target,reviewDigest:review.reviewDigest,confirmed:true});received(v.publicationAllowed===false&&v.revision===p.expectedRevision+1&&v.termRevision===p.expectedTermRevision&&v.finalization?.seq===review.target.seq&&v.finalization.status==="finalized-internal"&&v.finalization.manifestDigest===review.target.manifestDigest&&v.finalization.reviewDigest===review.reviewDigest);return adopt({...v,fileRevision:file.revision},1,0);}),
   registrationHistory:(before=null)=>run(async()=>{
    const p=base();need(before===null||rev(before));const v=pinned(await api("registration/history",{scope:p,before,limit:20}),p);
    received(v.publicationAllowed===false&&Array.isArray(v.items)&&v.items.length<=20&&v.items.every((x,i)=>rev(x.seq)&&x.seq===checkedRegistrationManifest(x.manifest,p).seq&&/^[a-f0-9]{64}$/.test(x.reviewDigest)&&typeof x.createdAt==="string"&&(i===0||v.items[i-1].seq>x.seq)));
    received(v.nextBefore===null||v.nextBefore===v.items.at(-1)?.seq&&v.nextBefore!==before);return copy(v);
   }),
   registrationSnapshot:(seq,audience)=>run(async()=>{
    const p=stamp();need(rev(seq)&&["education","student"].includes(audience));
    const v=await api("registration/snapshot",{space:p.space,term:p.term,file:p.file,seq,audience}),m=checkedRegistrationManifest(v.manifest,p),b=v.snapshot;
    received(v.publicationAllowed===false&&m.seq===seq&&/^[a-f0-9]{64}$/.test(v.reviewDigest)&&b?.schema==="scoped-report-v1"&&b.space===p.space&&b.term===p.term&&b.file===p.file&&b.audience===audience&&b.publicationAllowed===false&&b.revision===m.sourceRevision&&b.termRevision===m.termRevision&&m.files.some(f=>f.file===p.file&&f.fileRevision===b.fileRevision&&f.digests[audience]===v.snapshotDigest));
    return copy(v);
   }),
   registrationCompare:(baselineSeq,seq,audience)=>run(async()=>{
    const p=stamp();need(rev(baselineSeq)&&rev(seq)&&baselineSeq<seq&&["education","student"].includes(audience));
    const v=await send("/scoped/v1/download/"+audience,{space:p.space,term:p.term,file:p.file,baselineSeq,seq,format:"changes"});
    const baseline=checkedRegistrationManifest(v.baseline,p),target=checkedRegistrationManifest(v.target,p),d=v.delta;
    received(v.schema==="registration-comparison-v1"&&v.publicationAllowed===false&&baseline.seq===baselineSeq&&target.seq===seq&&target.files.some(x=>x.file===p.file)&&(v.baselineFileAbsent===true?!baseline.files.some(x=>x.file===p.file):v.baselineFileAbsent===undefined&&baseline.files.some(x=>x.file===p.file))&&d?.schema==="registration-delta-v1"&&d.space===p.space&&d.term===p.term&&d.file===p.file&&d.audience===audience&&d.baselineRevision===(v.baselineFileAbsent===true?null:baseline.sourceRevision)&&d.targetRevision===target.sourceRevision&&Array.isArray(d.changes)&&d.changes.length<=16002);
    received(d.changes.every(x=>typeof x.id==="string"&&["header","offering","session","external","demand"].includes(x.kind)&&["added","removed","changed","moved"].includes(x.type)&&Array.isArray(x.changedFields)&&x.changedFields.every(k=>typeof k==="string")&&(x.before===null||typeof x.before==="object")&&(x.after===null||typeof x.after==="object")));
    if(v.baselineFileAbsent===true)received(d.changes.every(x=>x.type==="added"&&x.before===null));if(audience==="student")received(d.changes.every(x=>x.kind!=="demand"));return copy(v);
   }),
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
    const extra=kind==="header"||kind==="offering"?["registrationCodeSeries","registrationInstruction"]:[];
    need(keys&&fields&&keys.every(k=>Object.hasOwn(fields,k))&&Object.keys(fields).every(k=>keys.includes(k)||extra.includes(k))&&extra.every(k=>!Object.hasOwn(fields,k)||fields[k]===null||typeof fields[k]==="string"&&fields[k].length<=250&&!/[\u0000-\u001f\u007f-\u009f]/.test(fields[k])));
    if(kind==="offering"){need(Array.isArray(fields.equivalents)&&fields.equivalents.length===d.equivalents.length);const key=x=>JSON.stringify([x.file,x.course]);need(new Set(fields.equivalents.map(key)).size===d.equivalents.length&&fields.equivalents.every(e=>d.equivalents.some(x=>key(x)===key(e))&&Object.keys(e).length===4&&Object.hasOwn(e,"type")&&Object.hasOwn(e,"programCode")));}
    const wire={...fields};
    for(const k of extra)if(typeof fields[k]==="string"){
     const value=fields[k];
     wire[k]={utf16:Array.from({length:value.length},(_,i)=>value.charCodeAt(i))};
    }
    const expectedRecordRevision=d.record?.revision??0,v=await api("report/details/save",{stamp:writable(),kind,entity,expectedRecordRevision,fields:wire});
    received(extra.every(k=>!Object.hasOwn(fields,k)||v.record?.fields?.[k]===fields[k]));
    received(v.publicationAllowed===false&&v.record?.revision===expectedRecordRevision+1);
    return adopt(v);
   }),
   report:audience=>run(async()=>{need(["student","education"].includes(audience));const p=stamp(),v=pinned(await api("report/snapshot",{...p,audience}),p,true);received(v.schema==="scoped-report-v1"&&v.space===p.space&&v.term===p.term&&v.file===p.file&&v.audience===audience&&v.publicationAllowed===false);return copy(v);}),
   download:(kind,format="weekly",historical=null,baselineSeq=null)=>run(async()=>{need(["student","education"].includes(kind)&&["weekly","mobile","xlsx","pdf"].includes(format));need(kind==="student"||["weekly","xlsx","pdf"].includes(format));const p=stamp();let query=p,revision=p.expectedRevision,prefix="vahedchi-"+kind;if(historical!==null){const m=checkedRegistrationManifest(historical.manifest,p),b=historical.snapshot;need(b?.audience===kind&&b.space===p.space&&b.term===p.term&&b.file===p.file&&b.revision===m.sourceRevision&&m.files.some(x=>x.file===p.file&&x.fileRevision===b.fileRevision&&x.digests[kind]===historical.snapshotDigest),"Read exact historical snapshot first");query={space:p.space,term:p.term,file:p.file,seq:m.seq};revision=m.sourceRevision;prefix+="-edition"+m.seq;if(baselineSeq!==null){need(rev(baselineSeq)&&baselineSeq<m.seq);query.baselineSeq=baselineSeq;prefix+="-from"+baselineSeq;}}else need(baselineSeq===null);const res=await send("/scoped/v1/download/"+kind,kind==="student"||format==="pdf"?{...query,format}:query,true),type=res.headers.get("content-type"),suffix=format==="pdf"?(type==="application/pdf"?"pdf":null):(kind==="education"||format==="xlsx")&&type==="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"?"xlsx":kind==="student"&&format==="weekly"&&type==="image/png"?"png":kind==="student"&&(format==="mobile"||format==="weekly"&&res.headers.get("x-vahedchi-image-mode")==="daily")&&type==="application/zip"?"zip":null;received(suffix);const name=prefix+"-r"+revision+"."+suffix;received(res.headers.get("content-disposition")==='attachment; filename="'+name+'"');const blob=await res.blob();received(blob.size>0&&blob.size<=64*1024*1024+64*512);return {blob,name};})
  };
 }
 global.VahedchiScopedClient={createScopedBrowserClient,credits100,nullableInt,semesterInfo,termDisplay,roomCapacityClass,capacityDemandPreview,ROOM_CEILINGS,minute,clock,ApiError,splitComponents,explicitComponents,planDeltas,parseRuleWindows,shiftTemplate,instructorGroups,scopeOverview,studentAgenda,educationReview,fileDisplayName,filterFilePage,filterHistoryPage,proposalReviewSummary};
 if(typeof module!=="undefined"&&module.exports)module.exports=global.VahedchiScopedClient;
})(globalThis);
