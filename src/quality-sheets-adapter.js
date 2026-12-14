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
