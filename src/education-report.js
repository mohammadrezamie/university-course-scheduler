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
  return '<tbody>'+r.offerings.map((o,oi)=>{
   total++;if(o.pending)pending++;
   if(!Array.isArray(o.equivalents)||o.equivalents.length>100)throw Error("تعداد معادل نامعتبر.");
   const eq=o.equivalents.length?o.equivalents:[{}],n=eq.length;
   return eq.map((e,k)=>'<tr class="'+(o.pending?"pending":"ready")+'">'+(k===0?cell(fa(r.number??j+1),"num",n)+cell([oi===0?r.firstRowNote:"",r.notes].filter(Boolean).join("؛ "),"notes",n)+cell(r.course,"course",n):"")+cell(e.title,"alias")+cell(e.type)+cell(e.programCode,"num")+(k===0?cell(credits(r.credits),"num",n)+cell(cap(o.mainCapacity),"num",n):"")+cell(cap(e.capacity),"num")+(k===0?cell(o.familyName,"",n)+cell(o.givenName,"",n)+cell(o.examDate,/^[0-9۰-۹٠-٩]{4}[/-][0-9۰-۹٠-٩]{1,2}[/-][0-9۰-۹٠-٩]{1,2}$/.test(String(o.examDate??""))?"num exam-date-short":"num",n)+cell(o.examTime,"num",n)+cell(o.day,"",n)+cell(o.time,"clock",n):"")+'</tr>').join("");
  }).join("")+'</tbody>';
 }).join("");
 const font=/^data:font\/woff2;base64,[A-Za-z0-9+/=]+$/.test(fontData)&&fontData.length<300000?'@font-face{font-family:Estedad;src:url('+fontData+') format("woff2");font-weight:100 900;font-display:swap;}':"";
 const css=font+`@page{size:A4 landscape;margin:9mm 8mm}*{box-sizing:border-box}html{direction:rtl}body{margin:0;background:#eef5f7;color:#173044;font-family:Estedad,Tahoma,Arial,sans-serif;font-size:12px;line-height:1.55}.paper{max-width:1400px;margin:18px auto;padding:18px;background:white;border:1px solid #d5e4e9;border-radius:12px}.top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:3px solid #087d79;padding-bottom:10px}.brand{font-size:15px;color:#087d79;font-weight:800}.top h1{font-size:21px;margin:0 0 3px;color:#163b54}.badge{background:#fff0d6;color:#80520d;border:1px solid #edc781;padding:4px 10px;border-radius:6px;white-space:nowrap}.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:5px 16px;padding:10px 0}.meta div{border-bottom:1px solid #e3ecef;padding:3px 0;overflow-wrap:anywhere}.meta b{color:#536b7b;font-size:10px;display:block}.summary{display:flex;gap:18px;flex-wrap:wrap;font-size:11px;color:#456170;margin:6px 0 10px}.review{border:1px solid #d5e4e9;padding:6px 8px;margin:6px 0 10px;break-inside:avoid}.review h2{margin:0 0 4px;font-size:12px}.review p{margin:3px 0;font-size:10px;color:#456170}.review dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 12px;margin:0}.review dl div{display:flex;justify-content:space-between;gap:8px}.review dt,.review dd{margin:0;font-size:10px}.review dd{font-weight:700;font-variant-numeric:tabular-nums}.tablewrap{overflow:auto}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px}th,td{border:1px solid #b8cbd3;padding:5px 3px;text-align:center;vertical-align:middle;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#17495c;color:#fff;font-weight:700}thead tr:nth-child(2) th{background:#246678}.course,.alias,.notes{text-align:right}.course{font-weight:650}.clock,.num{font-variant-numeric:tabular-nums}.clock{direction:ltr;unicode-bidi:isolate}.exam-date-short{direction:ltr;unicode-bidi:isolate;white-space:nowrap;overflow-wrap:normal;word-break:normal}.pending td{background:#fff9ed}.ready:nth-child(even) td{background:#f4faf9}.legend{margin-top:8px;color:#536b7b;font-size:10px}.sign{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:22px;break-inside:avoid}.sign div{border-top:1px solid #829ba8;padding-top:6px;min-height:40px}.foot{border-top:1px solid #d5e4e9;padding-top:7px;margin-top:10px;color:#536b7b;font-size:10px}thead{display:table-header-group}tr{break-inside:avoid}tbody{break-inside:avoid}@media print{body{background:white;font-size:9pt}.paper{margin:0;padding:0;border:0;border-radius:0;max-width:none}.tablewrap{overflow:visible}table{font-size:7.7pt}th,td{padding:3px 2px}.top h1{font-size:15pt}.meta{padding:5px 0;gap:3px 8px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.sign{margin-top:12px}}`;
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
  let first=true;
  for(const o of r.offerings){
   if(!Array.isArray(o.equivalents)||o.equivalents.length>100)throw Error("تعداد معادل نامعتبر.");
   for(const e of o.equivalents.length?o.equivalents:[{}]){
    if(rows.length>3000)throw Error("تعداد ردیف‌های اکسل بیش از حد مجاز است.");
    rows.push([r.number??i+1,[first?text(r.firstRowNote):"",text(r.notes),o.pending?"نیازمند تکمیل یا تأیید":""].filter(Boolean).join("؛ "),text(r.course),text(e.title),text(e.type),text(e.programCode),credits(r.credits),capacity(o.mainCapacity),capacity(e.capacity),text(o.familyName),text(o.givenName),text(o.examDate),text(o.examTime),text(o.day),text(o.time)]);
    first=false;
   }
  }
 }
 return make([["واحدچی","گزارش برنامه درسی آموزش"],["وضعیت","پیش‌نویس؛ نیازمند تأیید"],["نیمسال",text(m.term)],["رشته",text(m.major)],["مقطع",text(m.degree)],["گرایش",text(m.track)],["کد رشته / گروه",text(m.programCode)],["مدیر گروه",text(m.headName)],["نسخه",text(m.version)],["ردیف‌های منطقی",report.rows.length],["ردیف‌های اکسل",rows.length-1],...completeness,["توضیح بازبینی","شمارش موارد خالی به معنی الزامی بودن آن‌ها یا تأیید گزارش نیست؛ امتحان برخی دروس ممکن است اختیاری باشد."],["راهنما","خانه خالی یعنی نامشخص؛ صفر ظرفیت معتبر است. ردیف‌های تکراری متعلق به معادل‌ها یا ارائه‌های یک درس هستند؛ ظرفیت اصلی را به ازای معادل جمع نکنید."],["تأیید مدیر گروه",""],["تأیید آموزش",""]],rows,[10,42,38,38,20,20,20,18,18,26,24,18,16,20,24],"گزارش آموزش");
}
if(typeof module!=="undefined"&&module.exports)module.exports={buildEducationReport,renderEducationReport,exportEducationFiles,summarizeEducationReport};
