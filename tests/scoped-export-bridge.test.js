"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs");
const bridge=require("../src/scoped-export-bridge");
const http=process.argv.includes("--http-snapshot");
const base={schema:"scoped-report-v1",space:"a",term:"t",termLabel:"Synthetic",file:"a1",fileLabel:"Program A",revision:12,termRevision:1,fileRevision:8,archived:false,publicationAllowed:false,demand:[]};
const main={file:"a1",course:"c1",name:"=Main <course>",theory100:100,practical100:0,kind:"main",seats:0,cohortLabel:"Entry A"},equiv={file:"a2",course:"c2",name:"Equivalent course",theory100:150,practical100:0,kind:"equivalent",seats:null,cohortLabel:"Entry B"};
const a={id:"s1",day:0,startMinute:480,endMinute:600,instructor:"Synthetic teacher",room:"Room A",component:"c1",courses:[{file:"a1",course:"c1"},{file:"a2",course:"c2"}],coverageUnknown:false};
const b={...a,id:"s2",startMinute:600,endMinute:720,component:"c2",courses:[{file:"a2",course:"c2"}]};
const studentPart=p=>({file:p.file,course:p.course,name:p.name,theory100:p.theory100,practical100:p.practical100,cohortLabel:p.cohortLabel});
const sample={education:{...base,audience:"education",offerings:[{id:"g1",physicalCapacity:30,participants:[main,equiv],sessions:[a,b],components:[{id:"c1",activeDraftSessions:1},{id:"c2",activeDraftSessions:1}]}],demand:[{course:"c1",name:main.name,theory100:100,practical100:0,requested:2}]},student:{...base,audience:"student",offerings:[{id:"g1",participants:[studentPart(main)],sessions:[{...a,courses:[a.courses[0]]}]}]},student2:{...base,file:"a2",fileLabel:"Program B",audience:"student",offerings:[{id:"g1",participants:[studentPart(equiv)],sessions:[{...a,courses:[a.courses[1]]},b]}]}};
const {education,student,student2}=http?JSON.parse(fs.readFileSync(0,"utf8")):sample;
const report=bridge.educationModel(education);assert.equal(report.rows.length,2);assert.equal(report.rows[0].offerings.length,2);assert.equal(report.rows[0].offerings[0].mainCapacity,0);assert.equal(report.rows[0].offerings[0].equivalents[0].capacity,null);assert.equal(report.rows[0].offerings[0].familyName,http?"Synthetic Family":"");assert.equal(report.rows[0].offerings[1].mainCapacity,null);assert.ok(report.rows[1].id.startsWith("pending:"));
const edu=bridge.educationFiles(education),sheet=edu.workbookParts().get("xl/worksheets/sheet2.xml");
assert.ok(!edu.workbookParts().has("xl/worksheets/sheet1.xml"));assert.equal([...edu.workbookParts().get("xl/workbook.xml").matchAll(/<sheet /g)].length,1);assert.match(edu.workbookParts().get("xl/workbook.xml"),/localSheetId="0"/);assert.match(sheet,/کنترل تکمیل اطلاعات و مشخصات گزارش/);
assert.ok(sheet.includes('O1')&&sheet.includes('rightToLeft="1"')&&sheet.includes('=Main &lt;course&gt;')&&sheet.includes('r="H8" s="4"><v>0</v>')&&!sheet.includes("<f>"));assert.ok(sheet.includes('mergeCell ref="H6:I6"')&&sheet.includes('paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"')&&sheet.includes('&amp;P'));assert.ok(edu.workbookParts().get("xl/workbook.xml").includes("_xlnm.Print_Titles"));if(http){assert.equal(report.metadata.programCode,"0017");assert.equal(report.rows[0].offerings[0].examTime,"09:30");assert.equal(report.rows[0].offerings[0].equivalents[0].programCode,"0009");assert.equal(report.rows[1].offerings[0].mainCapacity,0);assert.ok(sheet.includes("0017")&&sheet.includes("0009")&&sheet.includes("Synthetic Family"));}assert.deepEqual([...edu.xlsx().slice(0,4)],[80,75,3,4]);
// Missing or partly entered exam fields never block the weekly schedule.
for(const [examDate,examTime] of [[null,null],["1405/01/01",null],[null,"09:30"]]){
 const e=structuredClone(education);
 for(const g of e.offerings)g.details={...(g.details||{}),examDate,examTime};
 const model=bridge.educationModel(e);
 assert.equal(model.rows[0].offerings[0].examDate,examDate??"");assert.equal(model.rows[0].offerings[0].examTime,examTime??"");
 const files=bridge.educationFiles(e);assert.ok(files.xlsx().length>0);
 const s=structuredClone(student);for(const g of s.offerings)g.details={examDate,examTime};
 assert.deepEqual(bridge.studentModel(s),bridge.studentModel(student));
 assert.deepEqual(bridge.studentFiles(s).xlsx(),bridge.studentFiles(student).xlsx());
}
const st=bridge.studentModel(student),st2=bridge.studentModel(student2);assert.equal(st.days.length,7);assert.equal(st.days[0].classes.length,1);assert.equal(st2.days[0].classes.length,2);assert.equal(st2.days[0].classes[0].group,st2.days[0].classes[1].group);assert.equal(st2.days[0].classes[0].theoryCredits,1.5);assert.equal(st2.days[0].classes[0].segments.length,0);
if(http){assert.equal(st.scope,"Engineering · Bachelor · Systems");assert.equal(st.days[0].classes[0].group,"007");assert.equal(st.days[0].classes[0].groupProvisional,false);assert.equal(st2.days[0].classes[0].groupProvisional,true);}
const scopedStudent={...student,header:{major:"Engineering",degree:"Bachelor",track:"Systems"}};
const studentFile=bridge.studentFiles(scopedStudent),svg=studentFile.svg();assert.ok(svg.includes("=Main &lt;course&gt;")&&!svg.includes("Equivalent course"));assert.ok(svg.includes("Engineering · Bachelor · Systems"));assert.deepEqual([...studentFile.xlsx().slice(0,4)],[80,75,3,4]);
const studentSheet=studentFile.workbookParts().get("xl/worksheets/sheet2.xml");assert.match(studentSheet,/rightToLeft="1"/);assert.match(studentSheet,/autoFilter ref="A5:M/);assert.match(studentSheet,/رشته \/ مقطع \/ گرایش: Engineering · Bachelor · Systems/);assert.match(studentSheet,/=Main &lt;course&gt;/);assert.match(studentSheet,/ySplit="5" topLeftCell="A6"/);assert.match(studentFile.workbookParts().get("xl/workbook.xml"),/_xlnm.Print_Titles/);assert.match(studentFile.workbookParts().get("xl/workbook.xml"),/\$1:\$5/);assert.doesNotMatch(studentSheet,/<f(?:\s|>)/);
assert.ok(![...studentFile.workbookParts().values(),svg].some(s=>s.includes("PRIVATE_")||s.includes("Synthetic Family")||s.includes("0009")||s.includes("0017")));assert.ok(![...edu.workbookParts().values()].some(s=>s.includes("PRIVATE_APPROVAL")||s.includes("PRIVATE_EVIDENCE")));
assert.throws(()=>bridge.studentModel({...student,publicationAllowed:true}));assert.throws(()=>bridge.studentModel(education));
const overlap=structuredClone(student);const other=structuredClone(overlap.offerings[0]);other.id+="x";other.sessions[0].id+="x";overlap.offerings.push(other);const model=bridge.studentModel(overlap);assert.equal(model.days[0].lanes,2);assert.notEqual(model.days[0].classes[0].lane,model.days[0].classes[1].lane);
const midnight=structuredClone(student);midnight.offerings[0].sessions[0].startMinute=1320;midnight.offerings[0].sessions[0].endMinute=1440;assert.equal(bridge.studentModel(midnight).days[0].classes[0].end,"24:00");
const repeated=structuredClone(education);repeated.offerings[0].participants[1].seats=17;
const extra={...repeated.offerings[0].participants[1],course:"different-equivalent",file:"another-file",seats:0};repeated.offerings[0].participants.push(extra);
const repeatedSheet=bridge.educationFiles(repeated).workbookParts().get("xl/worksheets/sheet2.xml");
assert.ok(repeatedSheet.includes('r="I8" s="4"><v>17</v>')&&repeatedSheet.includes('r="I9" s="4"><v>0</v>'));
for(const cell of ["H9","H10","H11","I10","I11"])assert.ok(repeatedSheet.includes('r="'+cell+'" s="4" t="inlineStr"'));
const capacityLabel="ظرفیت فیزیکی گروه: ";
assert.equal(repeatedSheet.split(capacityLabel).length,2,"physical capacity printed once for the group");
assert.ok(repeatedSheet.includes(capacityLabel+"30"));
for(const [capacity,label] of [[0,"0"],[null,"نامشخص"]]){
 const scenario=structuredClone(education);scenario.offerings[0].physicalCapacity=capacity;
 assert.ok(bridge.educationFiles(scenario).workbookParts().get("xl/worksheets/sheet2.xml").includes(capacityLabel+label));
}
assert.ok(!svg.includes(capacityLabel));
const unknown=structuredClone(education);unknown.demand[0].requested=null;assert.match(bridge.educationModel(unknown).rows[1].notes,/تقاضا نامشخص/);
const headcount=structuredClone(education);Object.assign(headcount.demand[0],{mode:"students",requested:null,requestedStudents:70,knownSeats:30,unknownSeatGroups:0});let demandReport=bridge.educationModel(headcount);assert.equal(demandReport.rows.length,2);assert.match(demandReport.rows[1].id,/^headcount:/);assert.match(demandReport.rows[1].notes,/تعداد دانشجو: 70/);assert.match(demandReport.rows[1].notes,/نیاز باقی‌مانده: 40/);assert.equal(demandReport.rows[1].offerings[0].mainCapacity,null);headcount.demand[0].unknownSeatGroups=1;assert.match(bridge.educationModel(headcount).rows[1].notes,/نیاز باقی‌مانده: نامشخص/);headcount.demand[0].requested=2;assert.throws(()=>bridge.educationModel(headcount),/Invalid student demand/);
assert.throws(()=>bridge.educationModel({...unknown,demand:[{...unknown.demand[0],requested:1000000}]}));
// Long notes must remain editable without creating extra physical allocations.
{
 const {scopedPrintWorkbook}=require("../src/scoped-print-workbook");
 const heading=Array(15).fill("عنوان"),line=Array(15).fill("");
 const notes="=SUM(A1:A2) "+"دَرس آزمایشی ".repeat(120)+"\n".repeat(42)+"پایان";
 line[0]=1;line[1]=notes;line[5]="0007";line[7]=30;line[8]=0;
 const parts=scopedPrintWorkbook([["ردیف‌های اکسل",1]],[heading,line],Array(15).fill(20),"آموزش").workbookParts();
 const xml=parts.get("xl/worksheets/sheet2.xml");
 assert.match(xml,/ادامه 1/);
 const cells=[...xml.matchAll(/<c r="B(\d+)" s="4" t="inlineStr"><is><t xml:space="preserve">([^<]*)<\/t>/g)];
 assert.equal(cells.map(match=>match[2]).join(""),notes);
 assert.equal([...xml.matchAll(/r="[HI]\d+" s="4"><v>/g)].length,2);
 assert.equal(xml.split("0007").length,2);
 assert.doesNotMatch(xml,/<f(?:\s|>)/);
 assert.ok([...xml.matchAll(/ ht="(\d+)"/g)].every(m=>Number(m[1])<=400));
 assert.ok(parts.get("xl/workbook.xml").includes("$O$"+(8+cells.length)));
}

 // Reject malformed external projections independently of the server; preserve
 // confirmed zero-seat and untimed pending coordination in education only.
 {
  const e={id:"synthetic-external",course:"c1",name:"Synthetic external",theory100:50,practical100:50,direction:"outbound",status:"confirmed",resourceBooking:false,day:0,startMinute:600,endMinute:675,requestedSeats:12,reservedSeats:0};
  const edu=e=>bridge.educationModel({...education,externalDeliveries:e});
  const stu=e=>bridge.studentModel({...student,externalDeliveries:e});
  assert.ok(edu([e]).rows.some(r=>r.id==="external:"+e.id&&r.notes.includes("رزرو گزارش‌شده 0")));
  assert.ok(stu([e]).days[0].classes.some(c=>c.id==="external:"+e.id));
  const pending={...e,status:"pending",day:null,startMinute:null,endMinute:null,reservedSeats:null};
  assert.ok(edu([pending]).rows.some(r=>r.id==="external:"+e.id));
  assert.throws(()=>stu([pending]));
  for(const records of [null,{},[null],[e,e],Array.from({length:1001},(_,i)=>({...e,id:"ext-"+i})),
   ...[{id:""},{course:""},{day:7},{day:null},{startMinute:-1},{endMinute:600},{endMinute:1441},{resourceBooking:true},{theory100:0.5}].map(o=>[{...e,...o}])]){
   assert.throws(()=>edu(records));assert.throws(()=>stu(records));
  }
  for(const patch of [{requestedSeats:-1},{reservedSeats:13},{reservedSeats:1.5},{status:"pending",reservedSeats:0}])assert.throws(()=>edu([{...e,...patch}]));
  const collision=structuredClone(student);collision.offerings[0].sessions[0].id="external:"+e.id;
  assert.throws(()=>bridge.studentModel({...collision,externalDeliveries:[e]}));
 }

// Footer sections use canonical left-to-right control order for spreadsheet readers.
assert.ok(sheet.includes("<oddFooter>&amp;Lصفحه &amp;P از &amp;N&amp;Rواحدچی — پیش‌نویس</oddFooter>"));

// Long student labels retain text and day-filter membership without duplicating numeric credits.
{
 const {scopedStudentWorkbook}=require("../src/scoped-print-workbook");
 const label="دَرس آزمایشی ".repeat(110),heading=Array(13).fill("عنوان"),line=["شنبه",label,"استاد","007","", "08:00","10:00",1.5,0,"","","","پیش‌نویس"];
 const parts=scopedStudentWorkbook([["ترم","آزمایشی"],["تعداد کلاس",1]],[heading,line],Array(13).fill(20),"کلاس‌ها").workbookParts(),xml=parts.get("xl/worksheets/sheet2.xml");
 const chunks=[...xml.matchAll(/<c r="B(\d+)" s="3" t="inlineStr"><is><t xml:space="preserve">([^<]*)<\/t>/g)].filter(m=>Number(m[1])>=6);
 assert.equal(chunks.map(x=>x[2]).join(""),label);assert.ok(chunks.length>1);
 for(const [,n] of chunks)assert.ok(xml.includes('<c r="A'+n+'" s="3" t="inlineStr"><is><t xml:space="preserve">شنبه</t>'));
 assert.equal([...xml.matchAll(/r="H\d+" s="3"><v>1\.5<\/v>/g)].length,1);
 assert.match(xml,/ادامه ردیف 6/);assert.match(xml,/007/);
}

// A forced RTL order visually reverses time ranges in printed spreadsheets.
// Check each cell's resolved style, including alternating student day bands.
if(!http){
 const schedule=structuredClone(sample.student),office=structuredClone(sample.education);
 for(const snapshot of [schedule,office]){
  const session=snapshot.offerings[0].sessions[0];
  session.teachingMinutes=100;
  session.teachingSegments=[{startMinute:480,endMinute:530,kind:"theory"},{startMinute:550,endMinute:600,kind:"theory"}];
 }
 schedule.offerings[0].sessions.push({...schedule.offerings[0].sessions[0],day:1,id:"tomorrow"});
 office.offerings[0].details={examDate:"1405/01/01",examTime:"09:30"};
 const check=(files,times,labels)=>{
  const parts=files.workbookParts(),sheet=parts.get("xl/worksheets/sheet2.xml");
  const styles=parts.get("xl/styles.xml").match(/<cellXfs count="(\d+)">(.+?)<\/cellXfs>/);
  const formats=styles[2].match(/<xf .*?<\/xf>/g);
  assert.equal(formats.length,Number(styles[1]));
  const style=ref=>formats[Number(sheet.match(new RegExp('<c r="'+ref+'" s="(\\d+)"'))[1])];
  for(const ref of times)assert.match(style(ref),/readingOrder="1"/,ref);
  for(const ref of labels)assert.match(style(ref),/readingOrder="2"/,ref);
  assert.match(sheet,/rightToLeft="1"/);
  return {sheet,style};
 };
 const educationPrint=check(bridge.educationFiles(office),["L8","M8","O8"],["B8","N8","O6"]);
 assert.ok(educationPrint.sheet.includes("تدریس:\n08:00–08:50\n09:10–10:00"));
 assert.match(educationPrint.sheet,/<row r="7" ht="44"/);
 assert.ok(educationPrint.sheet.includes("08:00 – 10:00")&&educationPrint.sheet.includes("1405/01/01"));
 const studentPrint=check(bridge.studentFiles(schedule),["F6","G6","K6","F7","G7","K7"],["B6","B7","K5"]);
 assert.ok(studentPrint.sheet.includes("08:00–08:50 / 09:10–10:00"));
 assert.match(studentPrint.style("K6"),/fillId="3"/);
 assert.match(studentPrint.style("K7"),/fillId="0"/);
}
console.log("Scoped export bridge checks passed ("+(http?"actual synthetic HTTP projection":"fixture")+")");
