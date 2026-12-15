/* Standalone synthetic in-memory pilot. Never use as a live backend. */
function createSyntheticPilotApi(deps,{termId="T-DEMO",termName="ترم ساختگی",seed=true,restore=null}={}){
 const {intakeSchema,createIntakeModel,parseWorkspace,createScheduler,createAssignmentService,createProposalService,stableJson,generateProposals,createQualityModel,parseQualitySheets,createQualityIntake,summarizeQuality,buildStudentTimetable,renderStudentTimetable,exportStudentFiles}=deps;
 const term=termId,opts={demo:true},actor={id:deps.actorId||"synthetic-admin"},copy=x=>JSON.parse(JSON.stringify(x));
 let seq=0,clock=()=>Date.now(),audit=[];
 const tabs={"ترم‌ها":[["شناسه ترم","عنوان ترم","شناسه قوانین","وضعیت"],[term,termName,"P","آزمایشی"]],"قوانین":[["شناسه قوانین","عنوان قاعده","مقدار","وضعیت"],...Object.entries({"شروع روز":"08:00","پایان روز":"18:30","شروع وقفه":"12:10","پایان وقفه":"12:40","تدریس نظری به ازای واحد":50,"تدریس عملی به ازای واحد":100}).map(([k,v])=>["P",k,v,"تأیید آزمایشی"])],"بازه‌های کلاس":[["شناسه قوانین","شناسه بازه","نوع درس","واحد نظری","واحد عملی","شروع اشغال","پایان اشغال","دقیقه تدریس","وضعیت"],...[
 ["S1","08:00","10:30"],["S2","10:30","13:30"],["S3","13:30","16:00"],["S4","16:00","18:30"]].map(([s,a,b])=>["P",s,"نظری",3,0,a,b,150,"نمونه اولیه"])],"بخش‌های تدریس":[["شناسه قوانین","شناسه بازه","شماره بخش","شروع","پایان"],["P","S1",1,"08:00","10:30"],["P","S2",1,"10:30","12:10"],["P","S2",2,"12:40","13:30"],["P","S3",1,"13:30","16:00"],["P","S4",1,"16:00","18:30"]],"کلاس‌ها و منابع":[["شناسه منبع","عنوان","نوع","ظرفیت","وضعیت"]],"تخصیص‌ها":[["شناسه کلاس","شناسه ترم","شناسه درس","شناسه استاد","روز","شناسه بازه","شناسه منبع","وضعیت","قفل","نسخه","شماره گروه"]]};
 for(const schema of Object.values(intakeSchema()))tabs[schema.tab]=[[...(schema.term?["شناسه ترم"]:schema.profile?["شناسه قوانین"]:[]),...schema.fields.map(f=>f[0]),...(schema.derived||[])]];
 let data=tabs;
 const intake=createIntakeModel({parse:parseWorkspace,engine:createScheduler});
 let cached=null;const invalidate=()=>{cached=null};const read=()=>cached||(cached=intake.describe(data,term,opts));
 const revise=()=>stableJson(data);
 const assertTerm=t=>{if(t!==term)throw Error("ترم آزمایشی نامعتبر است.")};
 const add=(table,values)=>{data=intake.apply(data,term,opts,{table,values,row:null}).tabs;invalidate();};
 if(seed){
 add("courses",["C01","101","ریاضی ۱ (نمونه)","3","0"]);
 add("courses",["C02","102","مدارهای الکتریکی ۱ (نمونه)","3","0"]);
 add("courses",["C03","103","درس عمومی (نمونه)","2","0"]);
 add("instructors",["I01","استاد فرضی الف","هیئت علمی","گروه نمونه","","خیر"]);
 add("instructors",["I02","استاد فرضی ب","مدعو","گروه نمونه","","خیر"]);
 add("instructors",["I03","استاد فرضی ج","نامشخص","گروه دیگر","","بله"]);
 for(const [i,c] of [["I01","C01"],["I01","C02"],["I02","C02"],["I03","C03"]])add("eligibility",[i,c,"تأیید آزمایشی",""]);
 for(const row of [["I01","دوشنبه","15:00","18:30"],["I02","دوشنبه","08:00","18:30"],["I03","شنبه","08:00","13:30"]])add("availability",[...row,"تأیید آزمایشی"]);
 for(const row of [["C01","3"],["C02","4"],["C03","2"]])add("demand",row);
 add("aliases",["C02","مدار الکتریکی ۱ (نمونه)","چارت قدیم","تأیید آزمایشی","","1402"]);
 }
 add("timing",["1","","","",""]);add("timing",["2","","","",""]);
 const week={Saturday:"شنبه",Sunday:"یکشنبه",Monday:"دوشنبه",Tuesday:"سه‌شنبه",Wednesday:"چهارشنبه",Thursday:"پنجشنبه",Friday:"جمعه"},states={draft:"پیش‌نویس",approved:"تأییدشده",cancelled:"لغوشده"};
 function row(s){return [s.id,term,s.course,s.instructor,week[s.day],s.slot,s.room||"",states[s.state],s.locked?"بله":"خیر",s.revision,s.group||""]}
 function persist(before,next,event){if(before)data["تخصیص‌ها"][before.row-1]=row(next);else data["تخصیص‌ها"].push(row(next));audit.push(copy(event));invalidate()}
 const authorization=(a,t)=>a.id===actor.id&&t===term;
 const assignment=createAssignmentService({repository:{transaction(t,fn){assertTerm(t);return fn({read:()=>read().workspace,commit({before,next,audit:event}){persist(before,next,event)}})}},engine:createScheduler,authorize:authorization,makeId:()=>`SEC${++seq}`,now:()=>new Date(clock()).toISOString()});
 // Synthetic quality evidence only. These values are not operational scores.
 const criterionNames=["وضوح و کیفیت تدریس","تسلط علمی","نظم و آمادگی","عدالت در ارزیابی","پاسخ‌گویی","تجربه یادگیری"];
 const criteria=[30,25,15,15,5,10].map((weight,i)=>({id:"K"+(i+1),weight,min:0,max:100,minSamples:5}));
 let qualityTabs={"معیارهای پیشنهادی":[["شناسه معیار","عنوان معیار","وزن","حداقل پاسخ","وضعیت"],...criteria.map((c,i)=>[c.id,criterionNames[i],c.weight,c.minSamples,"پیشنهادی"])],"ارزیابی تجمیعی":[["شناسه استاد","شناسه ترم","شناسه درس","شناسه معیار","میانگین","تعداد پاسخ","منبع","وضعیت اطمینان"],...(seed?[["I01","C01",85],["I02","C02",72]]:[]).flatMap(([instructor,course,mean])=>criteria.map(c=>[instructor,"PAST-DEMO",course,c.id,mean,10,"DEMO","تأیید آزمایشی"]))]};
 const qualityPolicy={enabled:true,demo:true,terms:["PAST-DEMO"],sources:["DEMO"],scales:Object.fromEntries(criteria.map(c=>[c.id,{min:c.min,max:c.max}])),allowEstimates:true};
 const qualityIntake=createQualityIntake({parse:parseQualitySheets,createModel:createQualityModel});
 if(restore){
  const validTables=(incoming,template)=>{
   if(!incoming||typeof incoming!=="object"||Array.isArray(incoming)||Object.keys(incoming).sort().join("|")!==Object.keys(template).sort().join("|"))throw Error("ساختار جدول پشتیبان نامعتبر است.");
   for(const [name,rows] of Object.entries(incoming)){
    const header=template[name][0];
    if(!Array.isArray(rows)||rows.length<1||rows.length>20000||JSON.stringify(rows[0])!==JSON.stringify(header)||rows.some(r=>!Array.isArray(r)||r.length!==header.length||r.some(v=>v!==null&&typeof v!=="string"&&!(typeof v==="number"&&Number.isFinite(v)))))throw Error("جدول پشتیبان نامعتبر: "+name);
   }
  };
  validTables(restore.data,tabs);validTables(restore.qualityTabs,qualityTabs);
  if(!Number.isSafeInteger(restore.seq)||restore.seq<0||!Array.isArray(restore.audit)||restore.audit.length>100000)throw Error("سوابق پشتیبان نامعتبر است.");
  data=copy(restore.data);qualityTabs=copy(restore.qualityTabs);seq=restore.seq;audit=copy(restore.audit);invalidate();
  const w=read().workspace;
  if(data["ترم‌ها"][1][1]!==termName||w.sections.some(x=>/^SEC\d+$/.test(x.id)&&Number(x.id.slice(3))>seq))throw Error("شناسه‌های پشتیبان نامعتبرند.");
  qualityIntake.describe(qualityTabs,qualityPolicy,w);
 }
 const quality=()=>parseQualitySheets(qualityTabs,qualityPolicy,createQualityModel);
 const qualityStamp=()=>stableJson(qualityTabs);
 const qualityRevision=()=>stableJson({qualityTabs,workspace:read().workspace});
 // Signer is deliberately noncryptographic and confined to standalone in-memory demo.
 const proposal=createProposalService({repository:{transaction(t,fn){assertTerm(t);return fn({read:()=>({workspace:read().workspace,qualityStamp:qualityStamp()}),commitAll({sections,events}){data["تخصیص‌ها"].push(...sections.map(row));audit.push(...copy(events));invalidate()}})}},engine:createScheduler,authorize:authorization,sign:x=>"demo:"+x,verify:(x,s)=>s==="demo:"+x,digest:x=>x,makeId:()=>`SEC${++seq}`,now:clock});
 return {
 exportState:()=>copy({data,qualityTabs,seq,audit}),
 schedulerPilotTerms:()=>[term],
 schedulerSession(t){assertTerm(t);return {role:"admin"}},
 schedulerHistory(t){assertTerm(t);return {events:audit.slice(-100).reverse().map(e=>({time:e.timestamp,actor:e.actor,action:e.action,record:String(e.id),before:JSON.stringify(e.before),after:JSON.stringify(e.after),source:e.source||"برنامه‌ریزی"})),limitPerSource:100}},
 schedulerAccessRead(t){assertTerm(t);return {demoOnly:true,users:[{email:"manager@example.invalid",role:"admin",editable:false},{email:"representative@example.invalid",role:"member",editable:false},{email:"viewer@example.invalid",role:"member",editable:false}]}},
 schedulerIntakeRead(t){assertTerm(t);return {...copy(read()),revision:revise()}},
 schedulerIntakeSave(t,cmd){assertTerm(t);if(cmd.revision!==revise())throw Error("اطلاعات تغییر کرده است.");const change=intake.apply(data,term,opts,cmd);data=change.tabs;invalidate();audit.push({timestamp:new Date(clock()).toISOString(),actor:actor.id,action:"ویرایش ورودی",id:change.tab+":"+change.row,before:change.before,after:change.after});return {ok:true}},
 schedulerCustomSlotSave(t,cmd){
  assertTerm(t);
  const keys=["theoryCredits","practicalCredits","start","end","breakStart","breakEnd","revision"];
  if(!cmd||typeof cmd!=="object"||Array.isArray(cmd)||Object.keys(cmd).some(k=>!keys.includes(k)))throw Error("درخواست بازه نامعتبر است.");
  if(cmd.revision!==revise())throw Error("اطلاعات تغییر کرده است.");
  const {theoryCredits:a,practicalCredits:b,start,end}=cmd;
  const time=x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  if(!Number.isSafeInteger(a)||a<0||a>20||!Number.isSafeInteger(b)||b<0||b>20||(b===0&&a<4)||!time(start)||!time(end)||start>=end)throw Error("واحد یا ساعت بازه اختصاصی نامعتبر است؛ بازه نظری اختصاصی فقط برای ۴ واحد و بیشتر مجاز است.");
  const bs=cmd.breakStart??"",be=cmd.breakEnd??"";
  if((bs||be)&&(!time(bs)||!time(be)||!(start<bs&&bs<be&&be<end)))throw Error("هر دو ساعت وقفه باید داخل بازه و به ترتیب باشند.");
  const segments=bs?[[start,bs],[be,end]]:[[start,end]],w=read().workspace;
  const rule=k=>String(data["قوانین"].find(r=>r[0]===w.profile.id&&r[1]===k)?.[2]??"");
  if(!time(rule("شروع روز"))||!time(rule("پایان روز"))||start<rule("شروع روز")||end>rule("پایان روز"))throw Error("بازه خارج از ساعات روز تعریف‌شده است.");
  const id="M_"+[a,b,start,end,bs,be].map(x=>String(x).replace(/:/g,"")).join("_");
  if(w.profile.slots.some(s=>s.id===id||s.theoryCredits===a&&s.practicalCredits===b&&s.start===start&&s.end===end&&JSON.stringify(s.segments)===JSON.stringify(segments)))throw Error("این بازه قبلاً ثبت شده است.");
  if(data["بازه‌های کلاس"].length>=105||audit.length>=100000)throw Error("سقف بازه یا تاریخچه تکمیل است.");
  const candidate=copy(data),minutes=a*w.profile.theoryMinutesPerCredit+b*w.profile.practicalMinutesPerCredit;
  candidate["بازه‌های کلاس"].push([w.profile.id,id,b===0?"نظری":a?"ترکیبی":"عملی",a,b,start,end,minutes,"پیشنهادی"]);
  for(const [index,[from,to]] of segments.entries())candidate["بخش‌های تدریس"].push([w.profile.id,id,index+1,from,to]);
  const checked=intake.describe(candidate,term,opts),slot=checked.workspace.profile.slots.find(s=>s.id===id);
  if(!slot||slot.provisional!==true)throw Error("بازه موقت معتبر نیست.");
  // Append-only: historical slots and allocations never change. The existing engine checks
  // exact teaching minutes, day boundaries, breaks and all referenced section integrity.
  data=candidate;invalidate();audit.push({timestamp:new Date(clock()).toISOString(),actor:actor.id,action:b===0?"ثبت بازه نظری اختصاصی":"ثبت بازه عملی یا ترکیبی",id,before:null,after:copy(slot)});
  return {ok:true,id};
 },
 schedulerCommand(cmd){assertTerm(cmd.term);return assignment.execute(actor,cmd)},
 schedulerRead(t,c){assertTerm(t);return {candidates:createScheduler(read().workspace).candidates(c)}},
 schedulerPropose(t){assertTerm(t);const w=read().workspace,r=generateProposals(w,{engine:createScheduler,quality:quality(),summarize:summarizeQuality});return {...r,proposals:r.proposals.map(p=>({...p,ticket:p.additions.length?proposal.issue(actor,w,qualityStamp(),p.additions):null}))}},
 schedulerAcceptProposal(ticket){return proposal.accept(actor,ticket)},
 schedulerQualityEntryRead(t){assertTerm(t);const q=qualityIntake.describe(qualityTabs,qualityPolicy,read().workspace);return {enabled:true,revision:qualityRevision(),criteria:q.criteria,terms:q.terms,sources:q.sources,records:q.records}},
 schedulerQualityEntrySave(t,cmd){assertTerm(t);if(cmd.revision!==qualityRevision())throw Error("اطلاعات ارزیابی تغییر کرده است.");const change=qualityIntake.apply(qualityTabs,qualityPolicy,read().workspace,cmd);qualityTabs=change.tabs;audit.push({timestamp:new Date(clock()).toISOString(),actor:actor.id,action:"ویرایش ارزیابی",id:change.row,before:change.before,after:change.after,source:"ارزیابی"});return {ok:true}},
 schedulerQualityOverview(t){assertTerm(t);const q=quality();return {enabled:true,instructors:read().workspace.instructors.map(i=>({...i,overall:q.overall(i.id),courses:i.eligible.map(course=>({course,...q.estimate(i.id,course)}))}))}},
 schedulerStudentExportFile(t,format,confirmedOnly=false){assertTerm(t);if(!["xlsx","svg"].includes(format))throw Error("نوع فایل نامعتبر است.");const files=exportStudentFiles(buildStudentTimetable(read().workspace,{confirmedOnly}));if(format==="svg")return {mime:"image/svg+xml",text:files.svg()};return {mime:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",bytes:Array.from(files.xlsx())}},
 schedulerStudentExport(t,confirmedOnly=false){assertTerm(t);return renderStudentTimetable(buildStudentTimetable(read().workspace,{confirmedOnly}))}
 };
}

/* In-memory multi-term demo only. Isolated stores preserve the current live pilot guard. */
// Report-only fields are separate from scheduling inputs. Never infer equivalences or split names.
function normalizeEducationDetails(value){
 const plain=x=>x&&typeof x==="object"&&!Array.isArray(x);
 const text=(x,max=240)=>{if(x==null)return "";if(typeof x!=="string"||x.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x))throw Error("متن گزارش نامعتبر است.");return x.trim();};
 const cap=x=>{if(x===null||x==="")return null;if(!Number.isSafeInteger(x)||x<0||x>100000)throw Error("ظرفیت نامعتبر است.");return x;};
 if(!plain(value)||Object.keys(value).some(k=>!["notes","givenName","familyName","mainCapacity","examDate","examTime","equivalents"].includes(k)))throw Error("جزئیات گزارش نامعتبر است.");
 const result={notes:text(value.notes,2000),givenName:text(value.givenName),familyName:text(value.familyName),mainCapacity:cap(value.mainCapacity??null),examDate:text(value.examDate,40),examTime:text(value.examTime,20)};
 if(result.examTime&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(result.examTime))throw Error("ساعت امتحان نامعتبر است.");
 if(Object.hasOwn(value,"equivalents")){
  if(!Array.isArray(value.equivalents)||value.equivalents.length>30)throw Error("تعداد معادل نامعتبر است.");
  result.equivalents=value.equivalents.map(e=>{
   if(!plain(e)||Object.keys(e).some(k=>!["title","type","programCode","capacity"].includes(k)))throw Error("معادل نامعتبر است.");
   const title=text(e.title);if(!title)throw Error("عنوان درس معادل ضروری است.");
   return {title,type:text(e.type),programCode:text(e.programCode),capacity:cap(e.capacity??null)};
  });
 }
 return result;
}

function normalizePendingEducation(value){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!["notes","mainCapacity"].includes(k)))throw Error("جزئیات ردیف تخصیص‌نیافته نامعتبر است.");
 const d=normalizeEducationDetails(value);return {notes:d.notes,mainCapacity:d.mainCapacity};
}
function normalizeEducationHeader(value){
 const keys=["major","degree","track","programCode","headName","version"];
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))throw Error("سربرگ گزارش نامعتبر است.");
 return Object.fromEntries(keys.map(k=>{
  const v=Object.hasOwn(value,k)?value[k]:"";
  if(typeof v!=="string"||v.length>120||/[\u0000-\u001f\u007f]/.test(v))throw Error("متن سربرگ گزارش نامعتبر است.");
  return [k,v.trim()];
 }));
}

function createMultiTermDemoApi(deps,backup=null,{initialTermName=null}={}){
 const clone=x=>JSON.parse(JSON.stringify(x));
 if(backup&&(!backup.registry||!Array.isArray(backup.registry.terms)||!Array.isArray(backup.registry.programs)||!Array.isArray(backup.registry.links)||!Array.isArray(backup.stores)||!Array.isArray(backup.events)||!Number.isSafeInteger(backup.seq)||backup.seq<0||backup.events.length>100000))throw Error("پشتیبان نامعتبر است.");
 const registry=deps.createAcademicRegistry(),stores=new Map(),events=[],education=new Map(),educationHeaders=new Map(),pendingEducation=new Map();let seq=0;
 const actor=deps.actorId||"synthetic-admin",now=()=>new Date().toISOString();
 function apply(cmd){const e=registry.apply(cmd,actor,now());events.push(e);return e}
 if(backup&&initialTermName!==null)throw Error("Cannot initialize an existing workspace.");
 if(!backup){
  if(initialTermName===null){
   apply({action:"createTerm",id:"T-DEMO",name:"ترم ساختگی"});
   stores.set("T-DEMO",createSyntheticPilotApi(deps));
  }else{
   if(typeof initialTermName!=="string"||!initialTermName.trim())throw Error("عنوان ترم ضروری است.");
   const id="T-"+(++seq),e=apply({action:"createTerm",id,name:initialTermName});
   stores.set(id,createSyntheticPilotApi(deps,{termId:id,termName:e.after.name,seed:false}));
  }
 }else{
  const {terms,programs,links}=backup.registry;
  if(terms.length<1||terms.length>20||programs.length>2000||links.length>20000||backup.stores.length!==terms.length||!terms.some(t=>t.archived===false))throw Error("محدوده پشتیبان نامعتبر است.");
  for(const t of terms){
   if(typeof t.archived!=="boolean"||typeof t.name!=="string"||(!/^T-\d+$/.test(t.id)&&t.id!=="T-DEMO")||(/^T-\d+$/.test(t.id)&&Number(t.id.slice(2))>backup.seq))throw Error("ترم پشتیبان نامعتبر است.");
   apply({action:"createTerm",id:t.id,name:t.name});
   const matches=backup.stores.filter(x=>x.term===t.id);
   if(matches.length!==1||!matches[0].state)throw Error("اطلاعات ترم در پشتیبان ناقص است.");
   stores.set(t.id,createSyntheticPilotApi(deps,{termId:t.id,termName:t.name,seed:false,restore:matches[0].state}));
  }
  for(const p of programs){if(!/^P-\d+$/.test(p.id)||Number(p.id.slice(2))>backup.seq)throw Error("شناسه رشته نامعتبر است.");apply({action:"createProgram",term:p.term,id:p.id,major:p.major,degree:p.degree,track:p.track});}
  const keys=new Set();for(const l of links){const k=JSON.stringify([l.term,l.section]);if(keys.has(k)||!stores.get(l.term)?.schedulerIntakeRead(l.term).workspace.sections.some(s=>s.id===l.section))throw Error("پیوند کلاس نامعتبر است.");keys.add(k);apply({action:"setSectionPrograms",term:l.term,section:l.section,programs:l.programs});}
  for(const t of terms)if(t.archived)apply({action:"archiveTerm",term:t.id});
  seq=backup.seq;events.length=0;for(const e of clone(backup.events))events.push(e);
  if(Object.hasOwn(backup,"education")){
   if(!Array.isArray(backup.education)||backup.education.length>20000)throw Error("جزئیات پشتیبان نامعتبر است.");
   for(const e of backup.education){
    if(!e||typeof e.term!=="string"||typeof e.section!=="string"||typeof e.course!=="string"||typeof e.instructor!=="string"||!stores.has(e.term))throw Error("ارجاع گزارش نامعتبر است.");
    const w=stores.get(e.term).schedulerIntakeRead(e.term).workspace;
    if(!w.sections.some(x=>x.id===e.section))throw Error("کلاس گزارش پیدا نشد.");
    const key=JSON.stringify([e.term,e.section]);if(education.has(key))throw Error("جزئیات تکراری گزارش.");
    education.set(key,{term:e.term,section:e.section,course:e.course,instructor:e.instructor,details:normalizeEducationDetails(e.details)});
   }
  }
  if(Object.hasOwn(backup,"pendingEducation")){
   if(!Array.isArray(backup.pendingEducation)||backup.pendingEducation.length>20000)throw Error("پشتیبان ردیف‌های تخصیص‌نیافته نامعتبر است.");
   for(const e of backup.pendingEducation){
    if(!e||Object.keys(e).some(k=>!["term","course","theoryCredits","practicalCredits","details"].includes(k))||!stores.has(e.term)||!Number.isSafeInteger(e.theoryCredits)||e.theoryCredits<0||!Number.isSafeInteger(e.practicalCredits)||e.practicalCredits<0||e.theoryCredits+e.practicalCredits===0)throw Error("ارجاع ردیف تخصیص‌نیافته نامعتبر است.");
    if(!stores.get(e.term).schedulerIntakeRead(e.term).workspace.courses.some(c=>c.id===e.course))throw Error("درس ردیف تخصیص‌نیافته پیدا نشد.");
    const key=JSON.stringify([e.term,e.course]);if(pendingEducation.has(key))throw Error("ردیف تخصیص‌نیافته تکراری است.");
    pendingEducation.set(key,{term:e.term,course:e.course,theoryCredits:e.theoryCredits,practicalCredits:e.practicalCredits,details:normalizePendingEducation(e.details)});
   }
  }
  if(Object.hasOwn(backup,"educationHeaders")){
   if(!Array.isArray(backup.educationHeaders)||backup.educationHeaders.length>terms.length)throw Error("سربرگ پشتیبان نامعتبر است.");
   for(const e of backup.educationHeaders){
    if(!e||Object.keys(e).some(k=>!["term","header"].includes(k))||!stores.has(e.term)||educationHeaders.has(e.term))throw Error("ارجاع سربرگ نامعتبر است.");
    educationHeaders.set(e.term,normalizeEducationHeader(e.header));
   }
  }
 }
 function store(t,write=false){const info=registry.term(t);if(write&&info.archived)throw Error("ترم بایگانی شده و فقط خواندنی است.");return stores.get(t)}
 const read=(t)=>store(t).schedulerIntakeRead(t);
 const model=(t,programs,confirmedOnly=false)=>{
  const w=read(t).workspace,sections=registry.filterSections(w,programs);
  const title=registry.term(t).name;
  const scoped=programs==null?"همه رشته‌ها":programs.map(p=>{const x=registry.list(t).programs.find(q=>q.id===p);return p===""?"بدون دسته‌بندی":[x.major,x.degree,x.track].filter(Boolean).join(" – ")}).join("، ");
  // Preserve whole-term group numbers before filtering; compute labels from original full term.
  const full=deps.buildStudentTimetable(w,{confirmedOnly});
  const numbered=new Map(full.days.flatMap(d=>d.classes.map(c=>[c.id,c])));
  const selected=new Set(sections.map(s=>s.id));
  const result=deps.buildStudentTimetable({...w,termLabel:title+" | "+scoped,sections:w.sections.filter(s=>selected.has(s.id))},{confirmedOnly});
  for(const d of result.days)for(const c of d.classes){const n=numbered.get(c.id);if(n){c.group=n.group;c.groupProvisional=n.groupProvisional}}
  return result;
 };
 function educationEntry(t,section){return education.get(JSON.stringify([t,section]));}
 function pendingEntry(t,c){return pendingEducation.get(JSON.stringify([t,c.id]));}
 function pendingMatches(e,c){return !!e&&e.theoryCredits===c.theoryCredits&&e.practicalCredits===c.practicalCredits;}
 function remaining(w,c){return Math.max(0,c.demand-w.sections.filter(s=>s.course===c.id&&(s.state==="draft"||s.state==="approved")).length);}
 function educationDetails(t,w){
  const details=Object.create(null);
  for(const section of w.sections){const entry=educationEntry(t,section.id);if(entry&&entry.course===section.course&&entry.instructor===section.instructor){const d={...entry.details};if(!d.givenName&&!d.familyName){delete d.givenName;delete d.familyName;}details[section.id]=d;}}
  for(const c of w.courses){const entry=pendingEntry(t,c);if(!pendingMatches(entry,c))continue;for(let k=0;k<Math.min(3000,remaining(w,c));k++)details["pending:"+c.id+":"+k]={...entry.details};}
  return details;
 }
 function educationReport(t,metadata){const w=read(t).workspace;return deps.buildEducationReport(w,{...educationHeaders.get(t),...metadata},educationDetails(t,w));}
 const api={
  exportState:()=>clone({registry:registry.list(),stores:[...stores].map(([term,api])=>({term,state:api.exportState()})),events,seq,...(education.size?{education:[...education.values()]}:{}),...(educationHeaders.size?{educationHeaders:[...educationHeaders].map(([term,header])=>({term,header}))}:{}),...(pendingEducation.size?{pendingEducation:[...pendingEducation.values()]}:{})}),
  schedulerPilotTerms:()=>registry.list().terms.map(x=>x.id),
  schedulerAcademicRead:t=>registry.list(t),
  schedulerAcademicSave(t,cmd){
   if(cmd.action==="createTerm"){
    if(stores.size>=20)throw Error("سقف ترم‌های نمونه تکمیل شده است.");
    const id="T-"+(++seq),name=String(cmd.name??"").normalize("NFC").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/\s+/g," ").trim();
    let fresh=createSyntheticPilotApi(deps,{termId:id,termName:name,seed:false});
    if(cmd.copyCatalog===true){
     const prior=store(t).exportState(),snapshot=fresh.exportState();
     for(const tab of ["دروس","استادان","نام‌های جایگزین"])snapshot.data[tab]=clone(prior.data[tab]);
     fresh=createSyntheticPilotApi(deps,{termId:id,termName:name,seed:false,restore:snapshot});
    }
    const e=apply({action:"createTerm",id,name});if(cmd.copyCatalog===true)e.after={...e.after,catalogCopiedFrom:t};
    stores.set(id,fresh);return {ok:true,id};
   }
   store(t,true);
   if(cmd.action==="archiveTerm"&&registry.list().terms.filter(x=>!x.archived).length<=1)throw Error("حداقل یک ترم فعال باقی بماند.");
   if(cmd.action==="createProgram"){apply({...cmd,term:t,id:"P-"+(++seq)});return {ok:true}}
   if(cmd.action==="setSectionPrograms"&&!read(t).workspace.sections.some(s=>s.id===cmd.section&&s.state!=="cancelled"))throw Error("کلاس پیدا نشد.");
   if(!["archiveTerm","setSectionPrograms"].includes(cmd.action))throw Error("عملیات نامعتبر است.");
   apply({...cmd,term:t});return {ok:true};
  },
  schedulerSession:t=>({...store(t).schedulerSession(t),archived:registry.term(t).archived}),
  schedulerCommand:cmd=>store(cmd.term,true).schedulerCommand(cmd),
  schedulerAcceptProposal:ticket=>store(ticket.payload.term,true).schedulerAcceptProposal(ticket),
  schedulerHistory(t){const base=store(t).schedulerHistory(t);return {...base,events:[...base.events,...events.filter(e=>e.term===t).map(e=>({time:e.time,actor:e.actor,action:e.action,record:e.record,before:JSON.stringify(e.before),after:JSON.stringify(e.after),source:"ترم و رشته"}))].sort((a,b)=>b.time.localeCompare(a.time)).slice(0,100)}},
  schedulerIntakeRead(t){return {...read(t),educationHeader:clone(educationHeaders.get(t)||null)};},
  schedulerEducationHeaderSave(t,value){
   store(t,true);
   if(events.length>=100000)throw Error("سقف تاریخچه تکمیل است.");
   const header=normalizeEducationHeader(value),before=educationHeaders.get(t)||null;
   educationHeaders.set(t,header);events.push({term:t,time:now(),actor,action:"ویرایش سربرگ آموزش",record:t,before:clone(before),after:clone(header)});
   return {ok:true};
  },
  schedulerPendingEducationRead(t,courseId){
   const w=read(t).workspace,c=w.courses.find(x=>x.id===courseId);
   if(!c)throw Error("درس پیدا نشد.");
   const e=pendingEntry(t,c),matches=pendingMatches(e,c);
   return clone({details:matches?e.details:null,needsReview:!!e&&!matches,remaining:remaining(w,c),readOnly:registry.term(t).archived||remaining(w,c)===0});
  },
  schedulerPendingEducationSave(t,courseId,value){
   store(t,true);const w=read(t).workspace,c=w.courses.find(x=>x.id===courseId);
   if(!c||!remaining(w,c))throw Error("درس دارای نیاز تخصیص‌نیافته نیست.");
   if(events.length>=100000)throw Error("سقف تاریخچه تکمیل است.");
   const details=normalizePendingEducation(value),key=JSON.stringify([t,courseId]),before=pendingEducation.get(key)||null;
   if(!before&&pendingEducation.size>=20000)throw Error("سقف جزئیات گزارش تکمیل است.");
   const after={term:t,course:courseId,theoryCredits:c.theoryCredits,practicalCredits:c.practicalCredits,details};
   pendingEducation.set(key,after);events.push({term:t,time:now(),actor,action:"ویرایش ردیف تخصیص‌نیافته آموزش",record:courseId,before:clone(before),after:clone(after)});
   return {ok:true};
  },
  schedulerEducationDetailsRead(t,sectionId){
   const w=read(t).workspace,section=w.sections.find(x=>x.id===sectionId&&x.state!=="cancelled");
   if(!section)throw Error("کلاس فعال پیدا نشد.");
   const entry=educationEntry(t,sectionId),matches=entry&&entry.course===section.course&&entry.instructor===section.instructor;
   return clone({details:matches?entry.details:null,needsReview:!!entry&&!matches,readOnly:registry.term(t).archived});
  },
  schedulerEducationDetailsSave(t,sectionId,value){
   store(t,true);
   const section=read(t).workspace.sections.find(x=>x.id===sectionId&&x.state!=="cancelled");
   if(!section)throw Error("کلاس فعال پیدا نشد.");
   if(events.length>=100000)throw Error("سقف تاریخچه تکمیل است.");
   const details=normalizeEducationDetails(value),key=JSON.stringify([t,sectionId]),before=education.get(key)||null;
   const after={term:t,section:sectionId,course:section.course,instructor:section.instructor,details};
   if(!before&&education.size>=20000)throw Error("سقف جزئیات گزارش تکمیل است.");
   education.set(key,after);events.push({term:t,time:now(),actor,action:"ویرایش جزئیات آموزش",record:sectionId,before:clone(before),after:clone(after)});
   return {ok:true};
  },
  schedulerEducationReport(t,metadata={}){return deps.renderEducationReport(educationReport(t,metadata));},
  schedulerEducationReportFile(t,metadata={}){const report=educationReport(t,metadata);return {mime:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",bytes:Array.from(deps.exportEducationFiles(report).xlsx())};},
  schedulerStudentExport(t,confirmedOnly=false,programs=null){return deps.renderStudentTimetable(model(t,programs,confirmedOnly))},
  schedulerStudentExportFile(t,format,confirmedOnly=false,programs=null){if(!["xlsx","svg"].includes(format))throw Error("نوع فایل نامعتبر است.");const files=deps.exportStudentFiles(model(t,programs,confirmedOnly));return format==="svg"?{mime:"image/svg+xml",text:files.svg()}:{mime:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",bytes:Array.from(files.xlsx())}}
 };
 for(const name of ["schedulerAccessRead","schedulerRead","schedulerQualityEntryRead","schedulerQualityOverview"])api[name]=(t,...args)=>store(t)[name](t,...args);
 for(const name of ["schedulerIntakeSave","schedulerCustomSlotSave","schedulerPropose","schedulerQualityEntrySave"])api[name]=(t,...args)=>store(t,true)[name](t,...args);
 return api;
}

if(typeof module!=="undefined"&&module.exports)module.exports={createSyntheticPilotApi,createMultiTermDemoApi};
