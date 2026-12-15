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
