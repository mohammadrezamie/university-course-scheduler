const {intakeSchema,createIntakeModel}=require("../src/intake");
const {parseWorkspace}=require("../src/sheets-adapter");
const {createScheduler}=require("../src/scheduler");
function intakeTests(createIntakeModel,intakeSchema,parse,engine){
 const model=createIntakeModel({parse,engine}),schemas=intakeSchema(),tabs={"ترم‌ها":[["شناسه ترم","شناسه قوانین","وضعیت"],["T","P","آزمایشی"]],"قوانین":[["شناسه قوانین","عنوان قاعده","مقدار","وضعیت"],...Object.entries({"شروع روز":"08:00","پایان روز":"18:30","شروع وقفه":"12:10","پایان وقفه":"12:40","تدریس نظری به ازای واحد":50,"تدریس عملی به ازای واحد":100}).map(([k,v])=>["P",k,v,"تأیید آزمایشی"])],"بازه‌های کلاس":[["شناسه قوانین","شناسه بازه","نوع درس","واحد نظری","واحد عملی","شروع اشغال","پایان اشغال","دقیقه تدریس","وضعیت"],["P","S","نظری",3,0,"16:00","18:30",150,"نمونه اولیه"]],"بخش‌های تدریس":[["شناسه قوانین","شناسه بازه","شماره بخش","شروع","پایان"],["P","S",1,"16:00","18:30"]],"کلاس‌ها و منابع":[["شناسه منبع","عنوان","نوع","ظرفیت","وضعیت"]],"تخصیص‌ها":[["شناسه کلاس","شناسه ترم","شناسه درس","شناسه استاد","روز","شناسه بازه","شناسه منبع","وضعیت","قفل","نسخه"]]};
 for(const s of Object.values(schemas))tabs[s.tab]=[[...(s.term?["شناسه ترم"]:s.profile?["شناسه قوانین"]:[]),...s.fields.map(x=>x[0]),...(s.derived||[])]];
 let w=tabs,n=0;const opts={demo:true},save=(table,values,row=null)=>{const out=model.apply(w,"T",opts,{table,values,row});w=out.tabs;return out;};const test=(label,fn)=>{if(!fn())throw Error(label);n++};const throws=fn=>{try{fn();return false}catch{return true}};
 test("empty pilot",()=>model.describe(w,"T",opts).workspace.courses.length===0);
 test("course derived type",()=>save("courses",["C","101","نمونه","۳","0"]).changes[5]==="نظری");
 test("instructor",()=>save("instructors",["I","استاد نمونه","هیئت علمی","","","خیر"]).row===2);
 test("eligibility",()=>save("eligibility",["I","C","تأیید آزمایشی",""]).row===2);
 test("availability",()=>save("availability",["I","دوشنبه","15:00","18:30","تأیید آزمایشی"]).row===2);
 test("demand",()=>save("demand",["C","2"]).row===2&&model.describe(w,"T",opts).demand[0].required===2);
 test("timing blank permitted",()=>save("timing",["1","","","",""]).row===2);
 test("candidate available",()=>engine(model.describe(w,"T",opts).workspace).candidates("C").results.length>0);
 test("duplicate demand blocked",()=>throws(()=>save("demand",["C","3"])));
 test("edit demand",()=>save("demand",["C","3"],2).row===2&&model.describe(w,"T",opts).demand[0].required===3);
 test("invalid time blocked",()=>throws(()=>save("availability",["I","دوشنبه","18:30","15:00","تأیید آزمایشی"])));
 test("immutable course id",()=>throws(()=>save("courses",["D","101","نمونه","3","0"],2)));
 test("real mode blocked",()=>throws(()=>model.describe(w,"T",{demo:false})));
 test("cross term blocked",()=>{const x=JSON.parse(JSON.stringify(w));x["ترم‌ها"].push(["T2","P","آزمایشی"]);return throws(()=>model.describe(x,"T",opts))});
 test("external department required",()=>throws(()=>save("instructors",["X","نمونه","نامشخص","","","بله"])));
 w["تخصیص‌ها"].push(["A","T","C","I","دوشنبه","S","","پیش‌نویس","خیر",1]);
 test("input edit cannot invalidate existing class",()=>throws(()=>save("eligibility",["I","C","نامشخص",""],2)));
 return n;
}
console.log(intakeTests(createIntakeModel,intakeSchema,parseWorkspace,createScheduler)+" intake tests passed");
