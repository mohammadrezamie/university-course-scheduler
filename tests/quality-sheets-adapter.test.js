const {parseQualitySheets}=require("../src/quality-sheets-adapter");
const {createQualityModel}=require("../src/quality");
function qualityAdapterTests(parseQualitySheets,createModel){
 const tabs={"معیارهای پیشنهادی":[["شناسه معیار","وزن","حداقل پاسخ","وضعیت"],["K","۱","۵","پیشنهادی"]],"ارزیابی تجمیعی":[["شناسه استاد","شناسه ترم","شناسه درس","شناسه معیار","میانگین","تعداد پاسخ","منبع","وضعیت اطمینان"],["I","T","C","K","۴٫۵","۱۰","S","تأیید آزمایشی"]]};
 const policy={demo:true,scales:{K:{min:1,max:5}},terms:["T"],sources:["S"]};let n=0;const test=(label,fn)=>{if(!fn())throw Error(label);n++};const clone=()=>JSON.parse(JSON.stringify(tabs));const throws=f=>{try{f();return false}catch{return true}};
 test("localized decimal",()=>parseQualitySheets(tabs,policy,createModel).score("I","C").score===87.5);
 test("blank aggregate stays unknown",()=>{const t=clone();t["ارزیابی تجمیعی"][1][4]="";t["ارزیابی تجمیعی"][1][5]="";return parseQualitySheets(t,policy,createModel).score("I","C").score===null});
 test("unapproved policy rejected",()=>throws(()=>parseQualitySheets(tabs,{...policy,demo:false},createModel)));
 test("unapproved criteria rejected",()=>throws(()=>parseQualitySheets(tabs,{...policy,demo:false,approved:true},createModel)));
 test("missing weight rejected",()=>{const t=clone();t["معیارهای پیشنهادی"][1][1]="";return throws(()=>parseQualitySheets(t,policy,createModel))});
 return n;
}
console.log(qualityAdapterTests(parseQualitySheets,createQualityModel)+" quality adapter tests passed");
