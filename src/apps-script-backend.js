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
 return HtmlService.createHtmlOutputFromFile("Index").setTitle("واحدچین – پایلوت خصوصی");
}

if(typeof module!=="undefined"&&module.exports)module.exports={buildPilotBootstrap_,pilotTermList_,buildAssignmentBatch,buildProposalBatch,roleAllows_,changePilotRole_,pilotBackupAllowed_,buildPilotBackup_};
