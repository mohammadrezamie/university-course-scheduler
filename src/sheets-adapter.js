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
