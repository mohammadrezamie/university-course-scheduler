/* Pure adapter for the authenticated scoped-report-v1 projection. No session or network handling. */
"use strict";
const {exportEducationFiles}=require("./education-report");
const {exportStudentFiles}=require("./export-files");
const {scopedPrintWorkbook,scopedStudentWorkbook}=require("./scoped-print-workbook");
const DAYS=["Saturday","Sunday","Monday","Tuesday","Wednesday","Thursday","Friday"],LABELS=["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"];
const text=v=>typeof v==="string"?v:"";
const validInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const credits=p=>{if(!validInt(p.theory100,0,1000000)||!validInt(p.practical100,0,1000000))throw Error("Invalid exact credits");return {theory:p.theory100/100,practical:p.practical100/100};};
const creditLabel=p=>{const c=credits(p);return [c.theory?c.theory+" نظری":"",c.practical?c.practical+" عملی":""].filter(Boolean).join(" / ")||"۰";};
const key=p=>JSON.stringify([p.file,p.course]);
function validate(s,audience){
 if(s?.schema!=="scoped-report-v1"||s.audience!==audience||s.publicationAllowed!==false||!validInt(s.revision,1,Number.MAX_SAFE_INTEGER)||!validInt(s.termRevision,1,Number.MAX_SAFE_INTEGER)||!validInt(s.fileRevision,1,Number.MAX_SAFE_INTEGER)||!Array.isArray(s.offerings)||s.offerings.length>1000||!Array.isArray(s.demand)||s.demand.length>3000)throw Error("Invalid scoped report");
 let ids=new Set(),sessionIds=new Set(),parts=0,sessions=0;
 for(const o of s.offerings){
  if(typeof o.id!=="string"||ids.has(o.id)||!Array.isArray(o.participants)||!o.participants.length||!Array.isArray(o.sessions))throw Error("Invalid offering");
  ids.add(o.id);parts+=o.participants.length;sessions+=o.sessions.length;
  const keys=new Set();for(const p of o.participants){if(typeof p.file!=="string"||typeof p.course!=="string"||keys.has(key(p))||(audience==="student"&&p.file!==s.file))throw Error("Invalid participation");keys.add(key(p));credits(p);}
  for(const x of o.sessions){if(typeof x.id!=="string"||sessionIds.has(x.id)||!validInt(x.day,0,6)||!validInt(x.startMinute,0,1439)||!validInt(x.endMinute,x.startMinute+1,1440)||!Array.isArray(x.courses)||!x.courses.length||!x.courses.every(p=>keys.has(key(p)))||new Set(x.courses.map(key)).size!==x.courses.length)throw Error("Invalid session");sessionIds.add(x.id);}
 }
 if(parts>3000||sessions>3000||(audience==="student"&&s.demand.length))throw Error("Scoped report exceeds limits");
 // Mirror the external projection's 1000-record limit and interval/capacity
 // invariants. Reject malformed projections before creating any report rows.
 const external=s.externalDeliveries===undefined?[]:s.externalDeliveries;
 if(!Array.isArray(external)||external.length>1000)throw Error("Invalid external delivery collection");
 const externalIds=new Set();
 for(const e of external){
  if(!e||typeof e.id!=="string"||!e.id||externalIds.has(e.id)||sessionIds.has("external:"+e.id)||typeof e.course!=="string"||!e.course||typeof e.name!=="string"||
     !["pending","confirmed"].includes(e.status)||!["inbound","outbound"].includes(e.direction)||e.resourceBooking!==false)throw Error("Invalid external delivery");
  externalIds.add(e.id);credits(e);
  const absent=e.day==null&&e.startMinute==null&&e.endMinute==null;
  const timed=validInt(e.day,0,6)&&validInt(e.startMinute,0,1439)&&validInt(e.endMinute,e.startMinute+1,1440);
  if(!absent&&!timed)throw Error("Invalid external interval");
  if(audience==="student"&&(e.direction!=="outbound"||e.status!=="confirmed"||!timed))throw Error("Invalid reported external interval");
  if(audience==="education"){
   const requested=e.requestedSeats,reserved=e.reservedSeats;
   if((requested!=null&&!validInt(requested,0,1000000))||(reserved!=null&&!validInt(reserved,0,1000000))||
      (reserved!=null&&e.status!=="confirmed")||(requested!=null&&reserved!=null&&reserved>requested))throw Error("Invalid external capacity");
  }
 }
}
function teachingSegments(x){
 if(x.teachingSegments==null)return [];
 if(!Array.isArray(x.teachingSegments)||x.teachingSegments.length<1||x.teachingSegments.length>20)throw Error("Invalid teaching segments");
 let at=x.startMinute,total=0;const segments=x.teachingSegments.map(s=>{if(!validInt(s.startMinute,at,x.endMinute-1)||!validInt(s.endMinute,s.startMinute+1,x.endMinute)||!["theory","practical"].includes(s.kind))throw Error("Invalid teaching segment");at=s.endMinute;total+=s.endMinute-s.startMinute;return [clock(s.startMinute),clock(s.endMinute)];});
 if(x.teachingSegments[0].startMinute!==x.startMinute||at!==x.endMinute||total!==x.teachingMinutes)throw Error("Invalid teaching totals");return segments;
}
function reportChanges(s){
 const c=s.registrationChanges;if(c===undefined)return null;
 if(!s.registrationEdition||(c.baselineFileAbsent!==undefined&&c.baselineFileAbsent!==true)||c.audience!==s.audience||!validInt(c.baselineSeq,1,s.registrationEdition.seq-1)||!Array.isArray(c.notices)||c.notices.length>3000||!Array.isArray(c.tags)||c.tags.length>3000)throw Error("Invalid change report");
 if(c.notices.some(n=>!["added","removed","changed","moved"].includes(n.type)||typeof n.text!=="string"||n.text.length>32000)||c.notices.reduce((n,x)=>n+x.text.length,0)>1000000||c.tags.some(t=>!["offering","session","external"].includes(t.kind)||typeof t.id!=="string"||!["added","changed","moved"].includes(t.type)||t.label!==({added:"اضافه شده",changed:"تغییر کرده",moved:"جابه‌جا شده"}[t.type])))throw Error("Invalid change labels");
 return c;
}
function tagText(c,kind,id){
 return c?.tags.find(t=>t.kind===kind&&t.id===id)?.label??"";
}
function stamp(s){
 const e=s.registrationEdition;let history="";
 if(e!==undefined){
  if(!validInt(e.seq,1,Number.MAX_SAFE_INTEGER)||!validInt(e.edition,1,Number.MAX_SAFE_INTEGER)||!["main","supplementary","addDrop"].includes(e.phase)||typeof e.roundLabel!=="string"||!e.roundLabel.trim()||e.roundLabel.length>120)throw Error("Invalid historical edition");
  const changes=reportChanges(s);
  history=" · نسخه داخلی تاریخی "+e.seq+(e.finalized===true?" · نهایی‌شده داخلی":"")+" · "+({main:"انتخاب واحد اصلی",supplementary:"تکمیلی",addDrop:"حذف و اضافه"}[e.phase])+" · "+e.roundLabel+" · ویرایش "+e.edition+" · انتشار رسمی نشده"+(changes?" · مبنای مقایسه: نسخه "+changes.baselineSeq+(changes.baselineFileAbsent?" (این پرونده در مبنا وجود ندارد)":""):"");
 }
 return text(s.termLabel)+" · "+text(s.fileLabel)+" · نسخه "+s.revision+"/"+s.termRevision+"/"+s.fileRevision+(s.archived?" · بایگانی":"")+history;
}
function educationModel(s){
 validate(s,"education");const changes=reportChanges(s);
 const rows=[],counts=new Map();let physical=0;
 const push=r=>{physical+=r.offerings.reduce((n,x)=>n+Math.max(1,x.equivalents.length),0);if(physical>3000)throw Error("Report exceeds row limit");rows.push({...r,number:rows.length+1});};
 for(const o of s.offerings){
  const mains=o.participants.filter(p=>p.kind==="main");if(mains.length!==1)throw Error("Missing main participation");const main=mains[0];
  const eq=o.participants.filter(p=>p.kind==="equivalent");if(eq.length+1!==o.participants.length||eq.length>100)throw Error("Invalid equivalents");
  for(const p of o.participants)if(p.file===s.file)counts.set(p.course,(counts.get(p.course)||0)+1);
  const series=text(o.details?.registrationCodeSeries??s.header?.registrationCodeSeries),instruction=text(o.details?.registrationInstruction??s.header?.registrationInstruction);
  const tags=[tagText(changes,"offering",o.id),...o.sessions.map(x=>tagText(changes,"session",x.id))].filter(Boolean);
  const notes=[...new Set(tags),series&&"سری / پیشوند کد ثبت: "+series,instruction&&"دستور اجرایی آموزش: "+instruction,"پیش‌نویس؛ شناسه گروه "+o.id.slice(0,12),"ظرفیت‌ها را به ازای جلسات یا معادل‌ها جمع نکنید.",...eq.map(p=>"واحد معادل "+text(p.name)+": "+creditLabel(p)),text(o.groupNumber)&&"شماره گروه: "+text(o.groupNumber),text(o.details?.notes),text(o.responsibleDepartment),...o.participants.map(p=>text(p.sourceDepartment))].filter(Boolean);
  if(!Array.isArray(o.components))throw Error("Invalid components");
  const missing=o.components.filter(c=>c.activeDraftSessions===0).length;if(missing)notes.push("اجزای بدون جلسه: "+missing);if(!o.components.length)notes.push("پوشش اجزای آموزشی نامشخص");
  const entries=o.sessions.length?o.sessions:[null];if(entries.length>100)throw Error("Too many sessions per group");
  if(o.physicalCapacity!=null&&!validInt(o.physicalCapacity,0,1000000))throw Error("Invalid physical capacity");
  const firstRowNote=Object.hasOwn(o,"physicalCapacity")?
   "ظرفیت فیزیکی گروه: "+(o.physicalCapacity==null?"نامشخص":o.physicalCapacity):"";
  push({id:o.id,notes:notes.join("؛ "),firstRowNote,course:text(main.name),credits:credits(main),offerings:entries.map((x,sessionIndex)=>{
   const linked=x?o.participants.filter(p=>x.courses.some(c=>key(c)===key(p))).map(p=>text(p.name)).join(" / "):"";
   // Do not infer surname, program code, exam dates, teaching minutes or official group numbering.
   return {givenName:x?(x.details?.givenName??(!x.details?.familyName?text(x.instructor):"")):"",familyName:text(x?.details?.familyName),mainCapacity:sessionIndex===0?(main.seats??null):null,examDate:text(o.details?.examDate),examTime:text(o.details?.examTime),day:x?LABELS[x.day]:"",time:x?clock(x.startMinute)+" – "+clock(x.endMinute)+(linked?" | "+linked:"")+(x.coverageUnknown?" (پوشش نامشخص)":"")+(x.teachingSegments?" | تدریس: "+teachingSegments(x).map(a=>a.join("–")).join(" / "):""):"",equivalents:eq.map(p=>{const d=o.details?.equivalents?.find(e=>key(e)===key(p));return {title:text(p.name),type:text(d?.type),programCode:text(d?.programCode),capacity:sessionIndex===0?(p.seats??null):null};}),pending:true};
  })});
 }
 for(const e of s.externalDeliveries||[]){
  if(!["pending","confirmed"].includes(e.status)||!["inbound","outbound"].includes(e.direction)||e.resourceBooking!==false)throw Error("Invalid external delivery");
  const note=[tagText(changes,"external",e.id),"هماهنگی بیرونی؛ "+(e.direction==="inbound"?"درخواست ورودی":"درخواست خروجی"),e.status==="confirmed"?"تأیید گزارش‌شده":"در انتظار",text(e.sourceDepartment),text(e.responsibleDepartment),e.requestedSeats==null?"تقاضا نامشخص":"درخواست "+e.requestedSeats,e.reservedSeats==null?"رزرو نامشخص":"رزرو گزارش‌شده "+e.reservedSeats,"بدون تخصیص محلی"].filter(Boolean).join("؛ ");
  push({id:"external:"+e.id,notes:note,course:text(e.name),credits:credits(e),offerings:[{givenName:text(e.reportedInstructor),familyName:"",mainCapacity:null,examDate:"",examTime:"",day:e.day==null?"":LABELS[e.day],time:e.startMinute==null?"":clock(e.startMinute)+" – "+clock(e.endMinute),equivalents:[],pending:true}]});
 }
 const demandIds=new Set();for(const d of s.demand){
  if(typeof d.course!=="string"||demandIds.has(d.course)||d.requested!==null&&!validInt(d.requested,0,1000000))throw Error("Invalid demand");demandIds.add(d.course);credits(d);
  if(d.mode==="students"){if(d.requested!==null||d.requestedStudents!==null&&!validInt(d.requestedStudents,0,1000000)||!validInt(d.knownSeats,0,3000000000)||!validInt(d.unknownSeatGroups,0,1000))throw Error("Invalid student demand");const remaining=d.requestedStudents==null||d.unknownSeatGroups?null:Math.max(0,d.requestedStudents-d.knownSeats);push({id:"headcount:"+d.course,notes:["نیازسنجی نفرمحور؛ این ردیف گروه درخواستی نیست","تعداد دانشجو: "+(d.requestedStudents??"نامشخص"),"سهم ظرفیت معلوم: "+d.knownSeats,"گروه با سهم نامشخص: "+d.unknownSeatGroups,"نیاز باقی‌مانده: "+(remaining??"نامشخص"),text(d.details?.notes)].filter(Boolean).join("؛ "),course:text(d.name),credits:credits(d),offerings:[{givenName:"",familyName:"",mainCapacity:null,examDate:"",examTime:"",day:"",time:"",equivalents:[],pending:true}]});continue;}
  const assigned=counts.get(d.course)||0,n=d.requested===null?1:Math.max(0,d.requested-assigned);
  if(n>3000-physical)throw Error("Report exceeds row limit");
  for(let i=0;i<n;i++)push({id:"pending:"+d.course+":"+i,notes:[d.requested===null?"تقاضا نامشخص؛ این ردیف نشانگر است، نه یک گروه درخواستی":"گروه درخواستی تخصیص‌نیافته",text(d.details?.notes)].filter(Boolean).join("؛ "),course:text(d.name),credits:credits(d),offerings:[{givenName:"",familyName:"",mainCapacity:d.requested===null?null:(d.details?.capacity??null),examDate:"",examTime:"",day:"",time:"",equivalents:[],pending:true}]});
 }
 return {metadata:{term:stamp(s),major:text(s.header?.major),degree:text(s.header?.degree),track:text(s.header?.track),programCode:text(s.header?.programCode),headName:text(s.header?.headName),version:String(s.revision),status:s.registrationEdition?.finalized===true?"نهایی‌شده داخلی؛ ارسال تأیید نشده":"پیش‌نویس"},rows,...(changes?{registrationChanges:changes}:{})};
}
function studentModel(s){
 validate(s,"student");const changes=reportChanges(s),items=[];
 const groups=s.offerings.slice().sort((a,b)=>a.id.localeCompare(b.id));
 for(const [index,o] of groups.entries())for(const x of o.sessions){
  const linked=o.participants.filter(p=>x.courses.some(c=>key(c)===key(p)));
  const title=linked.map(p=>text(p.name)+" ("+creditLabel(p)+")").join(" / ")+(x.coverageUnknown?" — پوشش نامشخص":"");
  const c=linked.length===1?credits(linked[0]):{theory:null,practical:null};
  const tag=tagText(changes,"session",x.id)||tagText(changes,"offering",o.id);
  items.push({id:x.id,course:tag?"["+tag+"] "+title:title,instructor:text(x.instructor),group:text(o.groupNumber)||String(index+1),groupProvisional:!text(o.groupNumber),day:x.day,start:clock(x.startMinute),end:clock(x.endMinute),startMinute:x.startMinute,endMinute:x.endMinute,theoryCredits:c.theory,practicalCredits:c.practical,room:text(x.room),segments:teachingSegments(x),aliases:linked.filter(p=>p.cohortLabel).map(p=>({name:text(p.name),curriculum:text(p.cohortLabel),entryFrom:"",entryThrough:""})),provisional:true});
 }
 for(const e of s.externalDeliveries||[]){
  if(e.direction!=="outbound"||e.status!=="confirmed"||e.resourceBooking!==false||!validInt(e.day,0,6)||!validInt(e.startMinute,0,1439)||!validInt(e.endMinute,e.startMinute+1,1440))throw Error("Invalid reported external interval");
  const c=credits(e);items.push({id:"external:"+e.id,course:(tagText(changes,"external",e.id)?"["+tagText(changes,"external",e.id)+"] ":"")+text(e.name)+" — زمان گزارش‌شده بیرونی (بدون رزرو محلی)",instructor:text(e.reportedInstructor),group:text(e.groupNumber),groupProvisional:!text(e.groupNumber),day:e.day,start:clock(e.startMinute),end:clock(e.endMinute),startMinute:e.startMinute,endMinute:e.endMinute,theoryCredits:c.theory,practicalCredits:c.practical,room:"",segments:[],aliases:[],provisional:true});
 }
 const start=Math.min(480,...items.map(x=>x.startMinute)),end=Math.max(1110,...items.map(x=>x.endMinute));
 const days=DAYS.map((day,d)=>{const classes=items.filter(x=>x.day===d).sort((a,b)=>a.startMinute-b.startMinute||b.endMinute-a.endMinute||a.id.localeCompare(b.id));let cluster=[],ends=[],max=-1,lanes=1;
  const flush=()=>{for(const x of cluster)x.clusterLanes=ends.length;lanes=Math.max(lanes,ends.length);cluster=[];ends=[];max=-1;};
  for(const x of classes){if(cluster.length&&x.startMinute>=max)flush();let lane=ends.findIndex(t=>t<=x.startMinute);if(lane<0)lane=ends.length;ends[lane]=x.endMinute;max=Math.max(max,x.endMinute);x.lane=lane;x.offset=x.startMinute-start;x.duration=x.endMinute-x.startMinute;cluster.push(x);}flush();return {day,label:LABELS[d],lanes,classes};
 });
 return {term:stamp(s),scope:[text(s.header?.major),text(s.header?.degree),text(s.header?.track)].filter(Boolean).join(" · "),status:s.registrationEdition?.finalized===true?"نهایی‌شده داخلی؛ ارسال تأیید نشده":"پیش‌نویس",start,end,days,...(changes?{registrationChanges:changes}:{})};
}
module.exports={educationModel,studentModel,educationFiles:s=>{const model=educationModel(s);return exportEducationFiles(model,(meta,rows,widths,name)=>scopedPrintWorkbook(meta,rows,widths,name,model.registrationChanges));},studentFiles:s=>{const model=studentModel(s);return exportStudentFiles(model,(meta,rows,widths,name)=>scopedStudentWorkbook([...meta,["رشته / مقطع / گرایش",model.scope]],rows,widths,name,model.registrationChanges));}};
