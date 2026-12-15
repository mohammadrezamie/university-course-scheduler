/* Optional per-credit rules; incomplete rules are explicitly provisional. */
function buildTheorySlots({credits,start="08:00",end=null,breakStart=null,breakEnd=null,noBreak=false,draftEnd=null,minutesPerCredit=50}){
 const minute=t=>{if(typeof t!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))throw Error("ساعت نامعتبر");return +t.slice(0,2)*60 + +t.slice(3)};
 const fmt=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
 const blank=x=>x==null||x==="";if(!Number.isSafeInteger(credits)||credits<1||!Number.isSafeInteger(minutesPerCredit)||minutesPerCredit<1)throw Error("واحد نامعتبر");
 const first=minute(start),last=blank(end)?(blank(draftEnd)?null:minute(draftEnd)):minute(end);
 const completeBreak=!blank(breakStart)&&!blank(breakEnd);
 if(noBreak&&(!blank(breakStart)||!blank(breakEnd)))throw Error("وقفه و بدون وقفه هم‌زمان");
 const a=completeBreak?minute(breakStart):null,b=completeBreak?minute(breakEnd):null;
 if(completeBreak&&(a<first||b<=a))throw Error("وقفه نامعتبر");
 if(last!==null&&last<=first)throw Error("پایان روز نامعتبر");
 const missing=[...(blank(end)?["پایان مجاز"]:[]),...(!noBreak&&!completeBreak?["وقفه نماز و ناهار"]:[])];
 if(last===null)return {slots:[],missing,provisional:true};
 const slots=[];let cursor=first;
 while(cursor<last){
   if(completeBreak&&cursor>=a&&cursor<b)cursor=b;
   const begin=cursor;let remaining=credits*minutesPerCredit,segments=[];
   if(completeBreak&&cursor<a&&cursor+remaining>a){segments.push([fmt(cursor),fmt(a)]);remaining-=a-cursor;cursor=b;}
   if(cursor+remaining>last)break;
   segments.push([fmt(cursor),fmt(cursor+remaining)]);cursor+=remaining;
   slots.push({id:"T"+credits+"_"+fmt(begin).replace(":",""),theoryCredits:credits,practicalCredits:0,start:fmt(begin),end:fmt(cursor),segments,provisional:missing.length>0,missingRules:missing});
 }
 return {slots,missing,provisional:missing.length>0};
}
if(typeof module!=="undefined"&&module.exports)module.exports={buildTheorySlots};

/* Convert Persian spreadsheet rows into an explicit, single-term engine snapshot. */
function parseWorkspace(tabs,term,options){
  const slotBuilder=typeof buildTheorySlots==="function"?buildTheorySlots:(typeof require==="function"?require("./slot-rules").buildTheorySlots:null);
  const fail=m=>{throw new Error("داده شیت نامعتبر: "+m)};
  const str=v=>String(v??"").trim().replace(/[۰-۹]/g,x=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(x))).replace(/[٠-٩]/g,x=>String("٠١٢٣٤٥٦٧٨٩".indexOf(x)));
  const num=(v,label,optional=false)=>{if(str(v)===""&&optional)return null;if(!/^\d+$/.test(str(v)))fail(label);const n=Number(str(v));if(!Number.isSafeInteger(n))fail(label);return n};
  const clock=v=>{if(typeof v==="number"&&v>=0&&v<1){const n=Math.round(v*1440);if(n>=1440||Math.abs(v*1440-n)>0.001)fail("ساعت");return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0")}const s=str(v);if(!/^\d{1,2}:\d{2}$/.test(s))fail("ساعت "+s);const [h,m]=s.split(":").map(Number);if(h>23||m>59)fail("ساعت "+s);return String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")};
  const dayMap={"شنبه":"Saturday","یکشنبه":"Sunday","دوشنبه":"Monday","سه‌شنبه":"Tuesday","سه شنبه":"Tuesday","چهارشنبه":"Wednesday","پنجشنبه":"Thursday","جمعه":"Friday"};
  const day=v=>{const s=str(v);if(!dayMap[s])fail("روز "+s);return dayMap[s]};
  const kindMap={"نظری":"theory","عملی":"practical","ترکیبی":"mixed"};
  const kind=v=>{if(!kindMap[str(v)])fail("نوع درس یا منبع");return kindMap[str(v)]};
  const statusMap={"پیش‌نویس":"draft","تأییدشده":"approved","لغوشده":"cancelled"};
  const confirmed=v=>str(v)==="تأییدشده"||(options.demo===true&&str(v)==="تأیید آزمایشی");
  const required=(v,label)=>{const s=str(v);if(!s)fail(label);return s};
  const records=(name,headers)=>{
    const rows=tabs[name];if(!Array.isArray(rows)||!Array.isArray(rows[0]))fail("تب "+name);
    const h=rows[0].map(str);if(new Set(h.filter(Boolean)).size!==h.filter(Boolean).length)fail("عنوان تکراری "+name);
    const idx=headers.map(k=>{const j=h.indexOf(k);if(j<0)fail(name+" / "+k);return j});
    return rows.slice(1).map((r,i)=>({r,i:i+2})).filter(({r})=>r.some(v=>str(v)!=="")).map(({r,i})=>Object.assign(Object.fromEntries(headers.map((k,j)=>[k,r[idx[j]]??""])),{row:i}));
  };
  const unique=(rows,key,label)=>{const m=new Map();for(const r of rows){const k=key(r);if(!k||m.has(k))fail("شناسه تکراری یا خالی "+label);m.set(k,r);}return m};
  if(!options||typeof options.demo!=="boolean"||(options.days!=null&&(!Array.isArray(options.days)||!options.days.length)))fail("روزهای کاری و حالت آزمایشی باید مشخص شوند");
  const t=unique(records("ترم‌ها",["شناسه ترم","شناسه قوانین","وضعیت"]),r=>str(r["شناسه ترم"]),"ترم").get(term);
  if(!t)fail("ترم");if(!options.demo&&str(t["وضعیت"])==="آزمایشی")fail("ترم آزمایشی");
  const profileId=required(t["شناسه قوانین"],"قوانین");
  const rules=unique(records("قوانین",["شناسه قوانین","عنوان قاعده","مقدار","وضعیت"]).filter(r=>str(r["شناسه قوانین"])===profileId),r=>str(r["عنوان قاعده"]),"قواعد");
  const missingBaseRules=[];
  const defaults={"شروع روز":"08:00","پایان روز":"18:30","تدریس نظری به ازای واحد":50,"تدریس عملی به ازای واحد":100};
  const rule=k=>{const r=rules.get(k);if(!r||str(r["مقدار"])===""||(!options.demo&&!confirmed(r["وضعیت"]))){missingBaseRules.push(k);return defaults[k];}return r["مقدار"]};
  const profile={id:profileId,days:(options.days||["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"]).map(day),start:clock(rule("شروع روز")),end:clock(rule("پایان روز")),breaks:[],theoryMinutesPerCredit:num(rule("تدریس نظری به ازای واحد"),"دقیقه نظری"),practicalMinutesPerCredit:num(rule("تدریس عملی به ازای واحد"),"دقیقه عملی"),requireRoom:options.requireRoom===true,requireConfirmedRoom:options.requireConfirmedRoom===true,requireKnownCapacity:options.requireKnownCapacity===true};
  const optionalRule=k=>{const r=rules.get(k);return r&&str(r["مقدار"])!==""&&(options.demo||confirmed(r["وضعیت"]))?clock(r["مقدار"]):null};
  const legacyA=optionalRule("شروع وقفه"),legacyB=optionalRule("پایان وقفه");if(legacyA&&legacyB)profile.breaks=[[legacyA,legacyB]];
  const rawCourses=unique(records("دروس",["شناسه درس","نام درس","واحد نظری","واحد عملی","نوع درس"]),r=>str(r["شناسه درس"]),"درس");
  const aliases=[],aliasIndex=new Map();
  if(tabs["نام‌های جایگزین"]){
    for(const r of records("نام‌های جایگزین",["شناسه درس","نام جایگزین","چارت","وضعیت تطبیق"])){
      const course=str(r["شناسه درس"]),alias=required(r["نام جایگزین"],"نام جایگزین"),curriculum=required(r["چارت"],"چارت نام جایگزین"),status=str(r["وضعیت تطبیق"]);
      if(!rawCourses.has(course))fail("درس ناشناخته در نام جایگزین");
      if(!["تأییدشده","تأیید آزمایشی","نیازمند تأیید","ردشده"].includes(status))fail("وضعیت نام جایگزین");
      const approved=confirmed(status);
      const headers=tabs["نام‌های جایگزین"][0].map(str);const source=tabs["نام‌های جایگزین"][r.row-1];const opt=k=>headers.includes(k)?str(source[headers.indexOf(k)]):"";
      aliases.push({course,alias,curriculum,approved,entryFrom:opt("از ورودی"),entryThrough:opt("تا ورودی")});
      if(!approved)continue;
      if(rawCourses.has(alias)&&alias!==course)fail("نام جایگزین با شناسه درس دیگر یکسان است");
      const key=JSON.stringify([alias,curriculum]),prev=aliasIndex.get(key);
      if(prev&&prev!==course)fail("نام جایگزین مبهم در چارت");
      aliasIndex.set(key,course);
    }
  }
  function resolveCourse(value,curriculum=""){
    const ref=required(value,"شناسه درس");
    if(rawCourses.has(ref))return ref;
    if(curriculum){const found=aliasIndex.get(JSON.stringify([ref,curriculum]));if(found)return found;fail("معادل تأییدشده درس در چارت یافت نشد: "+ref);}
    const matches=[...new Set(aliases.filter(a=>a.approved&&a.alias===ref).map(a=>a.course))];
    if(matches.length!==1)fail("نام درس تأیید نشده یا مبهم است: "+ref);
    return matches[0];
  }
  // An optional curriculum column disambiguates confirmed aliases on input tables.
  function courseRecords(name,headers){
    return records(name,tabs[name]?.[0]?.map(str).includes("چارت")?[...headers,"چارت"]:headers).map(r=>({...r,"شناسه درس":resolveCourse(r["شناسه درس"],str(r["چارت"]))}));
  }
  // Duplicate demand after resolution is rejected, not silently summed or discarded.
  const demand=unique(courseRecords("نیازسنجی",["شناسه ترم","شناسه درس","کلاس موردنیاز"]).filter(r=>str(r["شناسه ترم"])===term),r=>str(r["شناسه درس"]),"نیازسنجی (پس از تطبیق نام درس)");
  const courses=[...rawCourses.values()].map(r=>{const id=str(r["شناسه درس"]),theoryCredits=num(r["واحد نظری"],"واحد نظری"),practicalCredits=num(r["واحد عملی"],"واحد عملی");if(kind(r["نوع درس"])!==(theoryCredits&&practicalCredits?"mixed":theoryCredits?"theory":"practical"))fail("نوع درس "+id);return {id,name:str(r["نام درس"]),theoryCredits,practicalCredits,demand:demand.has(id)?num(demand.get(id)["کلاس موردنیاز"],"نیازسنجی"):0}});
  if(tabs["اندازه کلاس"]){const sizes=unique(courseRecords("اندازه کلاس",["شناسه ترم","شناسه درس","تعداد دانشجویان هر کلاس"]).filter(r=>str(r["شناسه ترم"])===term),r=>str(r["شناسه درس"]),"اندازه کلاس");for(const [id,r] of sizes){const c=courses.find(x=>x.id===id);if(!c)fail("درس ناشناخته در اندازه کلاس");c.expectedSize=num(r["تعداد دانشجویان هر کلاس"],"تعداد دانشجویان");if(!c.expectedSize)fail("تعداد دانشجویان");}}
  const courseIds=new Set(courses.map(c=>c.id));for(const k of demand.keys())if(!courseIds.has(k))fail("درس ناشناخته در نیازسنجی");
  const instructors=[...unique(records("استادان",["شناسه استاد","نام نمایشی","نوع همکاری","گروه آموزشی","سقف واحد"]),r=>str(r["شناسه استاد"]),"استاد").values()].map(r=>({id:str(r["شناسه استاد"]),name:str(r["نام نمایشی"]),appointment:str(r["نوع همکاری"]),department:str(r["گروه آموزشی"]),external:tabs["استادان"][0].map(str).includes("دریافتی از گروه دیگر")?str(tabs["استادان"][r.row-1][tabs["استادان"][0].map(str).indexOf("دریافتی از گروه دیگر")])==="بله":false,maxCredits:num(r["سقف واحد"],"سقف واحد",true),eligible:[],availability:[]}));
  for(const i of instructors){if(i.external&&!i.department)fail("گروه مبدأ استاد "+i.id);}
  const inst=new Map(instructors.map(i=>[i.id,i]));
  for(const r of courseRecords("دروس استادان",["شناسه استاد","شناسه درس","وضعیت صلاحیت"])){const i=inst.get(str(r["شناسه استاد"])),c=str(r["شناسه درس"]);if(!i||!courseIds.has(c))fail("ارجاع صلاحیت");if(confirmed(r["وضعیت صلاحیت"])&&!i.eligible.includes(c))i.eligible.push(c)}
  for(const r of records("حضور استادان",["شناسه ترم","شناسه استاد","روز","شروع","پایان","وضعیت"]).filter(r=>str(r["شناسه ترم"])===term)){const i=inst.get(str(r["شناسه استاد"]));if(!i)fail("ارجاع حضور");i.availability.push({day:day(r["روز"]),start:clock(r["شروع"]),end:clock(r["پایان"]),confirmed:confirmed(r["وضعیت"])})}
  const seg=records("بخش‌های تدریس",["شناسه قوانین","شناسه بازه","شماره بخش","شروع","پایان"]).filter(r=>str(r["شناسه قوانین"])===profileId);
  const slotRows=unique(records("بازه‌های کلاس",["شناسه قوانین","شناسه بازه","نوع درس","واحد نظری","واحد عملی","شروع اشغال","پایان اشغال","دقیقه تدریس","وضعیت"]).filter(r=>str(r["شناسه قوانین"])===profileId),r=>str(r["شناسه بازه"]),"بازه");
  for(const r of seg)if(!slotRows.has(str(r["شناسه بازه"])))fail("بخش بدون بازه");
  profile.slots=[...slotRows.values()].filter(r=>options.demo||confirmed(r["وضعیت"])).map(r=>{const id=str(r["شناسه بازه"]),theoryCredits=num(r["واحد نظری"],"واحد بازه"),practicalCredits=num(r["واحد عملی"],"واحد بازه");if(kind(r["نوع درس"])!==(theoryCredits&&practicalCredits?"mixed":theoryCredits?"theory":"practical"))fail("نوع بازه");if(num(r["دقیقه تدریس"],"دقیقه تدریس")!==theoryCredits*profile.theoryMinutesPerCredit+practicalCredits*profile.practicalMinutesPerCredit)fail("دقیقه تدریس");const parts=unique(seg.filter(x=>str(x["شناسه بازه"])===id),x=>String(num(x["شماره بخش"],"شماره بخش")),"بخش تدریس");return {id,theoryCredits,practicalCredits,...(str(r["وضعیت"])==="پیشنهادی"?{provisional:true}:{}),start:clock(r["شروع اشغال"]),end:clock(r["پایان اشغال"]),segments:[...parts.values()].sort((a,b)=>num(a["شماره بخش"],"بخش")-num(b["شماره بخش"],"بخش")).map(x=>[clock(x["شروع"]),clock(x["پایان"])])}});
  if(tabs["قوانین واحدی"]){
    if(!slotBuilder)fail("موتور بازه‌های واحدی موجود نیست");
    const perCredit=unique(records("قوانین واحدی",["شناسه قوانین","واحد نظری","پایان مجاز","شروع وقفه","پایان وقفه","بدون وقفه"]).filter(r=>str(r["شناسه قوانین"])===profileId),r=>String(num(r["واحد نظری"],"واحد نظری")),"قوانین واحدی");
    const optClock=v=>str(v)===""?null:clock(v);
    profile.slots=profile.slots.map(s=>({...s,breaks:s.provisional===true||s.theoryCredits===3&&s.practicalCredits===0?profile.breaks:[],provisional:s.theoryCredits===3&&s.practicalCredits===0?s.provisional===true||profile.breaks.length===0:s.provisional===true||!options.demo}));
    for(const credits of [1,2]){const r=perCredit.get(String(credits))||{},noBreak=str(r["بدون وقفه"]);if(noBreak&&!["بله","خیر"].includes(noBreak))fail("بدون وقفه");const end=optClock(r["پایان مجاز"]),breakStart=optClock(r["شروع وقفه"]),breakEnd=optClock(r["پایان وقفه"]);
      const built=slotBuilder({credits,start:profile.start,end,breakStart,breakEnd,noBreak:noBreak==="بله",draftEnd:profile.end,minutesPerCredit:profile.theoryMinutesPerCredit});
      const explicit=profile.slots.filter(s=>s.theoryCredits===credits&&s.practicalCredits===0);if(explicit.length)fail("برای واحد نظری هم بازه دستی و هم قانون خودکار تعریف شده است");
      profile.slots.push(...built.slots.map(s=>({...s,breaks:breakStart&&breakEnd?[[breakStart,breakEnd]]:[]})));
    }
    profile.end=profile.slots.reduce((end,s)=>s.end>end?s.end:end,profile.end);
  }
  if(missingBaseRules.length||!legacyA||!legacyB){profile.slots=profile.slots.map(s=>({...s,provisional:s.provisional===true||missingBaseRules.length>0||(s.theoryCredits===3&&s.practicalCredits===0&&(!legacyA||!legacyB))}));}
  profile.missingBaseRules=missingBaseRules;
  const rooms=[...unique(records("کلاس‌ها و منابع",["شناسه منبع","عنوان","نوع","ظرفیت","وضعیت"]),r=>str(r["شناسه منبع"]),"منبع").values()].map(r=>({id:str(r["شناسه منبع"]),name:str(r["عنوان"]),types:[kind(r["نوع"])],capacity:num(r["ظرفیت"],"ظرفیت",true),availability:null}));
  if(tabs["حضور منابع"]){const roomMap=new Map(rooms.map(r=>[r.id,r]));for(const r of rooms)r.availability=[];for(const r of records("حضور منابع",["شناسه ترم","شناسه منبع","روز","شروع","پایان","وضعیت"]).filter(r=>str(r["شناسه ترم"])===term)){const room=roomMap.get(str(r["شناسه منبع"]));if(!room)fail("منبع ناشناخته");room.availability.push({day:day(r["روز"]),start:clock(r["شروع"]),end:clock(r["پایان"]),confirmed:confirmed(r["وضعیت"])})}}
  const courseCohorts=[];
  if(tabs["دروس ورودی‌ها"]){if(!tabs["ورودی‌ها"])fail("تب ورودی‌ها");const cohorts=unique(records("ورودی‌ها",["شناسه ورودی"]),r=>str(r["شناسه ورودی"]),"ورودی");const policyMap={"قطعی":"hard","ترجیحی":"soft","بدون محدودیت":"none"};for(const r of courseRecords("دروس ورودی‌ها",["شناسه درس","شناسه ورودی","سیاست تداخل"])){const course=str(r["شناسه درس"]),cohort=str(r["شناسه ورودی"]),label=str(r["سیاست تداخل"]);if(!courseIds.has(course)||!cohorts.has(cohort))fail("ارجاع ورودی");if(!policyMap[label]){if(label==="نیازمند تعیین"||label==="")continue;fail("سیاست تداخل ورودی تأیید نشده است.")}courseCohorts.push({course,cohort,policy:policyMap[label]});}}
  const sectionRows=records("تخصیص‌ها",["شناسه کلاس","شناسه ترم","شناسه درس","شناسه استاد","روز","شناسه بازه","شناسه منبع","وضعیت","قفل","نسخه"]);
  unique(sectionRows,r=>str(r["شناسه کلاس"]),"تخصیص");
  const sections=sectionRows.filter(r=>str(r["شناسه ترم"])===term).map(r=>{const state=statusMap[str(r["وضعیت"])],lock=str(r["قفل"]),revision=num(r["نسخه"],"نسخه");if(!state||!["بله","خیر"].includes(lock)||revision<1)fail("وضعیت یا نسخه تخصیص");return {id:str(r["شناسه کلاس"]),course:str(r["شناسه درس"]),instructor:str(r["شناسه استاد"]),day:day(r["روز"]),slot:str(r["شناسه بازه"]),room:str(r["شناسه منبع"])||null,state,locked:lock==="بله",revision,row:r.row,group:tabs["تخصیص‌ها"][0].map(str).includes("شماره گروه")?str(tabs["تخصیص‌ها"][r.row-1][tabs["تخصیص‌ها"][0].map(str).indexOf("شماره گروه")]):""}});
  return {schemaVersion:"0.2.0",synthetic:options.demo,term,profile,courses,instructors,rooms,courseCohorts,aliases,sections};
}
if(typeof module!=="undefined"&&module.exports)module.exports={parseWorkspace};

/* Portable scheduling core. Pure in-memory snapshot; not a persistence or authorization layer. */
function createScheduler(workspace) {
  "use strict";
  const fa={UNKNOWN_COURSE:"درس شناخته نشده است.",UNKNOWN_INSTRUCTOR:"استاد شناخته نشده است.",UNKNOWN_SLOT:"بازه شناخته نشده است.",INVALID_DAY:"روز برای این الگو مجاز نیست.",SLOT_MISMATCH:"نوع یا واحد درس با بازه سازگار نیست.",NOT_ELIGIBLE:"صلاحیت تدریس این درس تأیید نشده است.",NOT_AVAILABLE:"تمام بازه اشغال در زمان حضور تأییدشده استاد نیست.",INSTRUCTOR_OVERLAP:"استاد در این بازه کلاس دیگری دارد.",ROOM_OVERLAP:"این منبع در بازه موردنظر اشغال است.",UNKNOWN_ROOM:"منبع شناخته نشده است.",ROOM_MISMATCH:"نوع منبع با درس سازگار نیست.",ROOM_UNCONFIRMED:"دسترسی منبع تأیید نشده است.",ROOM_MISSING:"منبع هنوز تعیین نشده است.",WORKLOAD:"سقف واحد استاد رعایت نشده است.",DEMAND_FILLED:"تعداد کلاس‌های موردنیاز تکمیل شده است.",LOCKED:"تخصیص قفل یا تأیید شده است.",INVALID_STATE:"وضعیت تخصیص معتبر نیست.",DUPLICATE_ID:"شناسه تخصیص تکراری است.",NO_SLOT:"هیچ بازه سازگار برای درس تعریف نشده است.",QUALITY_UNKNOWN:"اطلاعات کیفیت هنوز در این موتور بررسی نمی‌شود.",CAPACITY:"ظرفیت منبع از تعداد دانشجویان کمتر است.",CAPACITY_UNKNOWN:"ظرفیت منبع یا تعداد دانشجویان مشخص نیست.",COHORT_OVERLAP:"دو درس با سیاست عدم تداخل برای یک ورودی هم‌زمان هستند.",COHORT_WARNING:"دو درس یک ورودی هم‌زمان هستند.",TIMING_PROVISIONAL:"قواعد ساعت‌بندی این کلاس هنوز کامل نیست؛ زمان پیشنهادی موقت است."};
  const fail=(m)=>{throw new Error("داده نامعتبر: "+m)};
  const minute=(t)=>{if(typeof t!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))fail("ساعت "+t);return Number(t.slice(0,2))*60+Number(t.slice(3));};
  const interval=(a,b)=>{const s=minute(a),e=minute(b);if(e<=s)fail("بازه زمانی");return [s,e];};
  const overlap=(a,b)=>a[0]<b[1]&&b[0]<a[1];
  const positive=(n)=>Number.isInteger(n)&&n>=0;
  const id=(s)=>typeof s==="string"&&s.trim().length>0;
  function index(rows,label){if(!Array.isArray(rows))fail(label);const map=new Map();for(const r of rows){if(!r||!id(r.id)||map.has(r.id))fail(label+"؛ شناسه نامعتبر یا تکراری");map.set(r.id,r);}return map;}
  const w=JSON.parse(JSON.stringify(workspace));
  if(!w||!id(w.term)||!w.profile)fail("ترم و قوانین");
  const p=w.profile;
  if(!positive(p.theoryMinutesPerCredit)||!p.theoryMinutesPerCredit||!positive(p.practicalMinutesPerCredit)||!p.practicalMinutesPerCredit)fail("مدت تدریس");
  if(!Array.isArray(p.days)||!p.days.length||new Set(p.days).size!==p.days.length||p.days.some(d=>!id(d)))fail("روزهای مجاز");
  const daySet=new Set(p.days);
  const bounds=interval(p.start,p.end);
  const breaks=(p.breaks||[]).map(b=>interval(...b));
  if(breaks.some(b=>b[0]<bounds[0]||b[1]>bounds[1]))fail("وقفه خارج از روز");
  const courses=index(w.courses,"دروس"),instructors=index(w.instructors,"استادان"),rooms=index(w.rooms||[],"منابع"),slots=index(p.slots,"بازه‌ها"),sections=index(w.sections||[],"تخصیص‌ها");
  function credits(x){if(!positive(x.theoryCredits)||!positive(x.practicalCredits)||x.theoryCredits+x.practicalCredits===0)fail("واحد درس یا بازه");return x.theoryCredits+x.practicalCredits;}
  function kind(x){return x.theoryCredits&&x.practicalCredits?"mixed":x.theoryCredits?"theory":"practical";}
  const matches=(c,s)=>c.theoryCredits===s.theoryCredits&&c.practicalCredits===s.practicalCredits;
  for(const c of courses.values()){credits(c);if(!positive(c.demand))fail("نیازسنجی");if(c.expectedSize!=null&&(!positive(c.expectedSize)||c.expectedSize===0))fail("تعداد دانشجویان");}
  const cohortRules=new Map();
  for(const entry of w.courseCohorts||[]){if(!courses.has(entry.course)||!id(entry.cohort)||!["hard","soft","none"].includes(entry.policy))fail("سیاست ورودی");const k=JSON.stringify([entry.course,entry.cohort]);if(cohortRules.has(k))fail("سیاست تکراری ورودی");cohortRules.set(k,entry.policy);}
  const cohortIds=[...new Set((w.courseCohorts||[]).map(x=>x.cohort))];
  const timing=new Map();
  for(const s of slots.values()){
    credits(s);const occupied=interval(s.start,s.end);
    if(occupied[0]<bounds[0]||occupied[1]>bounds[1])fail("بازه خارج از ساعات روز");
    if(s.days!==undefined&&(!Array.isArray(s.days)||!s.days.length||s.days.some(d=>!daySet.has(d))))fail("روز بازه");
    if(!Array.isArray(s.segments)||!s.segments.length)fail("بخش تدریس");
    const seg=s.segments.map(x=>interval(...x)).sort((a,b)=>a[0]-b[0]);
    if(seg[0][0]!==occupied[0]||seg[seg.length-1][1]!==occupied[1])fail("مرز بخش‌های تدریس");
    const slotBreaks=s.breaks!==undefined?s.breaks.map(b=>interval(...b)):breaks;
    let total=0;for(let i=0;i<seg.length;i++){const a=seg[i];if(a[0]<occupied[0]||a[1]>occupied[1]||slotBreaks.some(b=>overlap(a,b))||(i&&overlap(seg[i-1],a)))fail("تداخل بخش تدریس یا وقفه");total+=a[1]-a[0];}
    if(total!==s.theoryCredits*p.theoryMinutesPerCredit+s.practicalCredits*p.practicalMinutesPerCredit)fail("مدت تدریس بازه");
    timing.set(s.id,{occupied,teachingMinutes:total,occupiedMinutes:occupied[1]-occupied[0]});
  }
  function availability(rows){if(!Array.isArray(rows))fail("بازه حضور");for(const a of rows){if(!daySet.has(a.day)||typeof a.confirmed!=="boolean")fail("روز یا تأیید حضور");interval(a.start,a.end);}}
  for(const i of instructors.values()){if(!Array.isArray(i.eligible)||i.eligible.some(c=>!courses.has(c)))fail("صلاحیت تدریس");availability(i.availability);if(i.maxCredits!=null&&!positive(i.maxCredits))fail("سقف واحد");}
  for(const r of rooms.values()){if(!Array.isArray(r.types)||!r.types.length||r.types.some(t=>!["theory","practical","mixed"].includes(t)))fail("نوع منبع");if(r.availability!=null)availability(r.availability);if(r.capacity!=null&&!positive(r.capacity))fail("ظرفیت منبع");}
  const active=s=>s.state==="draft"||s.state==="approved";
  for(const s of sections.values()){if(!["draft","approved","cancelled"].includes(s.state)||!courses.has(s.course)||!instructors.has(s.instructor)||!slots.has(s.slot)||!daySet.has(s.day)||!matches(courses.get(s.course),slots.get(s.slot))||(s.room!=null&&!rooms.has(s.room))||(s.locked!=null&&typeof s.locked!=="boolean"))fail("ارجاع یا وضعیت تخصیص "+s.id);}
  // Private immutable snapshot indexes: preserve original section encounter order.
  const activeSections=[...sections.values()].filter(active),byDay=new Map(),byInstructor=new Map(),courseCounts=new Map();
  for(const section of activeSections){
    for(const [map,key] of [[byDay,section.day],[byInstructor,section.instructor]]){
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(section);
    }
    courseCounts.set(section.course,(courseCounts.get(section.course)||0)+1);
  }
  function covered(rows,day,target){
    const spans=rows.filter(a=>a.confirmed===true&&a.day===day).map(a=>interval(a.start,a.end)).sort((a,b)=>a[0]-b[0]);let end=target[0];for(const a of spans){if(a[0]>end)break;if(a[1]>end)end=a[1];if(end>=target[1])return true;}return false;
  }
  const msg=code=>({code,message:fa[code]});
  function demand(courseId,excludeId){const c=courses.get(courseId);if(!c)fail("درس ناشناخته");const excluded=sections.get(excludeId),count=(courseCounts.get(courseId)||0)-(excluded&&active(excluded)&&excluded.course===courseId?1:0);return {required:c.demand,active:count,remaining:Math.max(0,c.demand-count),excess:Math.max(0,count-c.demand)};}
  function validate(candidate,{editId=null,audit=false}={}){
    const errors=[],warnings=[],add=(code)=>errors.push(msg(code)),warn=(code)=>warnings.push(msg(code));
    if(!candidate||typeof candidate!=="object")fail("تخصیص پیشنهادی");
    const c=courses.get(candidate.course),i=instructors.get(candidate.instructor),s=slots.get(candidate.slot),r=rooms.get(candidate.room);
    if(!c)add("UNKNOWN_COURSE");if(!i)add("UNKNOWN_INSTRUCTOR");if(!s)add("UNKNOWN_SLOT");
    if(!daySet.has(candidate.day)||(s&&s.days&&!s.days.includes(candidate.day)))add("INVALID_DAY");
    if(!["draft","approved"].includes(candidate.state||"draft"))add("INVALID_STATE");
    const existing=editId===null?null:sections.get(editId);
    if(editId!==null&&(!existing||candidate.id!==editId))fail("شناسه ویرایش");
    if(!audit&&existing&&(existing.locked||existing.state==="approved"))add("LOCKED");
    if(candidate.id!=null&&sections.has(candidate.id)&&candidate.id!==editId)add("DUPLICATE_ID");
    if(c&&s&&!matches(c,s))add("SLOT_MISMATCH");
    if(s&&s.provisional===true){if(candidate.state==="approved")add("TIMING_PROVISIONAL");else warn("TIMING_PROVISIONAL");}
    if(c&&i&&!i.eligible.includes(c.id))add("NOT_ELIGIBLE");
    if(i&&s&&!covered(i.availability,candidate.day,timing.get(s.id).occupied))add("NOT_AVAILABLE");
    if(candidate.room==null||candidate.room===""){if(p.requireRoom===true)add("ROOM_MISSING");else warn("ROOM_MISSING");}
    else if(!r)add("UNKNOWN_ROOM");
    else {if(c&&!r.types.includes(kind(c)))add("ROOM_MISMATCH");if(s&&(!r.availability||!covered(r.availability,candidate.day,timing.get(s.id).occupied))){if(p.requireConfirmedRoom===true)add("ROOM_UNCONFIRMED");else warn("ROOM_UNCONFIRMED");}}
    if(c&&r){if(c.expectedSize!=null&&r.capacity!=null){if(c.expectedSize>r.capacity)add("CAPACITY");}else if(p.requireKnownCapacity===true)add("CAPACITY_UNKNOWN");else if(c.expectedSize!=null)warn("CAPACITY_UNKNOWN");}else if(c&&p.requireKnownCapacity===true)add("CAPACITY_UNKNOWN");
    if(s){const target=timing.get(s.id).occupied;for(const x of byDay.get(candidate.day)||[]){if(x.id===editId||!overlap(target,timing.get(x.slot).occupied))continue;if(x.instructor===candidate.instructor&&!errors.some(a=>a.code==="INSTRUCTOR_OVERLAP"))add("INSTRUCTOR_OVERLAP");if(r&&x.room===r.id&&!errors.some(a=>a.code==="ROOM_OVERLAP"))add("ROOM_OVERLAP");if(c&&x.course!==c.id){for(const cohort of cohortIds){const a=cohortRules.get(JSON.stringify([c.id,cohort])),b=cohortRules.get(JSON.stringify([x.course,cohort]));if(!a||!b||a==="none"||b==="none")continue;if(a==="hard"||b==="hard"){if(!errors.some(x=>x.code==="COHORT_OVERLAP"))add("COHORT_OVERLAP");}else if(!warnings.some(x=>x.code==="COHORT_WARNING"))warn("COHORT_WARNING");}}}}
    if(c&&i&&i.maxCredits!=null){const used=(byInstructor.get(i.id)||[]).filter(x=>x.id!==editId).reduce((n,x)=>n+credits(courses.get(x.course)),0);if(used+credits(c)>i.maxCredits)add("WORKLOAD");}
    if(c&&demand(c.id,editId).remaining===0)warn("DEMAND_FILLED");
    warn("QUALITY_UNKNOWN");
    return {ok:errors.length===0,errors,warnings};
  }
  function candidates(courseId,{day=null,includeRejected=false}={}){
    if(!courses.has(courseId))fail("درس ناشناخته");if(day!==null&&!daySet.has(day))fail("روز ناشناخته");
    const c=courses.get(courseId),matching=[...slots.values()].filter(s=>matches(c,s)),results=[];
    if(!matching.length)return {results,reasons:[msg("NO_SLOT")]};
    for(const i of instructors.values())for(const d of day===null?p.days:[day])for(const s of matching){
      if(s.days&&!s.days.includes(d))continue;
      const resources=[...rooms.values()].filter(r=>r.types.includes(kind(c))).map(r=>r.id);
      if(!p.requireRoom)resources.push(null);if(!resources.length)resources.push(null);
      for(const room of resources){const candidate={course:courseId,instructor:i.id,day:d,slot:s.id,room,state:"draft"};const result=validate(candidate);if(result.ok||includeRejected)results.push({...candidate,...result});}
    }
    return {results,reasons:[]};
  }
  function audit(){return activeSections.map(s=>({id:s.id,...validate(s,{editId:s.id,audit:true})}));}
  function timetable(){return JSON.parse(JSON.stringify(activeSections.slice().sort((a,b)=>p.days.indexOf(a.day)-p.days.indexOf(b.day)||timing.get(a.slot).occupied[0]-timing.get(b.slot).occupied[0]||a.id.localeCompare(b.id))));}
  return {validate,candidates,audit,timetable,demand,slotTiming:(slotId)=>{if(!timing.has(slotId))fail("بازه ناشناخته");const t=timing.get(slotId);return {...t,occupied:[...t.occupied]};}};
}
if (typeof module !== "undefined" && module.exports) module.exports = { createScheduler };

/* Validated single-term synthetic pilot intake. */
function intakeSchema(){
 return {
 courses:{tab:"دروس",title:"بانک دروس",fields:[["شناسه درس","id"],["کد درس","text"],["نام درس","required"],["واحد نظری","number"],["واحد عملی","number"]],key:[0],derived:["نوع درس"]},
 instructors:{tab:"استادان",title:"استادان",fields:[["شناسه استاد","id"],["نام نمایشی","required"],["نوع همکاری","choice",["هیئت علمی","مدعو","دستیار آموزشی","نامشخص"]],["گروه آموزشی","text"],["سقف واحد","optionalNumber"],["دریافتی از گروه دیگر","choice",["خیر","بله"]]],key:[0]},
 eligibility:{tab:"دروس استادان",title:"دروس قابل تدریس",fields:[["شناسه استاد","instructor"],["شناسه درس","course"],["وضعیت صلاحیت","choice",["تأیید آزمایشی","تأییدشده","نامشخص"]],["اولویت","optionalNumber"]],key:[0,1]},
 availability:{tab:"حضور استادان",title:"زمان حضور",fields:[["شناسه استاد","instructor"],["روز","choice",["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"]],["شروع","time"],["پایان","time"],["وضعیت","choice",["تأیید آزمایشی","تأییدشده","نامشخص"]]],key:[0,1,2,3],term:true},
 demand:{tab:"نیازسنجی",title:"نیازسنجی",fields:[["شناسه درس","course"],["کلاس موردنیاز","number"]],key:[0],term:true},
 aliases:{tab:"نام‌های جایگزین",title:"نام درس در چارت‌های دیگر",fields:[["شناسه درس","course"],["نام جایگزین","required"],["چارت","required"],["وضعیت تطبیق","choice",["تأیید آزمایشی","تأییدشده","نیازمند تأیید","ردشده"]],["از ورودی","text"],["تا ورودی","text"]],key:[0,1,2]},
 timing:{tab:"قوانین واحدی",title:"قواعد زمانی",fields:[["واحد نظری","choice",["1","2"]],["پایان مجاز","optionalTime"],["شروع وقفه","optionalTime"],["پایان وقفه","optionalTime"],["بدون وقفه","choice",["","بله","خیر"]]],key:[0],profile:true}
 };
}
function createIntakeModel({parse,engine}){
 const schemas=intakeSchema(),clone=x=>JSON.parse(JSON.stringify(x));
 const str=x=>String(x??"").trim().replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
 const fail=m=>{throw Error(m)};
 function scope(tabs,term,options){
  if(options?.demo!==true)fail("ویرایش فرم‌ها فعلاً فقط برای پایلوت آزمایشی مجاز است.");
  const termRows=tabs["ترم‌ها"]||[],h=termRows[0]||[],rows=termRows.slice(1).filter(r=>r.some(v=>str(v)!==""));
  if(rows.length!==1||str(rows[0][h.indexOf("شناسه ترم")])!==term||str(rows[0][h.indexOf("وضعیت")])!=="آزمایشی")fail("پایلوت باید فقط یک ترم آزمایشی مستقل داشته باشد.");
  return str(rows[0][h.indexOf("شناسه قوانین")]);
 }
 function describe(tabs,term,options){
  const profile=scope(tabs,term,options),w=parse(tabs,term,options),e=engine(w),tables={};
  for(const [key,s] of Object.entries(schemas)){
   const rows=tabs[s.tab];if(!rows?.length)fail("جدول پیدا نشد: "+s.tab);
   const h=rows[0].map(str),idx=s.fields.map(([label])=>h.indexOf(label));if(idx.some(i=>i<0)||new Set(h.filter(Boolean)).size!==h.filter(Boolean).length)fail("ساختار جدول "+s.tab);
   const scopeIndex=s.term?h.indexOf("شناسه ترم"):s.profile?h.indexOf("شناسه قوانین"):-1;
   if((s.term||s.profile)&&scopeIndex<0)fail("ستون محدوده");
   tables[key]={title:s.title,fields:s.fields,rows:rows.slice(1).map((r,i)=>({r,row:i+2})).filter(({r})=>r.some(v=>str(v)!=="")&&(scopeIndex<0||str(r[scopeIndex])===(s.term?term:profile))).map(({r,row})=>({row,values:idx.map(i=>str(r[i]))}))};
  }
  return {tables,workspace:w,demand:w.courses.map(c=>({id:c.id,...e.demand(c.id)})),audit:e.audit()};
 }
 function apply(tabs,term,options,command){
  const before=describe(tabs,term,options),profile=scope(tabs,term,options),key=command?.table,s=Object.prototype.hasOwnProperty.call(schemas,key)?schemas[key]:null;
  if(!s||!Array.isArray(command.values)||command.values.length!==s.fields.length)fail("درخواست ویرایش نامعتبر است.");
  const vals=command.values.map((raw,i)=>{
    if(!["string","number"].includes(typeof raw)&&raw!==null)fail("مقدار نامعتبر");
    const v=str(raw),[label,type,choices]=s.fields[i];
    if(v.length>250||/[\u0000-\u001f]/.test(v))fail(label+" نامعتبر است.");
    if(["required","course","instructor","id"].includes(type)&&!v)fail(label+" را وارد کنید.");
    if(["course","instructor","id"].includes(type)&&!/^[A-Za-z0-9_-]{1,100}$/.test(v))fail(label+" باید شناسه معتبر باشد.");
    if(type==="choice"&&!choices.includes(v))fail(label+" نامعتبر است.");
    if(["number","optionalNumber"].includes(type)&&!(type==="optionalNumber"&&!v)&&(!/^\d+$/.test(v)||!Number.isSafeInteger(+v)||+v>10000))fail(label+" نامعتبر است.");
    if(["time","optionalTime"].includes(type)&&!(type==="optionalTime"&&!v)&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))fail(label+" نامعتبر است.");
    return v;
  });
  const selected=command.row==null?null:before.tables[key].rows.find(r=>r.row===command.row);
  if(command.row!=null&&!selected)fail("ردیف برای ویرایش پیدا نشد.");
  if(selected&&["courses","instructors","timing"].includes(key)&&selected.values[0]!==vals[0])fail("شناسه اصلی قابل تغییر نیست.");
  const k=x=>JSON.stringify(s.key.map(i=>x[i]));
  if(before.tables[key].rows.some(r=>r.row!==command.row&&k(r.values)===k(vals)))fail("این رکورد قبلاً ثبت شده است.");
  if(key==="courses"&&+vals[3]+ +vals[4]===0)fail("مجموع واحد درس باید بیشتر از صفر باشد.");
  // Preserve the credit signature of courses referenced by historical sections.
  if(key==="courses"&&selected&&[3,4].some(i=>+selected.values[i]!==+vals[i])&&before.workspace.sections.some(x=>x.course===vals[0]))fail("این درس سابقه تخصیص دارد. برای تعداد یا نوع واحد جدید، درس جدید تعریف کنید تا سوابق حفظ شوند.");
  if(key==="availability"&&vals[3]<=vals[2])fail("پایان حضور باید بعد از شروع باشد.");
  if(key==="instructors"&&vals[5]==="بله"&&!vals[3])fail("گروه مبدأ را وارد کنید.");
  const next=clone(tabs),rows=next[s.tab],header=rows[0].map(str),row=selected?selected.row:rows.length+1,record=selected?(rows[row-1]||[]).slice():Array(header.length).fill("");
  const changes={};const set=(label,v)=>{const i=header.indexOf(label);if(i<0)fail("ستون "+label);record[i]=v;changes[i]=v;};
  s.fields.forEach(([label],i)=>set(label,vals[i]));
  if(s.term)set("شناسه ترم",term);if(s.profile)set("شناسه قوانین",profile);
  if(key==="courses")set("نوع درس",+vals[3]&&+vals[4]?"ترکیبی":+vals[3]?"نظری":"عملی");
  rows[row-1]=record;
  const after=describe(next,term,options);
  const oldErrors=new Set(before.audit.flatMap(x=>x.errors.map(y=>x.id+":"+y.code)));
  if(after.audit.some(x=>x.errors.some(y=>!oldErrors.has(x.id+":"+y.code))))fail("تغییر باعث تداخل یا نامعتبر شدن کلاس موجود می‌شود؛ ابتدا تخصیص مربوط را اصلاح کنید.");
  return {tabs:next,tab:s.tab,row,changes,before:selected?.values??null,after:vals};
 }
 return {describe,apply};
}
if(typeof module!=="undefined"&&module.exports)module.exports={intakeSchema,createIntakeModel};

/* Transactional assignment service; trusted server actor and atomic repository required. */
function createAssignmentService({repository,engine,authorize,makeId,now}) {
  const err=(code,message)=>({ok:false,errors:[{code,message}],warnings:[]});
  const idOk=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
  const fields=(x)=>({course:x.course,instructor:x.instructor,day:x.day,slot:x.slot,room:x.room||null});
  function execute(actor,command){
    if(!actor||!actor.id||!command||!idOk(command.term))return err("BAD_REQUEST","درخواست یا شناسه ترم معتبر نیست.");
    const action=command.action;
    if(!["create","update","cancel","lock","unlock","approve"].includes(action))return err("BAD_ACTION","عملیات نامعتبر است.");
    if(!authorize(actor,command.term,action))return err("FORBIDDEN","برای این عملیات دسترسی ندارید.");
    return repository.transaction(command.term,tx=>{
      // Authorization and snapshot must be checked under the same lock as the write.
      if(!authorize(actor,command.term,action))return err("FORBIDDEN","دسترسی شما تغییر کرده است.");
      const w=tx.read();
      if(w.term!==command.term)throw new Error("ترم داده با درخواست یکسان نیست.");
      const e=engine(w);
      let before=null,next;
      if(action==="create"){
        if(!command.assignment||typeof command.assignment!=="object")return err("BAD_REQUEST","مشخصات کلاس ناقص است.");
        const id=makeId();if(!idOk(id)||w.sections.some(s=>s.id===id))throw new Error("شناسه جدید معتبر نیست.");
        next={...fields(command.assignment),id,state:"draft",locked:false,revision:1};
      }else{
        if(!idOk(command.id))return err("BAD_REQUEST","شناسه کلاس نامعتبر است.");
        before=w.sections.find(s=>s.id===command.id);
        if(!before)return err("NOT_FOUND","کلاس پیدا نشد.");
        if(!Number.isSafeInteger(command.expectedRevision)||command.expectedRevision!==before.revision)return err("STALE_REVISION","کلاس تغییر کرده است؛ اطلاعات را دوباره بارگیری کنید.");
        if(before.state==="cancelled"||before.state==="approved")return err("IMMUTABLE","کلاس لغوشده یا تأییدشده قابل تغییر نیست.");
        if(before.locked&&action!=="unlock")return err("LOCKED","کلاس قفل شده است.");
        if(action==="update"&&(!command.assignment||typeof command.assignment!=="object"))return err("BAD_REQUEST","مشخصات کلاس ناقص است.");
        next={...before,revision:before.revision+1};
        if(action==="update")Object.assign(next,fields(command.assignment));
        if(action==="cancel")next.state="cancelled";
        if(action==="lock")next.locked=true;
        if(action==="unlock")next.locked=false;
        if(action==="approve"){next.state="approved";next.locked=true;}
      }
      let result={ok:true,errors:[],warnings:[]};
      if(["create","update","approve"].includes(action)){
        result=e.validate(next,{editId:before?before.id:null});
        if(!result.ok)return result;
        if(action==="approve"){
          if(w.synthetic===true||w.profile.requireRoom!==true||w.profile.requireConfirmedRoom!==true)return err("POLICY_UNCONFIRMED","تأیید نهایی تا تعیین قوانین و تأیید منابع مجاز نیست.");
          if(result.warnings.some(x=>["ROOM_MISSING","ROOM_UNCONFIRMED","DEMAND_FILLED"].includes(x.code)))return err("APPROVAL_BLOCKED","هشدارهای منابع یا نیازسنجی باید پیش از تأیید رفع شوند.");
        }
      }
      if(next.room!==null&&!idOk(next.room))return err("BAD_REQUEST","شناسه منبع نامعتبر است.");
      for(const k of ["course","instructor","slot","id"])if(!idOk(next[k]))return err("BAD_REQUEST","شناسه تخصیص نامعتبر است.");
      const audit={timestamp:now(),actor:actor.id,action,term:w.term,id:next.id,revision:next.revision,before,after:next};
      // Adapter contract: commit section and audit atomically, or neither.
      tx.commit({before,next,audit});
      return {...result,section:next};
    });
  }
  return {execute};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createAssignmentService};

/* Signed, expiring draft proposals and atomic acceptance contract. */
function stableJson(value){
  if(value===null||typeof value!=="object"){if(typeof value==="number"&&!Number.isFinite(value))throw Error("عدد نامعتبر");if(value===undefined)throw Error("مقدار نامعتبر");return JSON.stringify(value)}
  if(Array.isArray(value))return "["+value.map(stableJson).join(",")+"]";
  return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+stableJson(value[k])).join(",")+"}";
}
function createProposalService({repository,engine,authorize,sign,verify,digest,makeId,now,ttlMs=600000}){
  const error=(code,message)=>({ok:false,errors:[{code,message}],warnings:[]});
  const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
  const fields=x=>({course:x.course,instructor:x.instructor,day:x.day,slot:x.slot,room:x.room??null});
  const fingerprint=(workspace,qualityStamp)=>digest(stableJson({workspace,qualityStamp:qualityStamp??null}));
  function issue(actor,workspace,qualityStamp,additions){
    if(!actor?.id||!authorize(actor,workspace.term,"propose"))throw Error("دسترسی ندارید.");
    if(!Array.isArray(additions)||!additions.length||additions.length>300)throw Error("تعداد تخصیص پیشنهادی نامعتبر است.");
    const payload={version:1,actor:actor.id,term:workspace.term,expiresAt:now()+ttlMs,snapshot:fingerprint(workspace,qualityStamp),additions:additions.map(fields)};
    return {payload,signature:sign(stableJson(payload))};
  }
  function accept(actor,ticket){
    const p=ticket?.payload;
    if(!actor?.id||!p||p.version!==1||!validId(p.term)||p.actor!==actor.id||!Array.isArray(p.additions)||!p.additions.length||p.additions.length>300||typeof ticket.signature!=="string"||!Number.isSafeInteger(p.expiresAt))return error("INVALID_TICKET","پیشنهاد معتبر نیست.");
    if(!authorize(actor,p.term,"acceptProposal"))return error("FORBIDDEN","دسترسی ندارید.");
    try{if(!verify(stableJson(p),ticket.signature))return error("INVALID_TICKET","امضای پیشنهاد معتبر نیست.")}catch{return error("INVALID_TICKET","پیشنهاد معتبر نیست.")}
    if(now()>=p.expiresAt)return error("EXPIRED","اعتبار پیشنهاد پایان یافته است.");
    return repository.transaction(p.term,tx=>{
      if(!authorize(actor,p.term,"acceptProposal"))return error("FORBIDDEN","دسترسی ندارید.");
      if(now()>=p.expiresAt)return error("EXPIRED","اعتبار پیشنهاد پایان یافته است.");
      const {workspace:w,qualityStamp}=tx.read();
      if(w.term!==p.term||fingerprint(w,qualityStamp)!==p.snapshot)return error("STALE_SNAPSHOT","اطلاعات برنامه یا ارزیابی تغییر کرده است؛ پیشنهاد جدید بسازید.");
      const base=engine(w);if(base.audit().some(x=>!x.ok))return error("BASE_CONFLICT","ابتدا تداخل‌های برنامه موجود را رفع کنید.");
      const staged=[],warnings=[],ids=new Set(w.sections.map(s=>s.id));
      for(const row of p.additions){
        if(!row||!["course","instructor","slot"].every(k=>validId(row[k]))||(row.room!==null&&!validId(row.room))||typeof row.day!=="string")return error("INVALID_TICKET","مشخصات تخصیص نامعتبر است.");
        const id=makeId();if(!validId(id)||ids.has(id))throw Error("شناسه تخصیص تکراری است.");
        ids.add(id);
        const e=engine({...w,sections:[...w.sections,...staged]});
        const next={...fields(row),id,state:"draft",locked:false,revision:1};
        const validation=e.validate(next);if(!validation.ok)return validation;
        if(e.demand(next.course).remaining===0)return error("DEMAND_FILLED","تعداد کلاس‌های موردنیاز تکمیل شده است.");
        staged.push(next);warnings.push(...validation.warnings);
      }
      if(engine({...w,sections:[...w.sections,...staged]}).audit().some(x=>!x.ok))return error("FINAL_CONFLICT","برنامه نهایی تداخل دارد.");
      const timestamp=new Date(now()).toISOString();
      const events=staged.map(next=>({timestamp,actor:actor.id,action:"create",term:w.term,id:next.id,revision:1,before:null,after:next}));
      if(!authorize(actor,p.term,"acceptProposal"))return error("FORBIDDEN","دسترسی ندارید.");
      tx.commitAll({sections:staged,events});
      return {ok:true,sections:staged,warnings,errors:[]};
    });
  }
  return {issue,accept,fingerprint};
}
if(typeof module!=="undefined"&&module.exports)module.exports={stableJson,createProposalService};

/* Configurable assessment aggregation, no imputation for missing evidence. */
function createQualityModel({criteria,aggregates,terms,sources,demo=false,approved=false,allowEstimates=false}){
  const fail=m=>{throw Error("تنظیم ارزیابی نامعتبر: "+m)};
  const text=x=>typeof x==="string"&&x.trim()!=="";
  if(!demo&&!approved)fail("معیارها باید تأیید شوند");
  if(!Array.isArray(criteria)||!criteria.length||!Array.isArray(aggregates)||!Array.isArray(terms)||!terms.length||!Array.isArray(sources)||!sources.length||[...terms,...sources].some(x=>!text(x)))fail("معیار، دوره یا منبع");
  const map=new Map();
  for(const c of criteria){if(!text(c.id)||map.has(c.id)||!Number.isFinite(c.weight)||c.weight<0||!Number.isFinite(c.min)||!Number.isFinite(c.max)||c.max<=c.min||!Number.isSafeInteger(c.minSamples)||c.minSamples<1||(!demo&&c.approved!==true))fail("معیار");map.set(c.id,c)}
  const active=criteria.filter(c=>c.weight>0);const total=active.reduce((a,c)=>a+c.weight,0);if(!Number.isFinite(total)||total<=0)fail("وزن");
  const rows=new Map(),key=(...x)=>JSON.stringify(x);
  for(const a of aggregates){
    if(!text(a.instructor)||!text(a.course)||!text(a.term)||!text(a.source)||!map.has(a.criterion)||!Number.isSafeInteger(a.sampleCount)||a.sampleCount<0||!(a.mean===null||Number.isFinite(a.mean))||typeof a.verified!=="boolean")fail("ردیف ارزیابی");
    const c=map.get(a.criterion);if(a.mean!==null&&(a.mean<c.min||a.mean>c.max||a.sampleCount===0))fail("مقدار ارزیابی");
    const k=key(a.instructor,a.course,a.criterion,a.term,a.source);if(rows.has(k))fail("ارزیابی تکراری");rows.set(k,a);
  }
  // Exactly one aggregate per criterion, selected by explicit term/source priority.
  // Never sum sample counts across potentially overlapping surveys.
  function score(instructor,course){
    let sum=0;const details=[],missing=[];
    for(const c of active){
      let chosen=null;outer:for(const term of terms)for(const source of sources){const a=rows.get(key(instructor,course,c.id,term,source));if(a&&a.verified&&a.mean!==null&&a.sampleCount>=c.minSamples){chosen=a;break outer}}
      if(!chosen){missing.push(c.id);continue;}
      const normalized=100*(chosen.mean-c.min)/(c.max-c.min);sum+=normalized*c.weight;
      details.push({criterion:c.id,normalized,weight:c.weight,term:chosen.term,source:chosen.source,sampleCount:chosen.sampleCount});
    }
    return {status:missing.length?"unknown":"known",score:missing.length?null:sum/total,missing,details};
  }
  const coursesByInstructor=new Map();
  for(const a of aggregates){if(!coursesByInstructor.has(a.instructor))coursesByInstructor.set(a.instructor,new Set());coursesByInstructor.get(a.instructor).add(a.course);}
  function overall(instructor){const evaluated=[...(coursesByInstructor.get(instructor)||[])].sort().map(course=>({course,...score(instructor,course)})).filter(x=>x.score!==null);return {score:evaluated.length?evaluated.reduce((n,x)=>n+x.score,0)/evaluated.length:null,evaluatedCourses:evaluated.length,courseIds:evaluated.map(x=>x.course)};}
  function estimate(instructor,course){const direct=score(instructor,course);if(direct.score!==null)return {...direct,status:"measured",directScore:direct.score,evaluatedCourses:overall(instructor).evaluatedCourses};const evidence=overall(instructor);return {status:evidence.score===null?"unknown":"estimated",score:evidence.score,directScore:null,evaluatedCourses:evidence.evaluatedCourses,missing:direct.missing};}
  function effective(instructor,course){const result=estimate(instructor,course);return result.status==="estimated"&&!allowEstimates?{...result,score:null,status:"unknown"}:result;}
  return {score,overall,estimate,effective};
}
function summarizeQuality(sections,quality){
  const groups=new Map();
  for(const s of sections){if(!["draft","approved"].includes(s.state))continue;const g=groups.get(s.course)||{course:s.course,total:0,known:0,estimated:0,sum:0};g.total++;const v=quality?quality.score(s.instructor,s.course):{score:null};if(v.score!==null){if(!Number.isFinite(v.score)||v.score<0||v.score>100)throw Error("امتیاز نامعتبر");g.known++;if(v.status==="estimated")g.estimated++;g.sum+=v.score}groups.set(s.course,g)}
  const courses=[...groups.values()].sort((a,b)=>a.course.localeCompare(b.course)).map(g=>({course:g.course,total:g.total,known:g.known,estimated:g.estimated,measured:g.known-g.estimated,unknown:g.total-g.known,knownMean:g.known?g.sum/g.known:null,mean:g.known===g.total?g.sum/g.known:null}));
  const total=courses.reduce((a,c)=>a+c.total,0),known=courses.reduce((a,c)=>a+c.known,0);
  const complete=total>0&&total===known;
  return {courses,total,known,estimated:courses.reduce((a,c)=>a+c.estimated,0),unknown:total-known,complete,minimum:complete?Math.min(...courses.map(c=>c.mean)):null,mean:complete?courses.reduce((a,c)=>a+c.mean*c.total,0)/total:null,spread:complete?Math.max(...courses.map(c=>c.mean))-Math.min(...courses.map(c=>c.mean)):null};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createQualityModel,summarizeQuality};

/* Private aggregate workbook mapping; no raw survey responses. */
function parseQualitySheets(tabs,policy,createModel){
  const fail=m=>{throw Error("داده ارزیابی نامعتبر: "+m)};
  const str=v=>String(v??"").trim().replace(/[۰-۹]/g,x=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(x))).replace(/[٠-٩]/g,x=>String("٠١٢٣٤٥٦٧٨٩".indexOf(x))).replace(/٫/g,".");
  const number=(v,label,nullable=false)=>{const s=str(v);if(!s&&nullable)return null;if(!/^-?\d+(?:\.\d+)?$/.test(s)||!Number.isFinite(Number(s)))fail(label);return Number(s)};
  function read(name,headers){const rows=tabs[name];if(!Array.isArray(rows)||!Array.isArray(rows[0]))fail(name);const h=rows[0].map(str);const indexes=headers.map(k=>{if(h.filter(x=>x===k).length!==1)fail(k);return h.indexOf(k)});return rows.slice(1).filter(r=>r.some(x=>str(x)!=="")).map(r=>Object.fromEntries(headers.map((k,i)=>[k,r[indexes[i]]??""])))}
  if(!policy||typeof policy.demo!=="boolean"||!policy.scales||(!policy.demo&&policy.approved!==true))fail("سیاست ارزیابی");
  const criteria=read("معیارهای پیشنهادی",["شناسه معیار","وزن","حداقل پاسخ","وضعیت"]).map(r=>{
    const id=str(r["شناسه معیار"]);const scale=Object.prototype.hasOwnProperty.call(policy.scales,id)?policy.scales[id]:null;if(!scale)fail("مقیاس معیار "+id);
    return {id,weight:number(r["وزن"],"وزن"),minSamples:number(r["حداقل پاسخ"],"حداقل پاسخ"),min:scale.min,max:scale.max,approved:str(r["وضعیت"])==="تأییدشده"};
  });
  const aggregates=read("ارزیابی تجمیعی",["شناسه استاد","شناسه ترم","شناسه درس","شناسه معیار","میانگین","تعداد پاسخ","منبع","وضعیت اطمینان"]).map(r=>({instructor:str(r["شناسه استاد"]),term:str(r["شناسه ترم"]),course:str(r["شناسه درس"]),criterion:str(r["شناسه معیار"]),mean:number(r["میانگین"],"میانگین",true),sampleCount:number(r["تعداد پاسخ"],"تعداد پاسخ",true)??0,source:str(r["منبع"]),verified:str(r["وضعیت اطمینان"])==="تأییدشده"||(policy.demo&&str(r["وضعیت اطمینان"])==="تأیید آزمایشی")}));
  return createModel({criteria,aggregates,terms:policy.terms,sources:policy.sources,demo:policy.demo,approved:policy.approved===true,allowEstimates:policy.allowEstimates!==false});
}
if(typeof module!=="undefined"&&module.exports)module.exports={parseQualitySheets};

/* Admin-only synthetic assessment entry model. */
function createQualityIntake({parse,createModel}){
 const tab="ارزیابی تجمیعی",criteriaTab="معیارهای پیشنهادی";
 const headers=["شناسه استاد","شناسه ترم","شناسه درس","شناسه معیار","میانگین","تعداد پاسخ","منبع","وضعیت اطمینان"];
 const str=v=>String(v??"").trim().replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g,".");
 const fail=m=>{throw Error(m)};
 const index=(row,names)=>names.map(k=>{if(row.filter(v=>v===k).length!==1)fail("ستون ارزیابی: "+k);return row.indexOf(k)});
 function describe(tabs,policy,workspace){
  if(workspace?.synthetic!==true||policy?.demo!==true||policy.enabled!==true)fail("ویرایش ارزیابی فقط در پایلوت آزمایشی با سیاست فعال مجاز است.");
  const model=parse(tabs,policy,createModel),rows=tabs[tab],h=rows[0],idx=index(h,headers);
  const c=tabs[criteriaTab],ci=index(c[0],["شناسه معیار","عنوان معیار","وزن","حداقل پاسخ"]);
  const criteria=c.slice(1).filter(r=>r.some(v=>str(v)!=="")).map(r=>({id:str(r[ci[0]]),name:str(r[ci[1]]),weight:str(r[ci[2]]),minSamples:str(r[ci[3]]),...policy.scales[str(r[ci[0]])]}));
  const instructors=new Set(workspace.instructors.map(x=>x.id)),courses=new Set(workspace.courses.map(x=>x.id));
  const records=rows.slice(1).map((r,i)=>({row:i+2,values:idx.map(j=>str(r[j]))})).filter(r=>r.values.some(Boolean)&&instructors.has(r.values[0])&&courses.has(r.values[2])&&policy.terms.includes(r.values[1])&&policy.sources.includes(r.values[6]));
  return {criteria,terms:policy.terms.slice(),sources:policy.sources.slice(),records,model};
 }
 function apply(tabs,policy,workspace,command){
  const before=describe(tabs,policy,workspace);
  if(!Array.isArray(command?.values)||command.values.length!==8||command.values.some(v=>v!==null&&!["string","number"].includes(typeof v)))fail("اطلاعات ارزیابی نامعتبر است.");
  const v=command.values.map(str),[instructor,term,course,criterion,mean,count,source,status]=v;
  if(!workspace.instructors.some(i=>i.id===instructor)||!workspace.courses.some(c=>c.id===course)||!before.terms.includes(term)||!before.sources.includes(source))fail("استاد، درس، ترم یا منبع نامعتبر است.");
  const c=before.criteria.find(c=>c.id===criterion);
  if(!c||!["تأیید آزمایشی","نامشخص"].includes(status))fail("معیار یا وضعیت نامعتبر است.");
  if(mean&&(!/^-?\d+(?:\.\d+)?$/.test(mean)||!Number.isFinite(+mean)||+mean<c.min||+mean>c.max))fail("امتیاز خارج از مقیاس معیار است.");
  if(count&&(!/^\d+$/.test(count)||!Number.isSafeInteger(+count)||+count>1000000))fail("تعداد پاسخ نامعتبر است.");
  if(mean&&(!count||+count<1))fail("برای امتیاز واقعی تعداد پاسخ لازم است.");
  const selected=command.row==null?null:before.records.find(r=>r.row===command.row);
  if(command.row!=null&&!selected)fail("رکورد قابل ویرایش نیست.");
  const key=x=>JSON.stringify([x[0],x[1],x[2],x[3],x[6]]);
  if(selected&&key(selected.values)!==key(v))fail("شناسه‌های ارزیابی موجود قابل تغییر نیستند؛ رکورد جدید بسازید.");
  if(before.records.some(r=>r.row!==command.row&&key(r.values)===key(v)))fail("این ارزیابی قبلاً ثبت شده است.");
  const next=JSON.parse(JSON.stringify(tabs)),rows=next[tab],idx=index(rows[0],headers),row=selected?selected.row:rows.length+1,record=selected?rows[row-1].slice():Array(rows[0].length).fill("");
  const changes={};idx.forEach((col,i)=>{record[col]=v[i];changes[col]=v[i]});rows[row-1]=record;
  describe(next,policy,workspace);return {tabs:next,row,changes,before:selected?.values??null,after:v};
 }
 return {describe,apply};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createQualityIntake};

/* Bounded deterministic beam search. Draft proposals only; no storage side effects. */
function generateProposals(workspace,{engine,quality=null,summarize,beamWidth=20,maxExpansions=10000,maxAdded=100,maxProposals=3}={}){
  const copy=x=>JSON.parse(JSON.stringify(x));
  const fail=m=>{throw Error("تنظیم برنامه‌ریز نامعتبر: "+m)};
  for(const [x,min,max] of [[beamWidth,1,100],[maxExpansions,1,100000],[maxAdded,1,300],[maxProposals,1,20]])if(!Number.isSafeInteger(x)||x<min||x>max)fail("حد جست‌وجو");
  if(typeof engine!=="function"||typeof summarize!=="function")fail("موتور");
  const w=copy(workspace),initial=engine(w),audit=initial.audit();
  if(audit.some(x=>!x.ok))return {status:"blocked",message:"ابتدا تداخل‌های برنامه موجود را رفع کنید.",conflicts:audit.filter(x=>!x.ok),proposals:[],optimal:false};
  const courses=w.courses.slice().sort((a,b)=>a.id.localeCompare(b.id));
  const base=(w.sections||[]).slice(),active=base.filter(s=>s.state==="draft"||s.state==="approved");
  const demandByCourse=new Map(courses.map(c=>[c.id,initial.demand(c.id)]));
  const remaining=new Map(courses.map(c=>[c.id,demandByCourse.get(c.id).remaining]));
  const totalNeed=[...remaining.values()].reduce((a,b)=>a+b,0);
  // Guard the initial candidate enumeration against unbounded Cartesian products.
  const possible=courses.length*w.instructors.length*w.profile.days.length*w.profile.slots.length*((w.rooms||[]).length+1);
  if(possible>250000)return {status:"limited",message:"فضای گزینه‌ها بیش از حد اولیه جست‌وجو است؛ ترم را بخش‌بندی یا محدودیت‌ها را دقیق‌تر کنید.",proposals:[],optimal:false,searchLimited:true};
  const pool=new Map();
  for(const c of courses){if(!remaining.get(c.id))continue;const r=initial.candidates(c.id,{includeRejected:true});pool.set(c.id,{valid:r.results.filter(x=>x.ok),reasons:r.reasons});}
  const keys=s=>JSON.stringify([s.course,s.instructor,s.day,s.slot,s.room??null]);
  // Use quality only if all potentially relevant instructor/course pairs have evidence.
  // This avoids quietly favoring a rated instructor over an unrated one.
  const scoreCache=new Map();
  const rated=s=>{const key=JSON.stringify([s.instructor,s.course]);if(!scoreCache.has(key))scoreCache.set(key,quality?(quality.effective||quality.score)(s.instructor,s.course):{score:null});return scoreCache.get(key)};
  const relevant=[...active,...[...pool.values()].flatMap(x=>x.valid)];
  const qualityApplied=!!quality&&relevant.length>0&&relevant.every(s=>rated(s).score!==null);
  const scoreModel=quality?{score:(instructor,course)=>rated({instructor,course})}:null;
  const signature=xs=>JSON.stringify(xs.map(keys).sort());
  const baseIds=new Set(base.map(s=>s.id));let prefix="PROPOSAL_";while([...baseIds].some(s=>s.startsWith(prefix)))prefix="_"+prefix;
  function metrics(additions,warnings){
    const q=summarize([...base,...additions],scoreModel),counts=new Map();
    for(const a of additions)counts.set(a.course,(counts.get(a.course)||0)+1);
    const coverage=courses.filter(c=>c.demand>0).map(c=>Math.min(1,(demandByCourse.get(c.id).active+(counts.get(c.id)||0))/c.demand));
    return {added:additions.length,minimumCoverage:coverage.length?Math.min(...coverage):1,timingWarnings:warnings.filter(x=>x.code==="TIMING_PROVISIONAL").length,resourceWarnings:warnings.filter(x=>["ROOM_MISSING","ROOM_UNCONFIRMED","CAPACITY_UNKNOWN"].includes(x.code)).length,cohortWarnings:warnings.filter(x=>x.code==="COHORT_WARNING").length,quality:q};
  }
  function rank(a,b){const x=a.metrics,y=b.metrics;
    return y.added-x.added || y.minimumCoverage-x.minimumCoverage || x.timingWarnings-y.timingWarnings || x.resourceWarnings-y.resourceWarnings || x.cohortWarnings-y.cohortWarnings ||
      (qualityApplied?((y.quality.minimum??0)-(x.quality.minimum??0)||(y.quality.mean??0)-(x.quality.mean??0)||(x.quality.spread??0)-(y.quality.spread??0)):0) || a.signature.localeCompare(b.signature);
  }
  function node(additions,warnings){return {additions,warnings,signature:signature(additions),metrics:metrics(additions,warnings)}}
  let beam=[node([],[])],best=beam,expansions=0,truncated=false;
  const depthLimit=Math.min(totalNeed,maxAdded);
  for(let depth=0;depth<depthLimit;depth++){
    // Retain full signatures for first-occurrence deduplication, but only the best beamWidth nodes.
    // Insert after equal-ranked nodes, preserving the stable sort's original encounter order.
    const seen=new Set(),next=[];let budget=false;
    outer:for(const state of beam){
      const e=engine({...w,sections:[...base,...state.additions]});
      // Try scarce courses first but branch across all courses.
      const order=courses.filter(c=>e.demand(c.id).remaining>0).sort((a,b)=>(pool.get(a.id)?.valid.length||0)-(pool.get(b.id)?.valid.length||0)||a.id.localeCompare(b.id));
      for(const c of order)for(const option of pool.get(c.id)?.valid||[]){
        if(expansions>=maxExpansions){budget=true;break outer;}expansions++;
        const candidate={id:prefix+(depth+1),course:option.course,instructor:option.instructor,day:option.day,slot:option.slot,room:option.room,state:"draft",locked:false,revision:1};
        const validation=e.validate(candidate);if(!validation.ok)continue;
        const additions=[...state.additions,candidate],sig=signature(additions);
        if(seen.has(sig))continue;
        seen.add(sig);
        const candidateNode=node(additions,[...state.warnings,...validation.warnings]);
        let lo=0,hi=next.length;
        while(lo<hi){const mid=(lo+hi)>>1;if(rank(candidateNode,next[mid])<0)hi=mid;else lo=mid+1;}
        if(lo<beamWidth){next.splice(lo,0,candidateNode);if(next.length>beamWidth)next.pop();}
      }
    }
    if(!next.length){if(budget)truncated=true;break;}
    if(seen.size>beamWidth)truncated=true;
    beam=next;best=beam;
    if(budget){truncated=true;break;}
  }
  if(totalNeed>maxAdded)truncated=true;
  const proposals=best.slice(0,maxProposals).map((state,i)=>{
    const e=engine({...w,sections:[...base,...state.additions]});
    const errors=e.audit().filter(x=>!x.ok);if(errors.length)throw Error("برنامه پیشنهادی نامعتبر");
    const unmet=courses.map(c=>({course:c.id,...e.demand(c.id)})).filter(c=>c.remaining>0).map(c=>{
      const r=e.candidates(c.course,{includeRejected:true}),counts=new Map();
      for(const x of r.results)for(const reason of x.errors)counts.set(reason.code,{code:reason.code,message:reason.message,count:(counts.get(reason.code)?.count||0)+1});
      const feasible=r.results.filter(x=>x.ok).length;
      return {...c,feasibleCandidates:feasible,reasons:[...r.reasons,...counts.values(),...(feasible?[{code:"SEARCH_LIMIT",message:"گزینه مجاز وجود دارد؛ جست‌وجوی محدود تضمین تکمیل نمی‌دهد."}]:[]),...(!feasible&&!r.reasons.length&&!counts.size?[{code:"NO_CANDIDATES",message:"استاد یا منبع واجد شرایط یافت نشد."}]:[])]};
    });
    return {id:"P"+(i+1),additions:state.additions,existingCount:active.length,metrics:state.metrics,unmet};
  });
  return {status:proposals[0]?.unmet.length?"partial":"complete",proposals,qualityApplied,qualityReason:qualityApplied?"امتیازهای قابل مقایسه در دسترس هستند.":"اطلاعات کامل یا سیاست ارزیابی تأییدشده برای همه گزینه‌های مرتبط در دسترس نیست؛ کیفیت در رتبه‌بندی اعمال نشد.",searchLimited:truncated,expansions,optimal:false};
}
if(typeof module!=="undefined"&&module.exports)module.exports={generateProposals};

/* Student-safe seven-day continuous-time timetable model and HTML export. */
function buildStudentTimetable(workspace,{confirmedOnly=false}={}){
 const days=["Saturday","Sunday","Monday","Tuesday","Wednesday","Thursday","Friday"],labels=["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"];
 const m=t=>{if(typeof t!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))throw Error("ساعت نامعتبر");return +t.slice(0,2)*60 + +t.slice(3)};
 const by=(list,id)=>new Map(list.map(x=>[x[id],x]));
 const courses=by(workspace.courses,"id"),instructors=by(workspace.instructors,"id"),slots=by(workspace.profile.slots,"id"),rooms=by(workspace.rooms||[],"id");
 const items=[];for(const s of workspace.sections||[]){
  if(!["draft","approved"].includes(s.state)||(confirmedOnly&&s.state!=="approved"))continue;
  const c=courses.get(s.course),i=instructors.get(s.instructor),slot=slots.get(s.slot);if(!c||!i||!slot||!days.includes(s.day))throw Error("ارجاع کلاس نامعتبر");
  if(confirmedOnly&&slot.provisional)throw Error("زمان تأیید نشده است.");
  const aliases=(workspace.aliases||[]).filter(a=>a.course===c.id&&a.approved).map(a=>({name:a.alias,curriculum:a.curriculum,entryFrom:a.entryFrom||"",entryThrough:a.entryThrough||""}));
  items.push({id:s.id,course:c.name||c.id,instructor:i.name||i.id,day:s.day,start:slot.start,end:slot.end,segments:slot.segments.map(x=>[...x]),theoryCredits:c.theoryCredits,practicalCredits:c.practicalCredits,room:s.room?rooms.get(s.room)?.name||s.room:"",aliases,provisional:s.state!=="approved"||slot.provisional===true});
 }
 // Stable per-course section numbers, with actual group labels when present.
 const counts=new Map();for(const x of items.slice().sort((a,b)=>a.id.localeCompare(b.id))){const original=workspace.sections.find(s=>s.id===x.id);const k=original.course,n=(counts.get(k)||0)+1;counts.set(k,n);x.group=original.group==null||original.group===""?(confirmedOnly?"":String(n)):String(original.group);x.groupProvisional=!original.group;}
 const start=Math.min(m("08:00"),...items.map(x=>m(x.start))),end=Math.max(m("18:30"),...items.map(x=>m(x.end)));
 const columns=days.map((day,d)=>{const rows=items.filter(x=>x.day===day).sort((a,b)=>m(a.start)-m(b.start)||m(b.end)-m(a.end)||a.id.localeCompare(b.id));let cluster=[],ends=[],maxEnd=-1,peak=1;
  const flush=()=>{for(const x of cluster)x.clusterLanes=ends.length;peak=Math.max(peak,ends.length);cluster=[];ends=[];maxEnd=-1;};
  for(const x of rows){const a=m(x.start),b=m(x.end);if(b<=a)throw Error("بازه نامعتبر");if(cluster.length&&a>=maxEnd)flush();let lane=ends.findIndex(t=>t<=a);if(lane<0)lane=ends.length;ends[lane]=b;maxEnd=Math.max(maxEnd,b);x.lane=lane;x.offset=a-start;x.duration=b-a;cluster.push(x);}flush();
  return {day,label:labels[d],lanes:peak,classes:rows};});
 return {term:String(workspace.termLabel||workspace.term),status:workspace.synthetic||!confirmedOnly||items.some(x=>x.provisional)?"پیش‌نویس":"تأییدشده",start,end,days:columns};
}
function renderStudentTimetable(model){
 const escape=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const fmt=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");const fa=x=>String(x).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[+d]);const time=x=>fa(x);
 const px=2,span=model.end-model.start;
 const alias=a=>escape(a.name)+" ("+escape([a.curriculum,a.entryFrom&&"از ورودی "+a.entryFrom,a.entryThrough&&"تا ورودی "+a.entryThrough].filter(Boolean).join("، "))+")";
 const axis=Array.from({length:Math.floor(span/60)+1},(_,i)=>`<span style="top:${i*60*px}px">${time(fmt(model.start+i*60))}</span>`).join("");
 const nav=model.days.map(d=>`<a href="#day-${escape(d.day)}">${escape(d.label)} <span>${fa(d.classes.length)}</span></a>`).join("");
 const cols=model.days.map(d=>`<section id="day-${escape(d.day)}" aria-label="${escape(d.label)}" class="day" style="--lanes:${d.lanes}"><h2>${escape(d.label)}</h2><div class="track" style="height:${span*px}px">${d.classes.map(c=>`<article class="class${c.provisional?" provisional":""}" style="top:${c.offset*px}px;height:${c.duration*px}px;--cluster-width:min(${100/(c.clusterLanes||d.lanes)}%,calc(2 * var(--lane)));right:calc(${c.lane} * var(--cluster-width));width:var(--cluster-width)"><div class="inner"><div class="clock">${time(c.start)}–${time(c.end)}</div><strong>${escape(c.course)}</strong><small>${escape(c.instructor)} ${c.group?" · "+(c.groupProvisional?"گروه پیشنهادی ":"گروه ")+fa(escape(c.group)):""}</small><small>${fa(c.theoryCredits)} نظری · ${fa(c.practicalCredits)} عملی${c.room?" · "+escape(c.room):""}</small>${c.aliases.map(a=>`<small>${alias(a)}</small>`).join("")}${c.segments.length>1?`<small>وقفه: ${time(c.segments[0][1])}–${time(c.segments[1][0])}</small>`:""}</div></article>`).join("")}</div></section>`).join("");
 return `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>واحدچی | برنامه هفتگی دروس</title><style>
 *{box-sizing:border-box}body{margin:0;padding:24px;background:#f8fafc;color:#17233a;font-family:Tahoma,Arial,sans-serif}header{margin-bottom:20px}h1{font-size:24px;margin:0 0 8px}p{margin:4px 0;color:#526174}.day-nav{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}.day-nav a{border:1px solid #d5dce7;background:white;color:#243b53;padding:9px 13px;border-radius:8px;text-decoration:none;min-height:44px;display:inline-flex;align-items:center;gap:8px}.day-nav a span{color:#526174;font-size:12px}.day-nav a:focus-visible,.scroll:focus-visible{outline:2px solid #2b6f9e;outline-offset:2px}.scroll{scroll-padding-inline-start:64px;overflow-x:auto;border:1px solid #d5dce7;border-radius:12px;background:white}.week{display:flex;width:max-content;min-width:100%;direction:rtl}.axis{width:64px;flex-shrink:0;padding-top:48px;position:sticky;right:0;background:white;z-index:2}.axis div{position:relative}.axis span{position:absolute;right:10px;font-size:12px;color:#526174;transform:translateY(-50%);white-space:nowrap}.day{scroll-margin-inline-start:4px;--lane:174px;width:calc(var(--lane)*var(--lanes));flex-shrink:0;border-left:1px solid #e1e6ee}.day h2{height:48px;margin:0;text-align:center;padding:13px;font-size:17px;background:#f0f3f8}.track{position:relative;background:linear-gradient(to bottom,#fff,#f8fafc)}.class{position:absolute;padding:2px}.inner{height:100%;overflow:auto;border:1px solid #acc6dd;border-radius:8px;background:#e8f2f9;padding:7px;display:flex;flex-direction:column;gap:4px;line-height:1.35}.provisional .inner{border-style:dashed}.clock{font-size:11px;color:#425875;direction:ltr;text-align:right}strong{font-size:13px}small{font-size:11px;overflow-wrap:anywhere}@media(max-width:600px){body{padding:12px}h1{font-size:20px}.day-nav{flex-wrap:nowrap;overflow-x:auto;padding:3px}.day-nav a{white-space:nowrap;flex-shrink:0}}@media print{.day-nav{display:none}body{padding:0;background:white}.scroll{overflow:visible;border:none}.week{min-width:0}.axis{position:static}.day{--lane:145px}.inner{overflow:visible}header{margin-bottom:10px}@page{size:A3 landscape;margin:8mm}}
 </style><header><p style="color:#006963;font-weight:bold">واحدچی · VAHEDCHI</p><h1>برنامه هفتگی دروس</h1><p>${escape(model.term)} · ${escape(model.status)}</p><p>زمان پیوسته؛ کلاس‌های هم‌زمان در کنار یکدیگر نمایش داده می‌شوند.</p></header><nav class="day-nav" aria-label="رفتن به روز هفته">${nav}</nav><main class="scroll" tabindex="0" role="region" aria-label="برنامه پیوسته هفتگی"><div class="week"><div class="axis"><div style="height:${span*px}px">${axis}</div></div>${cols}</div></main></html>`;
}
if(typeof module!=="undefined"&&module.exports)module.exports={buildStudentTimetable,renderStudentTimetable};

/* Student-safe XLSX export. ZIP STORE algorithm adapted from DarsChin (MIT); see docs/REFERENCE_REUSE.md. */
const escapeExportXml=v=>[...String(v??"")].filter(ch=>{const n=ch.codePointAt(0);return n===9||n===10||n===13||n>=32&&n<=0xd7ff||n>=0xe000&&n<=0xfffd||n>=0x10000&&n<=0x10ffff}).join("").slice(0,32000).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
function createScheduleWorkbook(metadataRows,rows,widths,sheetName,options={}){
 const print=options.educationPrint===true;
 if(print&&(widths.length!==15||rows.some(r=>r.length!==15)||rows.length<1))throw Error("Invalid 15-column education workbook");
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main",rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships",pkg="http://schemas.openxmlformats.org/package/2006/relationships";
 const escape=escapeExportXml;
 const str=v=>escape(String(v??"").replace(/_x([0-9a-f]{4})_/gi,"_x005F_x$1_"));
 function sheet(data,widths,education=false){
  const headerRows=education?2:1;
  if(education){
   const first=data[0].slice(),second=Array(15).fill("");
   first[7]="ظرفیت";first[8]="";second[7]="ظرفیت درس اصلی";second[8]="ظرفیت درس معادل";
   data=[first,second,...data.slice(1)];
  }
  const height=r=>Math.min(409,Math.max(18,Math.max(...r.map((v,j)=>String(v??"").split(/\r?\n/).reduce((n,line)=>n+Math.max(1,Math.ceil([...line].length/Math.max(4,widths[j]*0.85))),0)))*15+5));
  const body=data.map((r,i)=>{
   const rowStyle=education?' ht="'+(i<headerRows?32:height(r))+'" customHeight="1"':'';
   return '<row r="'+(i+1)+'"'+rowStyle+'>'+r.map((v,j)=>{
    const a=String.fromCharCode(65+j)+(i+1),style=i<headerRows?' s="1"':education?' s="2"':'';
    return typeof v==="number"&&Number.isFinite(v)?'<c r="'+a+'"'+style+'><v>'+v+'</v></c>':'<c r="'+a+'"'+style+' t="inlineStr"><is><t xml:space="preserve">'+str(v)+'</t></is></c>';
   }).join("")+'</row>';
  }).join("");
  const merges=education?'<mergeCells count="14">'+[..."ABCDEFGJKLMNO"].map(c=>'<mergeCell ref="'+c+'1:'+c+'2"/>').join("")+'<mergeCell ref="H1:I1"/></mergeCells>':'';
  const page=education?'<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;C&amp;P / &amp;N</oddFooter></headerFooter>':'';
  const filter=education?'':'<autoFilter ref="A1:'+String.fromCharCode(64+widths.length)+data.length+'"/>';
  return xml+'<worksheet xmlns="'+ns+'">'+(education?'<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>':'')+'<sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="'+headerRows+'" topLeftCell="A'+(headerRows+1)+'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols><sheetData>'+body+'</sheetData>'+filter+merges+page+'</worksheet>';
 }
 const printNames=print?'<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="1">'+escape("'"+sheetName.replace(/'/g,"''")+"'!$1:$2")+'</definedName><definedName name="_xlnm.Print_Area" localSheetId="1">'+escape("'"+sheetName.replace(/'/g,"''")+"'!$A$1:$O$"+(rows.length+1))+'</definedName></definedNames>':'';
 function workbookParts(){return new Map([
 ["[Content_Types].xml",xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
 ["_rels/.rels",xml+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
 ["xl/workbook.xml",xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets><sheet name="مشخصات" sheetId="1" r:id="rId1"/><sheet name="'+escape(sheetName)+'" sheetId="2" r:id="rId2"/></sheets>'+printNames+'</workbook>'],
 ["xl/_rels/workbook.xml.rels",xml+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'],
 ["xl/styles.xml",xml+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2458A6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+(print?3:2)+'"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center" horizontal="center"/></xf>'+(print?'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>':'')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
 ["xl/worksheets/sheet1.xml",sheet(metadataRows,[25,70])],
 ["xl/worksheets/sheet2.xml",sheet(rows,widths,print)]
 ]);}
 function utf8(s){const a=[];for(const ch of s){let c=ch.codePointAt(0);if(c>=0xd800&&c<=0xdfff)c=0xfffd;if(c<128)a.push(c);else if(c<2048)a.push(192|(c>>6),128|(c&63));else if(c<65536)a.push(224|(c>>12),128|((c>>6)&63),128|(c&63));else a.push(240|(c>>18),128|((c>>12)&63),128|((c>>6)&63),128|(c&63));}return Uint8Array.from(a);}
 function crc32(data){let crc=0xffffffff;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
 function zip(parts){
  const chunks=[],central=[];let offset=0,centralSize=0;
  if(parts.size<1||parts.size>32)throw Error("تعداد اجزای فایل نامعتبر است.");
  for(const [name,text] of parts){
   if(!/^[A-Za-z0-9_.\/\[\]-]+$/.test(name)||name.startsWith("/")||name.split("/").includes(".."))throw Error("مسیر نامعتبر");
   const filename=utf8(name),data=utf8(text),crc=crc32(data);
   if(data.length>4_000_000||offset+data.length>16_000_000)throw Error("حجم فایل بیش از حد مجاز است.");
   const local=new Uint8Array(30+filename.length),l=new DataView(local.buffer);
   l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,filename.length,true);local.set(filename,30);chunks.push(local,data);
   const entry=new Uint8Array(46+filename.length),v=new DataView(entry.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(14,33,true);v.setUint32(16,crc,true);v.setUint32(20,data.length,true);v.setUint32(24,data.length,true);v.setUint16(28,filename.length,true);v.setUint32(42,offset,true);entry.set(filename,46);central.push(entry);centralSize+=entry.length;offset+=local.length+data.length;
  }
  const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,parts.size,true);e.setUint16(10,parts.size,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);const out=new Uint8Array(offset+centralSize+22);let cursor=0;for(const chunk of [...chunks,...central,end]){out.set(chunk,cursor);cursor+=chunk.length;}return out;
 }
 return {xlsx:()=>zip(workbookParts()),workbookParts};
}
function exportStudentFiles(model){
 const escape=escapeExportXml;
 if(!Array.isArray(model?.days)||model.days.length!==7||!Number.isInteger(model.start)||!Number.isInteger(model.end)||model.end<=model.start||model.end-model.start>1440)throw Error("مدل برنامه نامعتبر است.");
 const flat=model.days.flatMap(d=>d.classes.map(c=>({d:d.label,c})));if(flat.length>3000)throw Error("تعداد کلاس‌های خروجی بیش از حد مجاز است.");
 const rows=[["روز","درس","استاد","شماره گروه","وضعیت شماره گروه","شروع","پایان","واحد نظری","واحد عملی","محل","بخش‌های تدریس","نام و ورودی جایگزین","وضعیت"],...flat.map(({d,c})=>[d,c.course,c.instructor,c.group,c.groupProvisional?"پیشنهادی":"",c.start,c.end,c.theoryCredits,c.practicalCredits,c.room,c.segments.map(s=>s.join("–")).join(" / "),c.aliases.map(a=>[a.name,a.curriculum,a.entryFrom&&"از "+a.entryFrom,a.entryThrough&&"تا "+a.entryThrough].filter(Boolean).join("، ")).join(" / "),c.provisional?"پیش‌نویس / موقت":"تأییدشده"])];
 const workbook=createScheduleWorkbook([["واحدچی","برنامه هفتگی دروس"],["ترم",model.term],["وضعیت",model.status],["تعداد کلاس",flat.length],["توضیح","فقط اطلاعات قابل انتشار دانشجویی؛ بدون امتیاز ارزیابی"]],rows,[18,36,32,14,20,13,13,13,13,24,36,54,24],"کلاس‌ها");
 function svg(){
  const scale=3.2,laneWidth=230,axis=76,margin=24,top=128,span=model.end-model.start,days=model.days,widths=days.map(d=>Math.max(1,d.lanes)*laneWidth);
  const W=2*margin+axis+widths.reduce((a,b)=>a+b,0),H=top+span*scale+48;
  if(!Number.isFinite(W)||W>24000||H>6000)throw Error("تصویر برنامه بیش از حد عریض است؛ خروجی اکسل یا HTML را دریافت کنید.");
  const fa=v=>String(v).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[+d]),fmt=n=>fa(String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0"));
  const text=(x,y,v,size=15,weight=400,fill="#183553",dir="rtl")=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" direction="'+dir+'" unicode-bidi="plaintext" font-size="'+size+'" font-weight="'+weight+'" fill="'+fill+'">'+escape(v)+'</text>';
  let s='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" xml:lang="fa"><title>'+escape("واحدچی – "+model.term)+'</title><rect width="100%" height="100%" fill="#f3f6fb"/><g font-family="Tahoma, Arial, sans-serif">'+text(W/2,36,"واحدچی | برنامه هفتگی دروس",26,700)+text(W/2,66,model.term+" · "+model.status,17,400,"#52657d");
  const right=W-margin-axis;
  for(let t=model.start;t<=model.end;t+=50){const y=top+(t-model.start)*scale;s+='<line x1="'+margin+'" y1="'+y+'" x2="'+right+'" y2="'+y+'" stroke="#dbe4f1" stroke-dasharray="4 5"/>'+text(right+axis/2,y+5,fmt(t),13,400,"#52657d","ltr");}
  let xRight=right;
  for(let i=0;i<days.length;i++){const d=days[i],dw=widths[i],x=xRight-dw;s+='<rect x="'+(x+2)+'" y="83" width="'+(dw-4)+'" height="37" rx="8" fill="#dce8f9"/>'+text(x+dw/2,107,d.label,17,700)+'<line x1="'+x+'" x2="'+x+'" y1="'+top+'" y2="'+(H-38)+'" stroke="#ccd9ea"/>';
   for(let j=0;j<d.classes.length;j++){const c=d.classes[j],lw=Math.min(2*laneWidth,dw/Math.max(1,c.clusterLanes||d.lanes)),bx=xRight-(c.lane+1)*lw+3,by=top+c.offset*scale+2,bw=lw-6,bh=c.duration*scale-4;if(![bx,by,bw,bh].every(Number.isFinite)||bw<=0||bh<=0)throw Error("چیدمان نامعتبر");
    const clip="c"+i+"_"+j,limit=Math.floor(bw/8),wrap=v=>{const a=String(v??"").split(/\s+/),lines=[];let l="";for(const word of a){if(l&&[...l+" "+word].length>limit){lines.push(l);l=word;}else l+=(l?" ":"")+word;}if(l)lines.push(l);return lines;};
    const lines=[{v:fa(c.start)+" – "+fa(c.end),size:13,weight:400,dir:"ltr"},...wrap(c.course).map(v=>({v,size:16,weight:700})),...wrap(c.instructor+(c.group?" · گروه "+fa(c.group)+(c.groupProvisional?" (پیشنهادی)":""):"")).map(v=>({v,size:14,weight:400})),...wrap(c.room).map(v=>({v,size:12,weight:400})),...wrap(c.aliases.map(a=>[a.name,a.curriculum,a.entryFrom&&"از "+a.entryFrom,a.entryThrough&&"تا "+a.entryThrough].filter(Boolean).join("، ")).join(" / ")).map(v=>({v,size:12,weight:400}))];
    if(c.segments.length>1)lines.push({v:"بخش‌ها: "+c.segments.map(a=>a.map(fa).join("–")).join(" / "),size:12,weight:400});
    if(lines.length*20+10>bh)throw Error("متن یک کلاس در تصویر جا نمی‌شود؛ خروجی اکسل یا HTML را دریافت کنید.");
    s+='<defs><clipPath id="'+clip+'"><rect x="'+bx+'" y="'+by+'" width="'+bw+'" height="'+bh+'" rx="7"/></clipPath></defs><rect x="'+bx+'" y="'+by+'" width="'+bw+'" height="'+bh+'" rx="7" fill="'+(c.provisional?"#fff1d8":"#e6f0ff")+'" stroke="'+(c.provisional?"#c5a15e":"#94b4df")+'"'+(c.provisional?' stroke-dasharray="5 3"':"")+'/><g clip-path="url(#'+clip+')">'+lines.map((l,k)=>text(bx+bw/2,by+19+k*20,l.v,l.size,l.weight,"#183553",l.dir)).join("")+'</g>';
   }xRight=x;
  }
  return s+"</g></svg>";
 }
 return {...workbook,svg};
}
if(typeof module!=="undefined"&&module.exports)module.exports={exportStudentFiles,createScheduleWorkbook};

/* Generic education-office report. Private reference content is never embedded. */
function buildEducationReport(workspace,metadata={},details={}){
 const label=x=>String(x??"").trim(),days={Saturday:"شنبه",Sunday:"یکشنبه",Monday:"دوشنبه",Tuesday:"سه‌شنبه",Wednesday:"چهارشنبه",Thursday:"پنجشنبه",Friday:"جمعه"};
 const courses=new Map(workspace.courses.map(c=>[c.id,c])),instructors=new Map(workspace.instructors.map(i=>[i.id,i])),slots=new Map(workspace.profile.slots.map(s=>[s.id,s]));
 const rows=[],byCourse=new Map(),aliasIndex=new Map();let physicalRows=0;
 for(const s of workspace.sections||[]){if(!["draft","approved"].includes(s.state))continue;if(!courses.has(s.course))throw Error("درس نامعتبر در گزارش آموزش.");if(!byCourse.has(s.course))byCourse.set(s.course,[]);byCourse.get(s.course).push(s);}
 for(const a of workspace.aliases||[]){if(!a.approved)continue;if(!aliasIndex.has(a.course))aliasIndex.set(a.course,[]);aliasIndex.get(a.course).push({title:a.alias,type:"",programCode:"",capacity:null,notes:[a.curriculum,a.entryFrom&&"از ورودی "+a.entryFrom,a.entryThrough&&"تا ورودی "+a.entryThrough].filter(Boolean).join("، ")});}
 const aliases=c=>aliasIndex.get(c.id)||[];
 function add(c,s,key){
  const d=Object.prototype.hasOwnProperty.call(details,key)?details[key]:{},i=s?instructors.get(s.instructor):null,slot=s?slots.get(s.slot):null;
  if(s&&(!i||!slot||!days[s.day]))throw Error("ارجاع نامعتبر در گزارش آموزش.");
  const notes=[label(d.notes),s&&s.group?"گروه "+label(s.group):"",!s?"تخصیص‌نیافته":s.state!=="approved"||slot.provisional?"پیش‌نویس":"",...(!d.equivalents?aliases(c).map(a=>a.notes):[])].filter(Boolean).join("؛ ");
  const eq=d.equivalents??aliases(c);
  if(!Array.isArray(eq)||eq.length>100||rows.length>=3000||(physicalRows+=Math.max(1,eq.length))>3000)throw Error("تعداد ردیف‌های گزارش بیش از حد مجاز است.");
  rows.push({id:key,number:rows.length+1,notes,course:label(c.name),credits:{theory:c.theoryCredits,practical:c.practicalCredits},offerings:[{givenName:label(d.givenName??i?.givenName??i?.name),familyName:label(d.familyName??i?.familyName),mainCapacity:d.mainCapacity??null,examDate:label(d.examDate),examTime:label(d.examTime),day:label(s?days[s.day]:d.day),time:label(s?slot.start+" – "+slot.end:d.time),equivalents:eq.map(e=>({title:label(e.title),type:label(e.type),programCode:label(e.programCode),capacity:e.capacity??null})),pending:!s||s.state!=="approved"||slot.provisional===true}]});
 }
 for(const c of courses.values()){
  const assigned=(byCourse.get(c.id)||[]).sort((a,b)=>a.id.localeCompare(b.id));
  for(const s of assigned)add(c,s,s.id);
  if(!Number.isSafeInteger(c.demand)||c.demand<0||c.demand>3000)throw Error("تعداد کلاس نامعتبر است.");
  for(let k=0;k<Math.max(0,c.demand-assigned.length);k++)add(c,null,"pending:"+c.id+":"+k);
  if(rows.length>3000)throw Error("تعداد ردیف‌های گزارش بیش از حد مجاز است.");
 }
 return {metadata:{term:label(workspace.termLabel||workspace.term),major:label(metadata.major),degree:label(metadata.degree),track:label(metadata.track),programCode:label(metadata.programCode),headName:label(metadata.headName),version:label(metadata.version),status:"پیش‌نویس"},rows};
}
// Completeness indicators are observations, not a required-field or academic approval policy.
function summarizeEducationReport(report){
 if(!Array.isArray(report?.rows)||report.rows.length>3000)throw Error("گزارش نامعتبر است.");
 const missing=v=>v==null||String(v).trim()==="";
 const s={offerings:0,unassigned:0,draftOrProvisional:0,unknownCapacity:0,incompleteName:0,unspecifiedExam:0,incompleteEquivalents:0,physicalRows:0};
 for(const r of report.rows){
  if(!Array.isArray(r.offerings)||!r.offerings.length||r.offerings.length>100)throw Error("زیرردیف نامعتبر.");
  for(const o of r.offerings){
   if(!Array.isArray(o.equivalents)||o.equivalents.length>100)throw Error("تعداد معادل نامعتبر.");
   s.physicalRows+=Math.max(1,o.equivalents.length);if(s.physicalRows>3000)throw Error("تعداد ردیف‌های گزارش بیش از حد مجاز است.");
   s.offerings++;const unassigned=String(r.id??"").startsWith("pending:");
   if(unassigned)s.unassigned++;else if(o.pending)s.draftOrProvisional++;
   if(missing(o.mainCapacity))s.unknownCapacity++;
   if(!unassigned&&(missing(o.givenName)||missing(o.familyName)))s.incompleteName++;
   if(!unassigned&&(missing(o.examDate)||missing(o.examTime)))s.unspecifiedExam++;
   for(const e of o.equivalents)if(missing(e.title)||missing(e.type)||missing(e.programCode)||missing(e.capacity))s.incompleteEquivalents++;
  }
 }
 return s;
}
function educationCompletenessLabels(s){return [
 ["کلاس‌های تخصیص‌نیافته",s.unassigned],["کلاس‌های ثبت‌شده نیازمند تأیید",s.draftOrProvisional],["ظرفیت اصلی نامشخص",s.unknownCapacity],["نام استاد ناقص در کلاس ثبت‌شده",s.incompleteName],["تاریخ یا ساعت امتحان ثبت‌نشده در کلاس ثبت‌شده",s.unspecifiedExam],["ردیف‌های معادل دارای اطلاعات خالی",s.incompleteEquivalents]
];}
function renderEducationReport(report,{fontData=""}={}){
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),fa=v=>String(v??"").replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[+d]);
 const cap=v=>{if(v==null||v==="")return "";if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw Error("ظرفیت نامعتبر است.");return fa(v)};
 const credits=v=>{if(!v)return "";const a=v.theory,b=v.practical;if([a,b].some(x=>x!=null&&(typeof x!=="number"||!Number.isFinite(x)||x<0)))throw Error("واحد نامعتبر است.");if(a==null&&b==null)return "";return [a>0?fa(a)+" نظری":"",b>0?fa(b)+" عملی":""].filter(Boolean).join(" / ")||"۰"};
 if(!Array.isArray(report?.rows)||report.rows.length>3000)throw Error("گزارش نامعتبر است.");
 const completeness=educationCompletenessLabels(summarizeEducationReport(report));
 const m=report.metadata||{},mark="پیش‌نویس",labels=[["نیمسال",m.term],["رشته",m.major],["مقطع",m.degree],["گرایش",m.track],["کد رشته/گروه",m.programCode],["مدیر گروه",m.headName],["نسخه",m.version]];
 const cell=(v,cls="",span=1)=>'<td'+(cls?' class="'+cls+'"':'')+(span>1?' rowspan="'+span+'"':'')+'>'+esc(v)+'</td>';
 let total=0,pending=0;const bodies=report.rows.map((r,j)=>{
  if(!Array.isArray(r.offerings)||!r.offerings.length||r.offerings.length>100)throw Error("زیرردیف نامعتبر.");
  return '<tbody>'+r.offerings.map(o=>{
   total++;if(o.pending)pending++;
   if(!Array.isArray(o.equivalents)||o.equivalents.length>100)throw Error("تعداد معادل نامعتبر.");
   const eq=o.equivalents.length?o.equivalents:[{}],n=eq.length;
   return eq.map((e,k)=>'<tr class="'+(o.pending?"pending":"ready")+'">'+(k===0?cell(fa(r.number??j+1),"num",n)+cell(r.notes,"notes",n)+cell(r.course,"course",n):"")+cell(e.title,"alias")+cell(e.type)+cell(e.programCode,"num")+(k===0?cell(credits(r.credits),"num",n)+cell(cap(o.mainCapacity),"num",n):"")+cell(cap(e.capacity),"num")+(k===0?cell(o.familyName,"",n)+cell(o.givenName,"",n)+cell(o.examDate,"num",n)+cell(o.examTime,"num",n)+cell(o.day,"",n)+cell(o.time,"clock",n):"")+'</tr>').join("");
  }).join("")+'</tbody>';
 }).join("");
 const font=/^data:font\/woff2;base64,[A-Za-z0-9+/=]+$/.test(fontData)&&fontData.length<300000?'@font-face{font-family:Estedad;src:url('+fontData+') format("woff2");font-weight:100 900;font-display:swap;}':"";
 const css=font+`@page{size:A4 landscape;margin:9mm 8mm}*{box-sizing:border-box}html{direction:rtl}body{margin:0;background:#eef5f7;color:#173044;font-family:Estedad,Tahoma,Arial,sans-serif;font-size:12px;line-height:1.55}.paper{max-width:1400px;margin:18px auto;padding:18px;background:white;border:1px solid #d5e4e9;border-radius:12px}.top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:3px solid #087d79;padding-bottom:10px}.brand{font-size:15px;color:#087d79;font-weight:800}.top h1{font-size:21px;margin:0 0 3px;color:#163b54}.badge{background:#fff0d6;color:#80520d;border:1px solid #edc781;padding:4px 10px;border-radius:6px;white-space:nowrap}.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:5px 16px;padding:10px 0}.meta div{border-bottom:1px solid #e3ecef;padding:3px 0;overflow-wrap:anywhere}.meta b{color:#536b7b;font-size:10px;display:block}.summary{display:flex;gap:18px;flex-wrap:wrap;font-size:11px;color:#456170;margin:6px 0 10px}.review{border:1px solid #d5e4e9;padding:6px 8px;margin:6px 0 10px;break-inside:avoid}.review h2{margin:0 0 4px;font-size:12px}.review p{margin:3px 0;font-size:10px;color:#456170}.review dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 12px;margin:0}.review dl div{display:flex;justify-content:space-between;gap:8px}.review dt,.review dd{margin:0;font-size:10px}.review dd{font-weight:700;font-variant-numeric:tabular-nums}.tablewrap{overflow:auto}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px}th,td{border:1px solid #b8cbd3;padding:5px 3px;text-align:center;vertical-align:middle;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#17495c;color:#fff;font-weight:700}thead tr:nth-child(2) th{background:#246678}.course,.alias,.notes{text-align:right}.course{font-weight:650}.clock,.num{font-variant-numeric:tabular-nums}.clock{direction:ltr;unicode-bidi:isolate}.pending td{background:#fff9ed}.ready:nth-child(even) td{background:#f4faf9}.legend{margin-top:8px;color:#536b7b;font-size:10px}.sign{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:22px;break-inside:avoid}.sign div{border-top:1px solid #829ba8;padding-top:6px;min-height:40px}.foot{border-top:1px solid #d5e4e9;padding-top:7px;margin-top:10px;color:#536b7b;font-size:10px}thead{display:table-header-group}tr{break-inside:avoid}tbody{break-inside:avoid}@media print{body{background:white;font-size:9pt}.paper{margin:0;padding:0;border:0;border-radius:0;max-width:none}.tablewrap{overflow:visible}table{font-size:7.7pt}th,td{padding:3px 2px}.top h1{font-size:15pt}.meta{padding:5px 0;gap:3px 8px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.sign{margin-top:12px}}`;
 const widths=[3,9,13,12,5,5,6,5,5,7,6,6,5,6,7];
 return '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>واحدچی | گزارش آموزش</title><style>'+css+'</style></head><body><main class="paper"><div class="top"><div><div class="brand">واحدچی · گزارش آموزش</div><h1>برنامه درسی نیمسال</h1></div><span class="badge">'+mark+'</span></div><div class="meta">'+labels.map(([k,v])=>'<div><b>'+k+'</b>'+esc(v)+'</div>').join("")+'</div><div class="summary"><span>ردیف برنامه: '+fa(report.rows.length)+'</span><span>کلاس/زیرردیف: '+fa(total)+'</span><span>نیازمند تکمیل یا تأیید: '+fa(pending)+'</span></div><section class="review" aria-label="بررسی تکمیل اطلاعات"><h2>بررسی تکمیل اطلاعات</h2><dl>'+completeness.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+fa(v)+'</dd></div>').join("")+'</dl><p>این شمارش فقط برای بازبینی است؛ موارد خالی ممکن است اختیاری باشند (مانند امتحان عملی). صفر ظرفیت، خالی محسوب نمی‌شود. گزارش همچنان پیش‌نویس است.</p></section><div class="tablewrap"><table><colgroup>'+widths.map(w=>'<col style="width:'+w+'%">').join("")+'</colgroup><thead><tr>'+["ردیف","توضیحات","عنوان درس<br>مطابق سرفصل","عنوان درس معادل<br>مطابق سرفصل","نوع درس معادل","کد رشته معادل","تعداد واحد"].map(t=>'<th rowspan="2">'+t+'</th>').join("")+'<th colspan="2">ظرفیت</th>'+["نام خانوادگی استاد","نام استاد","تاریخ امتحان","ساعت امتحان","روز تشکیل کلاس","ساعت تشکیل کلاس"].map(t=>'<th rowspan="2">'+t+'</th>').join("")+'</tr><tr><th>درس اصلی</th><th>درس معادل</th></tr></thead>'+bodies+'</table></div><p class="legend">خانه خالی یعنی اطلاعات ثبت نشده است؛ صفر ظرفیت با خانه خالی تفاوت دارد. ردیف‌های رنگ روشن نیازمند تکمیل یا تأیید هستند. این سند پیش‌نویس است و تأیید آموزش محسوب نمی‌شود.</p><div class="sign"><div>نام و امضای مدیر گروه</div><div>بررسی و تأیید آموزش</div></div><div class="foot">واحدچی | گزارش برنامه درسی · فاقد اطلاعات ارزیابی محرمانه</div></main></body></html>';
}
// Editable 15-column administrative draft.
function exportEducationFiles(report,workbookFactory){
 const make=workbookFactory||(typeof module!=="undefined"&&module.exports?require("./export-files").createScheduleWorkbook:createScheduleWorkbook);
 if(!Array.isArray(report?.rows)||report.rows.length>3000)throw Error("گزارش نامعتبر است.");
 const text=v=>String(v??"");
 const capacity=v=>{if(v==null||v==="")return "";if(!Number.isSafeInteger(v)||v<0)throw Error("ظرفیت نامعتبر است.");return v;};
 const credits=v=>{const a=v?.theory,b=v?.practical;if([a,b].some(x=>x!=null&&(typeof x!=="number"||!Number.isFinite(x)||x<0)))throw Error("واحد نامعتبر است.");if(a==null&&b==null)return "";return [a>0?a+" نظری":"",b>0?b+" عملی":""].filter(Boolean).join(" / ")||"0";};
 const rows=[["ردیف","توضیحات","عنوان درس مطابق سرفصل","عنوان درس معادل مطابق سرفصل","نوع درس معادل","کد رشته معادل","تعداد واحد","ظرفیت درس اصلی","ظرفیت درس معادل","نام خانوادگی استاد","نام استاد","تاریخ امتحان","ساعت امتحان","روز تشکیل کلاس","ساعت تشکیل کلاس"]];
 const m=report.metadata||{},completeness=educationCompletenessLabels(summarizeEducationReport(report));
 for(const [i,r] of report.rows.entries()){
  if(!Array.isArray(r.offerings)||!r.offerings.length||r.offerings.length>100)throw Error("زیرردیف نامعتبر.");
  for(const o of r.offerings){
   if(!Array.isArray(o.equivalents)||o.equivalents.length>100)throw Error("تعداد معادل نامعتبر.");
   for(const e of o.equivalents.length?o.equivalents:[{}]){
    if(rows.length>3000)throw Error("تعداد ردیف‌های اکسل بیش از حد مجاز است.");
    rows.push([r.number??i+1,[text(r.notes),o.pending?"نیازمند تکمیل یا تأیید":""].filter(Boolean).join("؛ "),text(r.course),text(e.title),text(e.type),text(e.programCode),credits(r.credits),capacity(o.mainCapacity),capacity(e.capacity),text(o.familyName),text(o.givenName),text(o.examDate),text(o.examTime),text(o.day),text(o.time)]);
   }
  }
 }
 return make([["واحدچی","گزارش برنامه درسی آموزش"],["وضعیت","پیش‌نویس؛ نیازمند تأیید"],["نیمسال",text(m.term)],["رشته",text(m.major)],["مقطع",text(m.degree)],["گرایش",text(m.track)],["کد رشته / گروه",text(m.programCode)],["مدیر گروه",text(m.headName)],["نسخه",text(m.version)],["ردیف‌های منطقی",report.rows.length],["ردیف‌های اکسل",rows.length-1],...completeness,["توضیح بازبینی","شمارش موارد خالی به معنی الزامی بودن آن‌ها یا تأیید گزارش نیست؛ امتحان برخی دروس ممکن است اختیاری باشد."],["راهنما","خانه خالی یعنی نامشخص؛ صفر ظرفیت معتبر است. ردیف‌های تکراری متعلق به معادل‌ها یا ارائه‌های یک درس هستند؛ ظرفیت اصلی را به ازای معادل جمع نکنید."],["تأیید مدیر گروه",""],["تأیید آموزش",""]],rows,[10,42,38,38,20,20,20,18,18,26,24,18,16,20,24],"گزارش آموزش");
}
if(typeof module!=="undefined"&&module.exports)module.exports={buildEducationReport,renderEducationReport,exportEducationFiles,summarizeEducationReport};

/* Server-side Apps Script adapter. Deployment intentionally disabled until access model is verified. */
function buildAssignmentBatch(sectionSheetId,auditSheetId,term,before,next,audit){
  const day={Saturday:"شنبه",Sunday:"یکشنبه",Monday:"دوشنبه",Tuesday:"سه‌شنبه",Wednesday:"چهارشنبه",Thursday:"پنجشنبه",Friday:"جمعه"}[next.day];
  const state={draft:"پیش‌نویس",approved:"تأییدشده",cancelled:"لغوشده"}[next.state];
  const action={create:"ایجاد",update:"ویرایش",cancel:"لغو",lock:"قفل",unlock:"رفع قفل",approve:"تأیید"}[audit.action];
  if(!day||!state||!action)throw Error("مقدار نامعتبر برای ثبت");
  const row=values=>({values:values.map(v=>({userEnteredValue:typeof v==="number"?{numberValue:v}:{stringValue:String(v??"")}}))});
  const section=row([next.id,term,next.course,next.instructor,day,next.slot,next.room,state,next.locked?"بله":"خیر",next.revision]);
  const event=row([audit.timestamp,audit.actor,action,audit.id,audit.revision,term,JSON.stringify(audit.before),JSON.stringify(audit.after)]);
  const append=(sheetId,r)=>({appendCells:{sheetId,rows:[r],fields:"userEnteredValue"}});
  if(before&&(!Number.isInteger(before.row)||before.row<2))throw Error("ردیف تخصیص معتبر نیست");
  return [before?{updateCells:{start:{sheetId:sectionSheetId,rowIndex:before.row-1,columnIndex:0},rows:[section],fields:"userEnteredValue"}}:append(sectionSheetId,section),append(auditSheetId,event)];
}

const SCHEDULER_TABS_=["ترم‌ها","دروس","نیازسنجی","استادان","دروس استادان","حضور استادان","قوانین","بازه‌های کلاس","بخش‌های تدریس","کلاس‌ها و منابع","تخصیص‌ها"];
const SECTION_HEADERS_=["شناسه کلاس","شناسه ترم","شناسه درس","شناسه استاد","روز","شناسه بازه","شناسه منبع","وضعیت","قفل","نسخه"];
const AUDIT_HEADERS_=["زمان","کاربر","عملیات","شناسه رکورد","نسخه","شناسه ترم","قبل","بعد"];

function backendConfig_(){
  const p=PropertiesService.getScriptProperties();
  if(p.getProperty("SCHEDULER_ENABLED")!=="true")throw Error("بک‌اند هنوز فعال نشده است.");
  const spreadsheetId=p.getProperty("SCHEDULER_SPREADSHEET_ID");
  const roles=JSON.parse(p.getProperty("SCHEDULER_ROLES")||"{}");
  const profiles=JSON.parse(p.getProperty("SCHEDULER_TERM_OPTIONS")||"{}");
  if(!spreadsheetId)throw Error("تنظیمات ناقص است.");
  const evaluationId=p.getProperty("SCHEDULER_EVALUATION_ID");
  const qualityPolicies=JSON.parse(p.getProperty("SCHEDULER_QUALITY_POLICIES")||"{}");
  return {spreadsheetId,roles,profiles,evaluationId,qualityPolicies};
}
function activeActor_(){
  const email=Session.getActiveUser().getEmail().trim().toLowerCase();
  if(!email)throw Error("هویت کاربر قابل تأیید نیست.");
  return {id:email};
}
function roleAllows_(config,actor,term,action){
  const entry=Object.prototype.hasOwnProperty.call(config.roles,actor.id)?config.roles[actor.id]:null;
  if(!entry||!Array.isArray(entry.terms)||!entry.terms.includes(term))return false;
  if(!["admin","member","editor","viewer"].includes(entry.role))return false;
  if(action==="manageAccess")return entry.role==="admin";
  return ["read","export","create","update","cancel","lock","unlock","approve","pilotRead","pilotIntake","propose","acceptProposal","manageQuality","readHistory"].includes(action);
}
function readWorkspaceTabs_(ss){
  const tabs={};
  SCHEDULER_TABS_.forEach(name=>{const sheet=ss.getSheetByName(name);if(!sheet)throw Error("تب پیدا نشد: "+name);tabs[name]=sheet.getDataRange().getDisplayValues();});
  ["اندازه کلاس","حضور منابع","ورودی‌ها","دروس ورودی‌ها","نام‌های جایگزین","قوانین واحدی"].forEach(name=>{const sheet=ss.getSheetByName(name);if(sheet)tabs[name]=sheet.getDataRange().getDisplayValues();});
  return tabs;
}
function readSnapshot_(ss,term,config){
  const opts=Object.prototype.hasOwnProperty.call(config.profiles,term)?config.profiles[term]:null;
  if(!opts)throw Error("قوانین ترم تنظیم نشده است.");
  return parseWorkspace(readWorkspaceTabs_(ss),term,opts);
}
function requireHeaders_(sheet,headers){
  if(!sheet||JSON.stringify(sheet.getRange(1,1,1,headers.length).getDisplayValues()[0])!==JSON.stringify(headers))throw Error("ساختار ستون‌های ثبت معتبر نیست.");
}
function createSheetRepository_(config){
  return {transaction(term,fn){
    const lock=LockService.getScriptLock();
    if(!lock.tryLock(15000))throw Error("سامانه مشغول است؛ دوباره تلاش کنید.");
    try{
      const ss=SpreadsheetApp.openById(config.spreadsheetId);
      const section=ss.getSheetByName("تخصیص‌ها"),audit=ss.getSheetByName("گزارش تغییرات");
      requireHeaders_(section,SECTION_HEADERS_);requireHeaders_(audit,AUDIT_HEADERS_);
      return fn({read:()=>readSnapshot_(ss,term,config),commit({before,next,audit:event}){
        const requests=buildAssignmentBatch(section.getSheetId(),audit.getSheetId(),term,before,next,event);
        Sheets.Spreadsheets.batchUpdate({requests},config.spreadsheetId);
      }});
    }finally{lock.releaseLock();}
  }};
}
// No identity or authorization parameters are accepted from the client.
function schedulerCommand(command){
  const actor=activeActor_(),config=backendConfig_();
  const service=createAssignmentService({repository:createSheetRepository_(config),engine:createScheduler,authorize:(a,t,op)=>roleAllows_(backendConfig_(),a,t,op),makeId:()=>Utilities.getUuid(),now:()=>new Date().toISOString()});
  return service.execute(actor,command);
}
function schedulerRead(term,courseId){
  const actor=activeActor_(),config=backendConfig_();
  if(!roleAllows_(config,actor,term,"read")||(courseId&&!roleAllows_(config,actor,term,"create")))throw Error("دسترسی ندارید.");
  const lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
  try{
    if(!roleAllows_(backendConfig_(),actor,term,"read")||(courseId&&!roleAllows_(backendConfig_(),actor,term,"create")))throw Error("دسترسی ندارید.");
    const w=readSnapshot_(SpreadsheetApp.openById(config.spreadsheetId),term,config),e=createScheduler(w);
    return {term,courses:w.courses.map(c=>({id:c.id,name:c.name,...e.demand(c.id)})),timetable:e.timetable(),audit:e.audit(),candidates:courseId?e.candidates(courseId):null};
  }finally{lock.releaseLock();}
}
// Proposal tickets are bound to actor, term, complete input snapshot and expiration.
function proposalCrypto_(){
  const secret=PropertiesService.getScriptProperties().getProperty("SCHEDULER_PROPOSAL_SECRET");
  if(!secret||secret.length<43)throw Error("کلید امضای پیشنهاد تنظیم نشده است.");
  const b64=bytes=>Utilities.base64EncodeWebSafe(bytes);
  const sign=value=>b64(Utilities.computeHmacSha256Signature(value,secret,Utilities.Charset.UTF_8));
  const digest=value=>b64(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8));
  const verify=(value,signature)=>{const expected=sign(value);if(typeof signature!=="string"||signature.length!==expected.length)return false;let delta=0;for(let i=0;i<expected.length;i++)delta|=expected.charCodeAt(i)^signature.charCodeAt(i);return delta===0;};
  return {sign,digest,verify};
}
function readPlanningInput_(config,term){
  const workspace=readSnapshot_(SpreadsheetApp.openById(config.spreadsheetId),term,config);
  const policy=Object.prototype.hasOwnProperty.call(config.qualityPolicies,term)?config.qualityPolicies[term]:null;
  let quality=null,qualityStamp=null;
  if(policy&&policy.enabled===true){
    if(!config.evaluationId||config.evaluationId===config.spreadsheetId||policy.demo!==workspace.synthetic)throw Error("تنظیم ارزیابی نامعتبر است.");
    const evalBook=SpreadsheetApp.openById(config.evaluationId),tabs={};
    ["معیارهای پیشنهادی","ارزیابی تجمیعی"].forEach(name=>{const sheet=evalBook.getSheetByName(name);if(!sheet)throw Error("ساختار ارزیابی ناقص است.");tabs[name]=sheet.getDataRange().getDisplayValues();});
    quality=parseQualitySheets(tabs,policy,createQualityModel);
    qualityStamp=proposalCrypto_().digest(stableJson({policy,tabs}));
  }
  return {workspace,quality,qualityStamp};
}
function buildProposalBatch(sectionSheetId,auditSheetId,term,sections,events){
  if(!sections.length||sections.length!==events.length)throw Error("داده ثبت گروهی نامعتبر است.");
  const requests=sections.map((s,i)=>buildAssignmentBatch(sectionSheetId,auditSheetId,term,null,s,events[i]));
  const combine=(sheetId,index)=>({appendCells:{sheetId,rows:requests.flatMap(r=>r[index].appendCells.rows),fields:"userEnteredValue"}});
  return [combine(sectionSheetId,0),combine(auditSheetId,1)];
}
function proposalService_(){
  return createProposalService({
    ...proposalCrypto_(),engine:createScheduler,authorize:(a,t,op)=>roleAllows_(backendConfig_(),a,t,op),makeId:()=>Utilities.getUuid(),now:()=>Date.now(),
    repository:{transaction(term,fn){
      const lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
      try{
        const config=backendConfig_(),ss=SpreadsheetApp.openById(config.spreadsheetId);
        const section=ss.getSheetByName("تخصیص‌ها"),audit=ss.getSheetByName("گزارش تغییرات");
        requireHeaders_(section,SECTION_HEADERS_);requireHeaders_(audit,AUDIT_HEADERS_);
        return fn({read:()=>readPlanningInput_(config,term),commitAll({sections,events}){
          const requests=buildProposalBatch(section.getSheetId(),audit.getSheetId(),term,sections,events);
          Sheets.Spreadsheets.batchUpdate({requests},config.spreadsheetId);
        }});
      }finally{lock.releaseLock();}
    }}
  });
}
function schedulerPropose(term){
  const actor=activeActor_();
  if(!roleAllows_(backendConfig_(),actor,term,"propose"))throw Error("دسترسی ندارید.");
  const lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
  let input;
  try{
    const config=backendConfig_();
    if(!roleAllows_(config,actor,term,"propose"))throw Error("دسترسی ندارید.");
    input=readPlanningInput_(config,term);
  }finally{lock.releaseLock();}
  const {workspace:w,quality,qualityStamp}=input;
  const result=generateProposals(w,{engine:createScheduler,quality,summarize:summarizeQuality});
  if(!roleAllows_(backendConfig_(),actor,term,"propose"))throw Error("دسترسی شما تغییر کرده است.");
  const service=proposalService_();
  return {...result,term,proposals:result.proposals.map(p=>({...p,ticket:p.additions.length?service.issue(actor,w,qualityStamp,p.additions):null})),message:"پیشنهاد ذخیره نشده است؛ اعتبار پیشنهاد ده دقیقه است."};
}
// Authorized export only; the rendered document has no evaluation data.
function schedulerQualityOverview(term){
  const actor=activeActor_();if(!roleAllows_(backendConfig_(),actor,term,"propose"))throw Error("دسترسی ندارید.");
  const lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
  try{
    const config=backendConfig_();if(!roleAllows_(config,actor,term,"propose"))throw Error("دسترسی ندارید.");
    const {workspace:w,quality}=readPlanningInput_(config,term);
    return {enabled:!!quality,instructors:w.instructors.map(i=>({id:i.id,name:i.name,appointment:i.appointment,department:i.department,external:i.external===true,overall:quality?quality.overall(i.id):{score:null,evaluatedCourses:0},courses:i.eligible.map(course=>({course,...(quality?quality.estimate(i.id,course):{status:"unknown",score:null,directScore:null,evaluatedCourses:0})}))}))};
  }finally{lock.releaseLock();}
}
function studentExportModel_(term,confirmedOnly=false){
  const actor=activeActor_(),config=backendConfig_();
  if(!roleAllows_(config,actor,term,"read"))throw Error("دسترسی ندارید.");
  const lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
  try{
    if(!roleAllows_(backendConfig_(),actor,term,"read"))throw Error("دسترسی ندارید.");
    const w=readSnapshot_(SpreadsheetApp.openById(config.spreadsheetId),term,config);
    if(confirmedOnly===true&&createScheduler(w).audit().some(x=>!x.ok))throw Error("برنامه دارای تداخل است.");
    return buildStudentTimetable(w,{confirmedOnly:confirmedOnly===true});
  }finally{lock.releaseLock();}
}
function schedulerStudentExport(term,confirmedOnly=false){return renderStudentTimetable(studentExportModel_(term,confirmedOnly));}
function schedulerStudentExportFile(term,format,confirmedOnly=false){
 if(!["xlsx","svg"].includes(format))throw Error("نوع فایل نامعتبر است.");
 const files=exportStudentFiles(studentExportModel_(term,confirmedOnly));
 if(format==="svg")return {mime:"image/svg+xml",text:files.svg()};
 const bytes=Array.from(files.xlsx(),n=>n>127?n-256:n);
 return {mime:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",base64:Utilities.base64Encode(bytes)};
}
function educationReportModel_(term,metadata={}){
 const actor=activeActor_(),lock=LockService.getScriptLock();
 if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
 try{const c=backendConfig_();if(!roleAllows_(c,actor,term,"read"))throw Error("دسترسی ندارید.");
 const w=readSnapshot_(SpreadsheetApp.openById(c.spreadsheetId),term,c);
 return buildEducationReport(w,metadata);
 }finally{lock.releaseLock();}
}
function schedulerEducationReport(term,metadata={}){return renderEducationReport(educationReportModel_(term,metadata));}
function schedulerEducationReportFile(term,metadata={}){
 const bytes=Array.from(exportEducationFiles(educationReportModel_(term,metadata)).xlsx(),n=>n>127?n-256:n);
 return {mime:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",base64:Utilities.base64Encode(bytes)};
}
function schedulerAcceptProposal(ticket){
  return proposalService_().accept(activeActor_(),ticket);
}

function pilotContext_(term,fn,operation="pilotIntake"){
 const actor=activeActor_();if(!roleAllows_(backendConfig_(),actor,term,operation))throw Error("دسترسی ندارید.");
 const lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
 try{
  const config=backendConfig_();if(!roleAllows_(config,actor,term,operation))throw Error("دسترسی ندارید.");
  const opts=Object.prototype.hasOwnProperty.call(config.profiles,term)?config.profiles[term]:null;
  const ss=SpreadsheetApp.openById(config.spreadsheetId),tabs=readWorkspaceTabs_(ss);
  const model=createIntakeModel({parse:parseWorkspace,engine:createScheduler});
  const data=model.describe(tabs,term,opts);
  const revision=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,stableJson(tabs),Utilities.Charset.UTF_8));
  return fn({actor,config,opts,ss,tabs,model,data,revision});
 }finally{lock.releaseLock();}
}
// One authenticated RPC for initial term selection and routine refresh; no shared user-data cache.
function pilotTermList_(config,actor){
 return Object.keys(config.profiles).filter(term=>config.profiles[term]?.demo===true&&roleAllows_(config,actor,term,"read"));
}
function buildPilotBootstrap_(context,term){
 const terms=pilotTermList_(context.config,context.actor);
 if(!terms.includes(term))throw Error("دسترسی ندارید.");
 return {terms,term,session:{role:context.config.roles[context.actor.id].role==="admin"?"admin":"member",archived:false},intake:{...context.data,revision:context.revision}};
}
function schedulerBootstrap(requestedTerm){
 const actor=activeActor_(),config=backendConfig_(),terms=pilotTermList_(config,actor);
 if(!terms.length)throw Error("ترم آزمایشی مجاز پیدا نشد.");
 const term=requestedTerm==null||requestedTerm===""?terms[0]:requestedTerm;
 if(!terms.includes(term))throw Error("دسترسی ندارید.");
 // pilotContext rechecks current permission under the lock before fetching the snapshot.
 return pilotContext_(term,c=>buildPilotBootstrap_(c,term),"pilotRead");
}
function schedulerIntakeRead(term){return pilotContext_(term,c=>({...c.data,revision:c.revision}),"pilotRead");}
function schedulerPilotTerms(){
 const actor=activeActor_(),config=backendConfig_();
 return Object.keys(config.profiles).filter(term=>config.profiles[term]?.demo===true&&roleAllows_(config,actor,term,"read"));
}
function schedulerIntakeSave(term,command){
 return pilotContext_(term,c=>{
  if(command?.revision!==c.revision)throw Error("اطلاعات تغییر کرده است؛ صفحه را تازه کنید.");
  const change=c.model.apply(c.tabs,term,c.opts,command),sheet=c.ss.getSheetByName(change.tab),audit=c.ss.getSheetByName("گزارش تغییرات");
  requireHeaders_(audit,AUDIT_HEADERS_);
  if(change.row>sheet.getMaxRows())throw Error("ظرفیت جدول آزمایشی تکمیل شده است.");
  const val=v=>({userEnteredValue:{stringValue:String(v??"")}});
  const requests=Object.entries(change.changes).map(([col,v])=>({updateCells:{start:{sheetId:sheet.getSheetId(),rowIndex:change.row-1,columnIndex:Number(col)},rows:[{values:[val(v)]}],fields:"userEnteredValue"}}));
  const auditRow=[new Date().toISOString(),c.actor.id,"ویرایش ورودی",change.tab+":"+change.row,"",term,JSON.stringify(change.before),JSON.stringify(change.after)];
  requests.push({appendCells:{sheetId:audit.getSheetId(),rows:[{values:auditRow.map(val)}],fields:"userEnteredValue"}});
  if(!roleAllows_(backendConfig_(),c.actor,term,"pilotIntake"))throw Error("دسترسی ندارید.");
  Sheets.Spreadsheets.batchUpdate({requests},c.config.spreadsheetId);
  return {ok:true};
 });
}

function pilotQualityContext_(term,fn){
 return pilotContext_(term,c=>{
  const policy=Object.prototype.hasOwnProperty.call(c.config.qualityPolicies,term)?c.config.qualityPolicies[term]:null;
  if(!policy||policy.enabled!==true)return {enabled:false,message:"سیاست ارزیابی هنوز فعال نشده است."};
  if(policy.demo!==true||!c.config.evaluationId||c.config.evaluationId===c.config.spreadsheetId)throw Error("فایل خصوصی ارزیابی آزمایشی تنظیم نشده است.");
  const book=SpreadsheetApp.openById(c.config.evaluationId),tabs={};
  ["معیارهای پیشنهادی","ارزیابی تجمیعی"].forEach(name=>{const sheet=book.getSheetByName(name);if(!sheet)throw Error("ساختار ارزیابی ناقص است.");tabs[name]=sheet.getDataRange().getDisplayValues();});
  const model=createQualityIntake({parse:parseQualitySheets,createModel:createQualityModel});
  const data=model.describe(tabs,policy,c.data.workspace);
  const revision=proposalCrypto_().digest(stableJson({policy,tabs,workspace:c.data.workspace}));
  return fn({c,book,tabs,policy,model,data,revision});
 },"manageQuality");
}
function schedulerQualityEntryRead(term){
 return pilotQualityContext_(term,x=>({enabled:true,revision:x.revision,criteria:x.data.criteria,terms:x.data.terms,sources:x.data.sources,records:x.data.records}));
}
function schedulerQualityEntrySave(term,command){
 return pilotQualityContext_(term,x=>{
  if(command?.revision!==x.revision)throw Error("ارزیابی یا اطلاعات پایه تغییر کرده است؛ بازخوانی کنید.");
  const change=x.model.apply(x.tabs,x.policy,x.c.data.workspace,command);
  const sheet=x.book.getSheetByName("ارزیابی تجمیعی"),audit=x.book.getSheetByName("تاریخچه ارزیابی");
  const headers=["زمان","کاربر","عملیات","ردیف","قبل","بعد"];
  requireHeaders_(audit,headers);
  if(change.row>sheet.getMaxRows())throw Error("ظرفیت جدول تکمیل شده است.");
  const val=v=>({userEnteredValue:{stringValue:String(v??"")}});
  const requests=Object.entries(change.changes).map(([col,v])=>({updateCells:{start:{sheetId:sheet.getSheetId(),rowIndex:change.row-1,columnIndex:Number(col)},rows:[{values:[val(v)]}],fields:"userEnteredValue"}}));
  const event=[new Date().toISOString(),x.c.actor.id,"ویرایش ارزیابی",change.row,JSON.stringify(change.before),JSON.stringify(change.after)];
  requests.push({appendCells:{sheetId:audit.getSheetId(),rows:[{values:event.map(val)}],fields:"userEnteredValue"}});
  if(!roleAllows_(backendConfig_(),x.c.actor,term,"manageQuality"))throw Error("دسترسی ندارید.");
  Sheets.Spreadsheets.batchUpdate({requests},x.c.config.evaluationId);
  return {ok:true};
 });
}


function changePilotRole_(config,actor,term,command){
 if(!config?.profiles?.[term]?.demo||!roleAllows_(config,actor,term,"manageAccess"))throw Error("دسترسی ندارید.");
 const email=String(command?.email??"").trim().toLowerCase();
 if(email.length>254||!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email))throw Error("ایمیل معتبر نیست.");
 if(email===actor.id)throw Error("تغییر دسترسی خودتان مجاز نیست.");
 if(!["member","remove"].includes(command?.role))throw Error("نقش نامعتبر است.");
 const existing=Object.prototype.hasOwnProperty.call(config.roles,email)?config.roles[email]:null;
 if(existing&&(existing.role==="admin"||!Array.isArray(existing.terms)||existing.terms.some(t=>t!==term)))throw Error("نقش مدیر یا دسترسی چندترمی از این صفحه قابل تغییر نیست.");
 const next=JSON.parse(JSON.stringify(config.roles));
 if(command.role==="remove"){if(!existing)throw Error("کاربر پیدا نشد.");delete next[email];}else next[email]={role:command.role,terms:[term]};
 return next;
}
function schedulerSession(term){
 const actor=activeActor_(),config=backendConfig_();
 if(!config.profiles[term]?.demo||!roleAllows_(config,actor,term,"read"))throw Error("دسترسی ندارید.");
 return {role:config.roles[actor.id].role==="admin"?"admin":"member"};
}
function roleList_(config,term){
 return Object.entries(config.roles).filter(([email,r])=>Array.isArray(r.terms)&&r.terms.includes(term)).map(([email,r])=>({email,role:r.role==="admin"?"admin":"member",editable:r.role!=="admin"&&r.terms.length===1}));
}
function schedulerAccessRead(term){
 const actor=activeActor_(),config=backendConfig_();
 if(!config.profiles[term]?.demo||!roleAllows_(config,actor,term,"manageAccess"))throw Error("دسترسی ندارید.");
 return {users:roleList_(config,term),revision:proposalCrypto_().digest(stableJson(config.roles))};
}
function schedulerAccessSave(term,command){
 const actor=activeActor_(),lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
 try{
  const config=backendConfig_();if(!roleAllows_(config,actor,term,"manageAccess"))throw Error("دسترسی ندارید.");
  if(command?.revision!==proposalCrypto_().digest(stableJson(config.roles)))throw Error("دسترسی‌ها تغییر کرده‌اند؛ بازخوانی کنید.");
  const roles=changePilotRole_(config,actor,term,command);
  const json=JSON.stringify(roles);if(Utilities.newBlob(json).getBytes().length>8000)throw Error("ظرفیت فهرست دسترسی پایلوت تکمیل شده است.");
  const target=String(command.email).trim().toLowerCase(),before=config.roles[target]??null,after=roles[target]??null;
  const book=SpreadsheetApp.openById(config.spreadsheetId),audit=book.getSheetByName("گزارش تغییرات");
  requireHeaders_(audit,AUDIT_HEADERS_);
  const event=action=>audit.appendRow([new Date().toISOString(),actor.id,action,"عضویت:"+target,"",term,JSON.stringify(before),JSON.stringify(after)]);
  // Intent precedes the property change; completion follows. The two stores are not transactional.
  event("درخواست تغییر عضویت");
  PropertiesService.getScriptProperties().setProperty("SCHEDULER_ROLES",json);
  event("تغییر عضویت");
  return {ok:true};
 }finally{lock.releaseLock();}
}


function schedulerHistory(term){
 const actor=activeActor_(),lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
 try{
  const c=backendConfig_();
  if(!c.profiles[term]?.demo||!roleAllows_(c,actor,term,"readHistory"))throw Error("دسترسی ندارید.");
  const book=SpreadsheetApp.openById(c.spreadsheetId);
  // Only the isolated single-term pilot may expose the separate evaluation history.
  const workspace=createIntakeModel({parse:parseWorkspace,engine:createScheduler}).describe(readWorkspaceTabs_(book),term,c.profiles[term]).workspace;
  if(!workspace.synthetic)throw Error("فقط پایلوت آزمایشی");
  const recent=(sheet,headers)=>{
   requireHeaders_(sheet,headers);const last=sheet.getLastRow();if(last<2)return [];
   const start=Math.max(2,last-99);return sheet.getRange(start,1,last-start+1,headers.length).getDisplayValues();
  };
  const main=recent(book.getSheetByName("گزارش تغییرات"),AUDIT_HEADERS_).filter(r=>r[5]===term).map(r=>({time:r[0],actor:r[1],action:r[2],record:r[3],before:r[6],after:r[7],source:"برنامه‌ریزی"}));
  let quality=[];
  if(c.evaluationId&&c.evaluationId!==c.spreadsheetId&&c.qualityPolicies[term]?.enabled===true&&c.qualityPolicies[term]?.demo===true){
    quality=recent(SpreadsheetApp.openById(c.evaluationId).getSheetByName("تاریخچه ارزیابی"),["زمان","کاربر","عملیات","ردیف","قبل","بعد"]).map(r=>({time:r[0],actor:r[1],action:r[2],record:r[3],before:r[4],after:r[5],source:"ارزیابی"}));
  }
  return {events:[...main,...quality].sort((a,b)=>b.time.localeCompare(a.time)),limitPerSource:100};
 }finally{lock.releaseLock();}
}

/* Read-only data export for the isolated private pilot; never a restore endpoint. */
function pilotBackupAllowed_(config,actor,term){
 const terms=Object.keys(config.profiles||{});
 return terms.length===1&&terms[0]===term&&config.profiles[term]?.demo===true&&roleAllows_(config,actor,term,"manageAccess")&&(!config.evaluationId||(config.evaluationId!==config.spreadsheetId&&config.qualityPolicies[term]?.demo===true));
}
function buildPilotBackup_(books,term,profile,qualityPolicy,now){
 let cells=0;
 const readBook=({kind,book})=>({kind,timezone:book.getSpreadsheetTimeZone(),locale:book.getSpreadsheetLocale(),sheets:book.getSheets().map(sheet=>{
  const range=sheet.getDataRange();cells+=range.getNumRows()*range.getNumColumns();if(cells>300000)throw Error("حجم پشتیبان زیاد است؛ از فایل‌های خصوصی Drive کپی بگیرید.");
  const values=range.getValues().map(row=>row.map(v=>v instanceof Date?{date:v.toISOString()}:v));
  return {name:sheet.getName(),values,formulas:range.getFormulas(),formats:range.getNumberFormats()};
 })});
 const result={format:"vahedchin-private-pilot",schemaVersion:1,term,createdAt:now,profile,qualityPolicy:qualityPolicy??null,books:books.map(readBook)};
 const raw=JSON.stringify(result);if(raw.length>12000000)throw Error("حجم پشتیبان زیاد است.");
 return raw;
}
function schedulerPrivateBackup(term){
 const actor=activeActor_(),lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
 try{
  const c=backendConfig_();if(!pilotBackupAllowed_(c,actor,term))throw Error("پشتیبان کامل فقط برای مدیر پایلوت مستقل مجاز است.");
  const book=SpreadsheetApp.openById(c.spreadsheetId);
  const w=createIntakeModel({parse:parseWorkspace,engine:createScheduler}).describe(readWorkspaceTabs_(book),term,c.profiles[term]).workspace;
  if(!w.synthetic)throw Error("فقط پایلوت آزمایشی");
  const books=[{kind:"schedule",book}];if(c.evaluationId)books.push({kind:"quality",book:SpreadsheetApp.openById(c.evaluationId)});
  // Exclude credentials, role allowlist, script properties and workbook identifiers.
  return buildPilotBackup_(books,term,c.profiles[term],c.qualityPolicies[term],new Date().toISOString());
 }finally{lock.releaseLock();}
}

function doGet(){
 const actor=activeActor_(),config=backendConfig_();
 if(!Object.keys(config.profiles).some(t=>config.profiles[t]?.demo===true&&roleAllows_(config,actor,t,"read")))throw Error("دسترسی به پایلوت ندارید.");
 return HtmlService.createHtmlOutputFromFile("Index").setTitle("واحدچی – پایلوت خصوصی");
}

if(typeof module!=="undefined"&&module.exports)module.exports={buildPilotBootstrap_,pilotTermList_,buildAssignmentBatch,buildProposalBatch,roleAllows_,changePilotRole_,pilotBackupAllowed_,buildPilotBackup_};
