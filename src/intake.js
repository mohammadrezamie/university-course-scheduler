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
