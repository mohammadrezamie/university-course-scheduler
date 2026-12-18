"use strict";
// Pure comparison of already-authorized audience projections, never an auth,
// persistence, finalization or rollback API. No external enrollment writes.
const {educationModel,studentModel}=require("./scoped-export-bridge");
const PHASES=["main","supplementary","addDrop"], MAX_ROUNDS=1000;
const id=v=>typeof v==="string"&&v.length>0&&v.length<=250;
const integer=v=>Number.isSafeInteger(v)&&v>0;
const fail=msg=>{throw new Error(msg);};
const text=v=>typeof v==="string"?v:null;
const number=v=>typeof v==="number"&&Number.isFinite(v)?v:null;
const bool=v=>typeof v==="boolean"?v:null;
const sorted=(a,key)=>a.slice().sort((x,y)=>{const p=key(x),q=key(y);return p<q?-1:p>q?1:0;});
const pair=p=>JSON.stringify([p.file,p.course]);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fields=(v,keys)=>Object.fromEntries(keys.map(k=>[k,text(v?.[k])]));
// Configuration is ordered explicitly; dates are optional metadata, not an
// automatic trigger. Stable IDs, not editable labels, identify each round.
function registrationRounds(rounds){
 if(!Array.isArray(rounds)||rounds.length>MAX_ROUNDS)fail("Invalid registration rounds");
 const seen=new Set(),counts=new Map();let phase=-1;
 return rounds.map(r=>{
  const p=PHASES.indexOf(r?.phase);
  if(!id(r?.id)||seen.has(r.id)||p<phase||p<0||typeof r.label!=="string"||!r.label.trim()||r.label.length>120)fail("Invalid round order or label");
  if(r.date!=null&&(typeof r.date!=="string"||r.date.length>40||/[\u0000-\u001f\u007f]/.test(r.date)))fail("Invalid optional round date");
  seen.add(r.id);phase=p;const ordinal=(counts.get(r.phase)||0)+1;counts.set(r.phase,ordinal);
  return {id:r.id,phase:r.phase,ordinal,label:r.label,date:r.date??null};
 });
}
// A transition check only; the future transaction must pin the actual stored
// history, actor, reviewed projection, conflicts and all relevant revisions.
function nextRegistrationRound(rounds,finalizedRoundId){
 const plan=registrationRounds(rounds);
 if(finalizedRoundId==null)return plan[0]??null;
 const n=plan.findIndex(r=>r.id===finalizedRoundId);
 if(n<0)fail("Unknown finalized round");
 return plan[n+1]??null;
}
function participation(p,education){
 return {file:p.file,course:p.course,name:text(p.name),theory100:number(p.theory100),practical100:number(p.practical100),cohortLabel:text(p.cohortLabel),
 ...(education?{...fields(p,["kind","code","programLabel","sourceDepartment"]),seats:number(p.seats)}:{})};
}
function groupData(o,s,education){
 const common={groupNumber:text(o.groupNumber),participants:sorted(o.participants.map(p=>participation(p,education)),pair)};
 if(!education)return common;
 return {...common,physicalCapacity:number(o.physicalCapacity),responsibleDepartment:text(o.responsibleDepartment),
  ...fields(o.details,["notes","examDate","examTime"]),
  registrationCodeSeries:text(o.details?.registrationCodeSeries??s.header?.registrationCodeSeries),
  registrationInstruction:text(o.details?.registrationInstruction??s.header?.registrationInstruction),
  equivalents:sorted((o.details?.equivalents??[]).map(e=>({file:e.file,course:e.course,...fields(e,["type","programCode"])})),pair),
  components:sorted(o.components.map(c=>({id:c.id,theory100:number(c.theory100),practical100:number(c.practical100),participants:sorted((c.participants??[]).map(p=>({file:p.file,course:p.course})),pair),activeDraftSessions:number(c.activeDraftSessions)})),c=>c.id)};
}
function sessionData(x,o,education){
 const parts=new Map(o.participants.map(p=>[pair(p),p]));
 return {offering:o.id,groupNumber:text(o.groupNumber),component:text(x.component),day:number(x.day),startMinute:number(x.startMinute),endMinute:number(x.endMinute),instructor:text(x.instructor),room:text(x.room),
  courses:sorted(x.courses.map(p=>participation(parts.get(pair(p)),education)),pair),
  coverageUnknown:bool(x.coverageUnknown),
  teachingSegments:Array.isArray(x.teachingSegments)?x.teachingSegments.map(t=>({startMinute:number(t.startMinute),endMinute:number(t.endMinute),kind:text(t.kind)})):null,
  teachingMinutes:number(x.teachingMinutes),...(education?fields(x.details,["givenName","familyName"]):{})};
}
function externalData(e,education){
 return {course:text(e.course),name:text(e.name),theory100:number(e.theory100),practical100:number(e.practical100),status:text(e.status),direction:text(e.direction),
  day:number(e.day),startMinute:number(e.startMinute),endMinute:number(e.endMinute),reportedInstructor:text(e.reportedInstructor),groupNumber:text(e.groupNumber),
  ...(education?{...fields(e,["sourceDepartment","responsibleDepartment"]),requestedSeats:number(e.requestedSeats),reservedSeats:number(e.reservedSeats)}:{})};
}
function scope(s){
 if(!s||!["education","student"].includes(s.audience)||![s.space,s.term,s.file].every(id)||![s.revision,s.termRevision,s.fileRevision].every(integer))fail("Invalid comparison scope");
 // Existing projection validators enforce group/session/resource bounds and
 // file-local student participation. Never compare an education snapshot
 // with a student snapshot or derive student changes from education data.
 (s.audience==="education"?educationModel:studentModel)(s);
 return [s.space,s.term,s.file,s.audience];
}
function entities(s){
 const out=new Map(),education=s.audience==="education";
 const add=(kind,key,value)=>{
  if(!id(key))fail("Invalid stable entity identity");
  const k=JSON.stringify([kind,key]);if(out.has(k))fail("Duplicate stable entity identity");
  out.set(k,{kind,id:key,value});
 };
 add("header","header",fields(s.header,education?["major","degree","track","programCode","headName","registrationCodeSeries","registrationInstruction"]:["major","degree","track"]));
 for(const o of s.offerings){
  add("offering",o.id,groupData(o,s,education));
  for(const x of o.sessions)add("session",x.id,sessionData(x,o,education));
 }
 for(const e of s.externalDeliveries??[])add("external",e.id,externalData(e,education));
 if(education)for(const d of s.demand)add("demand",d.course,{name:text(d.name),theory100:number(d.theory100),practical100:number(d.practical100),requested:number(d.requested),mode:text(d.mode)??"groups",requestedStudents:number(d.requestedStudents),knownSeats:number(d.knownSeats),unknownSeatGroups:number(d.unknownSeatGroups),notes:text(d.details?.notes),capacity:number(d.details?.capacity)});
 return out;
}
function compareRegistrationSnapshots(before,after){
 const target=scope(after),baseline=before==null?null:scope(before);
 if(baseline&&!same(baseline,target))fail("Cross-scope or cross-audience comparison refused");
 const old=before==null?new Map():entities(before),next=entities(after),changes=[];
 const all=[...new Set([...old.keys(),...next.keys()])].sort();
 for(const key of all){
  const a=old.get(key),b=next.get(key);
  if(a&&b&&same(a.value,b.value))continue;
  const entity=b??a,previous=a?.value??null,current=b?.value??null;
  const changedFields=a&&b?Object.keys({...previous,...current}).filter(k=>!same(previous[k],current[k])):[];
  const type=!a?"added":!b?"removed":entity.kind==="session"&&changedFields.some(k=>["day","startMinute","endMinute"].includes(k))?"moved":"changed";
  changes.push({kind:entity.kind,id:entity.id,type,changedFields,before:previous,after:current});
 }
 return {schema:"registration-delta-v1",audience:after.audience,space:after.space,term:after.term,file:after.file,baselineRevision:before?.revision??null,targetRevision:after.revision,changes};
}
// Report-only labels derived from the same authorized delta. Keep deleted
// entities out of the active schedule; the appendix carries old/new details.
const CHANGE_LABELS={added:"اضافه شده",removed:"حذف شده",moved:"جابه‌جا شده",changed:"تغییر کرده"};
const KIND_LABELS={header:"سربرگ",offering:"گروه",session:"جلسه",external:"ارائه بیرونی",demand:"نیازسنجی"};
const FIELD_LABELS={groupNumber:"شماره گروه",participants:"درس‌های مرتبط",physicalCapacity:"ظرفیت فیزیکی",responsibleDepartment:"گروه مسئول",notes:"توضیحات",examDate:"تاریخ امتحان",examTime:"ساعت امتحان",registrationCodeSeries:"سری کد",registrationInstruction:"دستور اجرایی",equivalents:"معادل‌ها",components:"اجزای آموزشی",offering:"شناسه گروه",component:"جزء آموزشی",day:"روز",startMinute:"شروع",endMinute:"پایان",instructor:"استاد",room:"کلاس",courses:"درس‌ها",coverageUnknown:"پوشش نامشخص",teachingSegments:"بخش‌های تدریس",teachingMinutes:"دقایق تدریس",givenName:"نام",familyName:"نام خانوادگی",major:"رشته",degree:"مقطع",track:"گرایش",programCode:"کد رشته",headName:"مدیر گروه",requested:"تقاضای گروه",requestedStudents:"تقاضای نفر",knownSeats:"سهم معلوم",unknownSeatGroups:"گروه با سهم نامعلوم",mode:"نوع تقاضا",capacity:"ظرفیت",name:"نام درس",theory100:"واحد نظری",practical100:"واحد عملی",status:"وضعیت",direction:"جهت",reportedInstructor:"استاد گزارش‌شده",sourceDepartment:"گروه مبدأ",requestedSeats:"ظرفیت درخواستی",reservedSeats:"ظرفیت رزرو",seats:"سهم ظرفیت",kind:"نوع",code:"کد درس",programLabel:"رشته",cohortLabel:"ورودی",activeDraftSessions:"جلسات فعال",type:"نوع معادل",course:"شناسه درس",file:"شناسه پرونده",id:"شناسه"};
const DAYS_FA=["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"];
const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
function reportValue(key,value,education){
 if(value==null)return "نامشخص";
 if(key==="day"&&Number.isInteger(value))return DAYS_FA[value]??"نامشخص";
 if(["startMinute","endMinute"].includes(key)&&Number.isInteger(value))return clock(value);
 if(["theory100","practical100"].includes(key)&&typeof value==="number")return String(value/100);
 if(typeof value==="boolean")return value?"بله":"خیر";
 if(Array.isArray(value))return value.length?value.map(x=>reportValue("",x,education)).join(" / "):"—";
 if(typeof value==="object")return Object.entries(value).filter(([k])=>education||!["file","course","id","offering","component"].includes(k)).map(([k,v])=>(FIELD_LABELS[k]??k)+": "+reportValue(k,v,education)).join("، ")||"—";
 return String(value);
}
function reportSide(v,keys,education){
 if(v===null)return "—";
 return keys.filter(k=>education||!["offering","component","id","file","course"].includes(k)).map(k=>(FIELD_LABELS[k]??k)+": "+reportValue(k,v[k],education)).join("؛ ")||"—";
}
function registrationReportChanges(before,after,baselineSeq){
 if(!integer(baselineSeq))fail("Explicit historical baseline required");
 const delta=compareRegistrationSnapshots(before,after),education=delta.audience==="education";
 if(delta.changes.length>3000)fail("Change appendix exceeds row limit");
 const notices=[],tags=[];let total=0;
 for(const x of delta.changes){
  const v=x.after??x.before,keys=x.changedFields.length?x.changedFields:Object.keys(v);
  const title=v.name??(v.courses??v.participants??[]).map(p=>p.name).filter(Boolean).join(" / ");
  const label=CHANGE_LABELS[x.type];
  const subject=KIND_LABELS[x.kind]+(title?" · "+title:"")+(v.groupNumber?" · گروه "+v.groupNumber:"")+(education?" · شناسه "+x.id:"");
  const notice=label+" | "+subject+"\nقبل: "+reportSide(x.before,keys,education)+"\nبعد: "+reportSide(x.after,keys,education);
  total+=notice.length;
  if(notice.length>32000||total>1000000)fail("Change appendix exceeds text limit");
  notices.push({type:x.type,text:notice});
  if(x.after&&["offering","session","external"].includes(x.kind))tags.push({kind:x.kind,id:x.id,type:x.type,label});
 }
 return {audience:delta.audience,baselineSeq,notices,tags,...(before==null?{baselineFileAbsent:true}:{})};
}
module.exports={registrationRounds,nextRegistrationRound,compareRegistrationSnapshots,registrationReportChanges};
