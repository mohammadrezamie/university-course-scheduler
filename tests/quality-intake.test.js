const {createQualityIntake}=require("../src/quality-intake");
const {parseQualitySheets}=require("../src/quality-sheets-adapter");
const {createQualityModel}=require("../src/quality");
function runQualityIntakeTests(createQualityIntake,parse,createModel){
 const policy={demo:true,enabled:true,scales:{K:{min:0,max:100}},terms:["T"],sources:["S"]};
 const w={synthetic:true,instructors:[{id:"I"}],courses:[{id:"C"}]};
 let tabs={"معیارهای پیشنهادی":[["شناسه معیار","عنوان معیار","وزن","حداقل پاسخ","وضعیت"],["K","نمونه",100,5,"پیشنهادی"]],"ارزیابی تجمیعی":[["شناسه استاد","شناسه ترم","شناسه درس","شناسه معیار","میانگین","تعداد پاسخ","منبع","وضعیت اطمینان"]]};
 const m=createQualityIntake({parse,createModel});let n=0;const t=(l,f)=>{if(!f())throw Error(l);n++};const throws=f=>{try{f();return false}catch{return true}};
 const v=["I","T","C","K","۸۰","۱۰","S","تأیید آزمایشی"];
 const save=(values,row=null)=>{const a=m.apply(tabs,policy,w,{values,row});tabs=a.tabs;return a};
 t("save measured",()=>save(v).row===2&&m.describe(tabs,policy,w).model.score("I","C").score===80);
 t("duplicate blocked",()=>throws(()=>save(v)));
 t("edit blank mean",()=>save(v.map((x,i)=>i===4||i===5?"":x),2).row===2&&m.describe(tabs,policy,w).model.score("I","C").score===null);
 t("low sample unknown",()=>save(v.map((x,i)=>i===5?"2":x),2)&&m.describe(tabs,policy,w).model.score("I","C").score===null);
 t("range validation",()=>throws(()=>save(v.map((x,i)=>i===4?"101":x),2)));
 t("missing count",()=>throws(()=>save(v.map((x,i)=>i===5?"":x),2)));
 t("scope",()=>throws(()=>save(v.map((x,i)=>i===1?"OTHER":x),2)));
 t("nonpilot blocked",()=>throws(()=>m.describe(tabs,policy,{...w,synthetic:false})));
 t("disabled policy",()=>throws(()=>m.describe(tabs,{...policy,enabled:false},w)));
 t("unverified not scored",()=>save(v.map((x,i)=>i===7?"نامشخص":x),2)&&m.describe(tabs,policy,w).model.score("I","C").score===null);
 return n;
}
console.log(runQualityIntakeTests(createQualityIntake,parseQualitySheets,createQualityModel)+" assessment intake tests passed");
