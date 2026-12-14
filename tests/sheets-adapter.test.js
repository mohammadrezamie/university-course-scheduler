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
 return n;
}
console.log(runAdapterTests(parseWorkspace,createScheduler)+" adapter tests passed");
