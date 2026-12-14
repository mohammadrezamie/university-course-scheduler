const {parseWorkspace}=require("../src/sheets-adapter");
const {createScheduler}=require("../src/scheduler");
function runAdapterTests(parseWorkspace,engine){
 const tabs={
 "ترم‌ها":[["شناسه ترم","شناسه قوانین","وضعیت"],["T","P","آزمایشی"]],
 "قوانین":[["شناسه قوانین","عنوان قاعده","مقدار","وضعیت"],...Object.entries({"شروع روز":"08:00","پایان روز":"18:30","شروع وقفه":"12:10","پایان وقفه":"12:40","تدریس نظری به ازای واحد":"۵۰","تدریس عملی به ازای واحد":100}).map(([k,v])=>["P",k,v,"تأیید آزمایشی"])],
 "دروس":[["شناسه درس","نام درس","واحد نظری","واحد عملی","نوع درس"],["C","درس نمونه",3,0,"نظری"]],
 "نیازسنجی":[["شناسه ترم","شناسه درس","کلاس موردنیاز"],["T","C","۲"]],
 "استادان":[["شناسه استاد","نام نمایشی","نوع همکاری","گروه آموزشی","سقف واحد"],["I","نمونه","نامشخص","گروه نمونه",""]],
 "دروس استادان":[["شناسه استاد","شناسه درس","وضعیت صلاحیت"],["I","C","تأیید آزمایشی"]],
 "حضور استادان":[["شناسه ترم","شناسه استاد","روز","شروع","پایان","وضعیت"],["T","I","دوشنبه","۱۵:۰۰",0.7708333333333334,"تأیید آزمایشی"]],
 "بازه‌های کلاس":[["شناسه قوانین","شناسه بازه","نوع درس","واحد نظری","واحد عملی","شروع اشغال","پایان اشغال","دقیقه تدریس","وضعیت"],["P","S","نظری",3,0,"16:00","18:30",150,"نمونه اولیه"]],
 "بخش‌های تدریس":[["شناسه قوانین","شناسه بازه","شماره بخش","شروع","پایان"],["P","S",1,"16:00","18:30"]],
 "کلاس‌ها و منابع":[["شناسه منبع","عنوان","نوع","ظرفیت","وضعیت"],["R","منبع نمونه","نظری","","آزمایشی"]],
 "تخصیص‌ها":[["شناسه کلاس","شناسه ترم","شناسه درس","شناسه استاد","روز","شناسه بازه","شناسه منبع","وضعیت","قفل","نسخه"],["X","T","C","I","دوشنبه","S","R","پیش‌نویس","خیر",1]]};
 const opts={demo:true,days:["دوشنبه"]};let n=0;
 const test=(label,fn)=>{if(!fn())throw Error(label);n++};
 const clone=()=>JSON.parse(JSON.stringify(tabs));const throws=fn=>{try{fn();return false}catch{return true}};
 const w=parseWorkspace(tabs,"T",opts);
 test("local digits and numeric time",()=>w.instructors[0].availability[0].start==="15:00"&&w.instructors[0].availability[0].end==="18:30");
 test("demand and existing allocation",()=>engine(w).demand("C").remaining===1&&engine(w).audit()[0].ok);
 test("physical row index",()=>w.sections[0].row===2);
 test("no invented room availability",()=>engine(w).audit()[0].warnings.some(x=>x.code==="ROOM_UNCONFIRMED"));
 test("demo not accepted in production",()=>throws(()=>parseWorkspace(tabs,"T",{...opts,demo:false})));
 test("duplicate demand rejected",()=>{const t=clone();t["نیازسنجی"].push(t["نیازسنجی"][1]);return throws(()=>parseWorkspace(t,"T",opts))});
 test("missing header rejected",()=>{const t=clone();t["دروس"][0][2]="";return throws(()=>parseWorkspace(t,"T",opts))});
 test("unknown eligibility reference rejected",()=>{const t=clone();t["دروس استادان"][1][1]="bad";return throws(()=>parseWorkspace(t,"T",opts))});
 test("unconfirmed availability blocks",()=>{const t=clone();t["حضور استادان"][1][5]="نامشخص";return !engine(parseWorkspace(t,"T",opts)).audit()[0].ok});
 test("room availability mapping",()=>{const t=clone();t["حضور منابع"]=[["شناسه ترم","شناسه منبع","روز","شروع","پایان","وضعیت"],["T","R","دوشنبه","08:00","18:30","تأیید آزمایشی"]];const w=parseWorkspace(t,"T",{...opts,requireConfirmedRoom:true});return engine(w).audit()[0].ok&&!engine(w).audit()[0].warnings.some(x=>x.code==="ROOM_UNCONFIRMED")});
 test("size mapping enforces capacity",()=>{const t=clone();t["اندازه کلاس"]=[["شناسه ترم","شناسه درس","تعداد دانشجویان هر کلاس"],["T","C",40]];t["کلاس‌ها و منابع"][1][3]=20;return engine(parseWorkspace(t,"T",opts)).audit()[0].errors.some(x=>x.code==="CAPACITY")});
 test("cohort rules mapped",()=>{const t=clone();t["ورودی‌ها"]=[["شناسه ورودی"],["G"]];t["دروس ورودی‌ها"]=[["شناسه درس","شناسه ورودی","سیاست تداخل"],["C","G","قطعی"]];return parseWorkspace(t,"T",opts).courseCohorts[0].policy==="hard"});
 test("unresolved cohort draft allowed only in demo",()=>{const t=clone();t["ورودی‌ها"]=[["شناسه ورودی"],["G"]];t["دروس ورودی‌ها"]=[["شناسه درس","شناسه ورودی","سیاست تداخل"],["C","G","نیازمند تعیین"]];return parseWorkspace(t,"T",opts).courseCohorts.length===0});
 const aliasTab=(rows)=>[["شناسه درس","نام جایگزین","چارت","وضعیت تطبیق"],...rows];
 test("approved alias uses canonical demand and eligibility",()=>{const t=clone();t["نام‌های جایگزین"]=aliasTab([["C","درس قدیمی","قدیم","تأیید آزمایشی"]]);t["نیازسنجی"][1][1]="درس قدیمی";t["دروس استادان"][1][1]="درس قدیمی";const w=parseWorkspace(t,"T",opts);return w.courses.length===1&&w.courses[0].demand===2&&w.instructors[0].eligible[0]==="C"&&engine(w).audit()[0].ok});
 test("canonical and alias duplicate demand rejected",()=>{const t=clone();t["نام‌های جایگزین"]=aliasTab([["C","قدیمی","قدیم","تأیید آزمایشی"]]);t["نیازسنجی"].push(["T","قدیمی",2]);return throws(()=>parseWorkspace(t,"T",opts))});
 test("unapproved alias rejected",()=>{const t=clone();t["نام‌های جایگزین"]=aliasTab([["C","قدیمی","قدیم","نیازمند تأیید"]]);t["نیازسنجی"][1][1]="قدیمی";return throws(()=>parseWorkspace(t,"T",opts))});
 test("ambiguous alias requires curriculum",()=>{const t=clone();t["دروس"].push(["D","نمونه دوم",3,0,"نظری"]);t["نام‌های جایگزین"]=aliasTab([["C","مشترک","قدیم","تأیید آزمایشی"],["D","مشترک","جدید","تأیید آزمایشی"]]);t["نیازسنجی"][1][1]="مشترک";if(!throws(()=>parseWorkspace(t,"T",opts)))return false;t["نیازسنجی"][0].push("چارت");t["نیازسنجی"][1].push("جدید");const w=parseWorkspace(t,"T",opts);return w.courses.find(c=>c.id==="D").demand===2});
 test("ambiguous same curriculum rejected",()=>{const t=clone();t["دروس"].push(["D","نمونه دوم",3,0,"نظری"]);t["نام‌های جایگزین"]=aliasTab([["C","مشترک","قدیم","تأیید آزمایشی"],["D","مشترک","قدیم","تأیید آزمایشی"]]);return throws(()=>parseWorkspace(t,"T",opts))});
 test("blank independent timing rules produce provisional slots",()=>{const t=clone();t["قوانین واحدی"]=[["شناسه قوانین","واحد نظری","پایان مجاز","شروع وقفه","پایان وقفه","بدون وقفه"],["P",1,"","","",""],["P",2,"","","",""]];const w=parseWorkspace(t,"T",opts);const two=w.profile.slots.filter(s=>s.theoryCredits===2);return two[0].start==="08:00"&&two[1].start==="09:40"&&two.every(s=>s.provisional)&&engine(w).audit()[0].ok});
 test("independent confirmed break",()=>{const t=clone();t["قوانین واحدی"]=[["شناسه قوانین","واحد نظری","پایان مجاز","شروع وقفه","پایان وقفه","بدون وقفه"],["P",2,"18:30","11:20","11:50","خیر"]];const w=parseWorkspace(t,"T",opts);const two=w.profile.slots.filter(s=>s.theoryCredits===2);return two[2].start==="11:50"&&!two[2].provisional&&engine(w).audit()[0].ok});
 test("blank base optional rules retain draft",()=>{const t=clone();t["قوانین"]=t["قوانین"].filter(r=>r[1]!=="پایان روز");const w=parseWorkspace(t,"T",opts);return w.profile.missingBaseRules.includes("پایان روز")&&engine(w).audit()[0].warnings.some(x=>x.code==="TIMING_PROVISIONAL")});
 test("all seven days default",()=>parseWorkspace(tabs,"T",{demo:true}).profile.days.length===7);
 test("external group stored",()=>{const t=clone();t["استادان"][0].push("دریافتی از گروه دیگر");t["استادان"][1].push("بله");return parseWorkspace(t,"T",opts).instructors[0].external===true});
 test("external group name required",()=>{const t=clone();t["استادان"][0].push("دریافتی از گروه دیگر");t["استادان"][1].push("بله");t["استادان"][1][3]="";return throws(()=>parseWorkspace(t,"T",opts))});
 test("entry ranges retained",()=>{const t=clone();t["نام‌های جایگزین"]=[["شناسه درس","نام جایگزین","چارت","وضعیت تطبیق","از ورودی","تا ورودی"],["C","قدیمی","قدیم","تأیید آزمایشی","","۱۴۰۲"]];return parseWorkspace(t,"T",opts).aliases[0].entryThrough==="1402"});
 return n;
}
console.log(runAdapterTests(parseWorkspace,createScheduler)+" adapter tests passed");
