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
  return entry.role==="admin"||(entry.role==="editor"&&["read","create","update","cancel"].includes(action))||(entry.role==="viewer"&&action==="read");
}
function readSnapshot_(ss,term,config){
  const opts=Object.prototype.hasOwnProperty.call(config.profiles,term)?config.profiles[term]:null;
  if(!opts)throw Error("قوانین ترم تنظیم نشده است.");
  const tabs={};
  SCHEDULER_TABS_.forEach(name=>{const sheet=ss.getSheetByName(name);if(!sheet)throw Error("تب پیدا نشد: "+name);tabs[name]=sheet.getDataRange().getDisplayValues();});
  ["اندازه کلاس","حضور منابع","ورودی‌ها","دروس ورودی‌ها"].forEach(name=>{const sheet=ss.getSheetByName(name);if(sheet)tabs[name]=sheet.getDataRange().getDisplayValues();});
  return parseWorkspace(tabs,term,opts);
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
  if(!roleAllows_(config,actor,term,"read"))throw Error("دسترسی ندارید.");
  const lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
  try{
    if(!roleAllows_(backendConfig_(),actor,term,"read"))throw Error("دسترسی ندارید.");
    const w=readSnapshot_(SpreadsheetApp.openById(config.spreadsheetId),term,config),e=createScheduler(w);
    return {term,courses:w.courses.map(c=>({id:c.id,name:c.name,...e.demand(c.id)})),timetable:e.timetable(),audit:e.audit(),candidates:courseId?e.candidates(courseId):null};
  }finally{lock.releaseLock();}
}
// Proposal generation is read-only and restricted to term administrators.
// Do not expose individual scores or raw aggregates to other roles.
function schedulerPropose(term){
  const actor=activeActor_();
  if(!roleAllows_(backendConfig_(),actor,term,"propose"))throw Error("دسترسی ندارید.");
  const lock=LockService.getScriptLock();if(!lock.tryLock(15000))throw Error("سامانه مشغول است.");
  let w,quality=null;
  try{
    const config=backendConfig_();
    if(!roleAllows_(config,actor,term,"propose"))throw Error("دسترسی ندارید.");
    w=readSnapshot_(SpreadsheetApp.openById(config.spreadsheetId),term,config);
    const policy=Object.prototype.hasOwnProperty.call(config.qualityPolicies,term)?config.qualityPolicies[term]:null;
    if(policy&&policy.enabled===true){
      if(!config.evaluationId||config.evaluationId===config.spreadsheetId||policy.demo!==w.synthetic)throw Error("تنظیم ارزیابی نامعتبر است.");
      const evalBook=SpreadsheetApp.openById(config.evaluationId),tabs={};
      ["معیارهای پیشنهادی","ارزیابی تجمیعی"].forEach(name=>{const sheet=evalBook.getSheetByName(name);if(!sheet)throw Error("ساختار ارزیابی ناقص است.");tabs[name]=sheet.getDataRange().getDisplayValues();});
      quality=parseQualitySheets(tabs,policy,createQualityModel);
    }
  }finally{lock.releaseLock();}
  const result=generateProposals(w,{engine:createScheduler,quality,summarize:summarizeQuality});
  if(!roleAllows_(backendConfig_(),actor,term,"propose"))throw Error("دسترسی شما تغییر کرده است.");
  return {...result,term,existingRevisions:w.sections.map(s=>({id:s.id,revision:s.revision})),message:"پیشنهاد ذخیره نشده است؛ پیش از ثبت، داده‌ها باید دوباره اعتبارسنجی شوند."};
}
if(typeof module!=="undefined"&&module.exports)module.exports={buildAssignmentBatch,roleAllows_};
