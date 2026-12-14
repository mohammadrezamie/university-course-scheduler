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
