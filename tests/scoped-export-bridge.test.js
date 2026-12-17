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
assert.ok(sheet.includes('O1')&&sheet.includes('rightToLeft="1"')&&sheet.includes('=Main &lt;course&gt;')&&sheet.includes('r="H8" s="4"><v>0</v>')&&!sheet.includes("<f>"));assert.ok(sheet.includes('mergeCell ref="H6:I6"')&&sheet.includes('paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"')&&sheet.includes('&amp;P'));assert.ok(edu.workbookParts().get("xl/workbook.xml").includes("_xlnm.Print_Titles"));if(http){assert.equal(report.metadata.programCode,"0017");assert.equal(report.rows[0].offerings[0].examTime,"09:30");assert.equal(report.rows[0].offerings[0].equivalents[0].programCode,"0009");assert.equal(report.rows[1].offerings[0].mainCapacity,0);assert.ok(sheet.includes("0017")&&sheet.includes("0009")&&sheet.includes("Synthetic Family"));}assert.deepEqual([...edu.xlsx().slice(0,4)],[80,75,3,4]);
const st=bridge.studentModel(student),st2=bridge.studentModel(student2);assert.equal(st.days.length,7);assert.equal(st.days[0].classes.length,1);assert.equal(st2.days[0].classes.length,2);assert.equal(st2.days[0].classes[0].group,st2.days[0].classes[1].group);assert.equal(st2.days[0].classes[0].theoryCredits,1.5);assert.equal(st2.days[0].classes[0].segments.length,0);
if(http){assert.equal(st.scope,"Engineering · Bachelor · Systems");assert.equal(st.days[0].classes[0].group,"007");assert.equal(st.days[0].classes[0].groupProvisional,false);assert.equal(st2.days[0].classes[0].groupProvisional,true);}
const studentFile=bridge.studentFiles(student),svg=studentFile.svg();assert.ok(svg.includes("=Main &lt;course&gt;")&&!svg.includes("Equivalent course"));assert.deepEqual([...studentFile.xlsx().slice(0,4)],[80,75,3,4]);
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
assert.throws(()=>bridge.educationModel({...unknown,demand:[{...unknown.demand[0],requested:1000000}]}));
console.log("Scoped export bridge checks passed ("+(http?"actual synthetic HTTP projection":"fixture")+")");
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

// VC-019: official education form has exactly one editable sheet. Keep review
// metadata on that sheet, but outside its print area; preserve all package links.
{
 const parts=edu.workbookParts(),book=parts.get("xl/workbook.xml"),rel=parts.get("xl/_rels/workbook.xml.rels");
 assert.equal([...book.matchAll(/<sheet\s/g)].length,1);
 assert.ok(!parts.has("xl/worksheets/sheet1.xml"));
 assert.doesNotMatch(parts.get("[Content_Types].xml"),/sheet1\.xml/);
 assert.doesNotMatch(rel,/sheet1\.xml/);
 assert.match(rel,/Id="rId2"[^>]*Target="worksheets\/sheet2\.xml"/);
 assert.match(book,/<sheet name="گزارش آموزش" sheetId="1" r:id="rId2"\/>/);
 assert.equal([...book.matchAll(/localSheetId="0"/g)].length,2);
 const printEnd=Number(book.match(/\$O\$(\d+)/)[1]);
 const sheetEnd=Number(sheet.match(/<dimension ref="A1:O(\d+)"/)[1]);
 assert.ok(sheetEnd>printEnd);
 assert.match(sheet,/بازبینی و مشخصات تکمیلی/);
 assert.match(sheet,/توضیح بازبینی/);
 assert.match(sheet,/ردیف‌های منطقی/);
 assert.match(sheet,/ردیف‌های اکسل/);
 assert.doesNotMatch(sheet,/<f(?:\s|>)/);
}

// Student XLSX uses the same safe projection, with day-group styling, wrapped
// editable cells, explicit print range and repeatable headings.
{
 const multi=structuredClone(student);
 const next=structuredClone(multi.offerings[0]);next.id+="day2";next.sessions[0].id+="day2";next.sessions[0].day=1;multi.offerings.push(next);
 const parts=bridge.studentFiles(multi).workbookParts(),xml=parts.get("xl/worksheets/sheet2.xml"),book=parts.get("xl/workbook.xml");
 assert.match(xml,/r="A2" s="3"/);assert.match(xml,/r="A3" s="4"/);
 assert.match(xml,/rightToLeft="1" showGridLines="0"/);
 assert.match(xml,/paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/);
 assert.match(book,/_xlnm.Print_Titles" localSheetId="1"/);
 assert.match(book,/\$A\$1:\$M\$3/);
 assert.match(parts.get("xl/styles.xml"),/wrapText="1" readingOrder="2"/);
 assert.match(parts.get("xl/worksheets/sheet1.xml"),/رشته \/ مقطع \/ گرایش/);
 assert.doesNotMatch(xml,/<f(?:\s|>)/);
 const empty=bridge.studentFiles({...student,offerings:[],externalDeliveries:[]}).workbookParts();
 assert.match(empty.get("xl/workbook.xml"),/\$A\$1:\$M\$1/);
}


// Native drawing structure, independently checked on a tiny synthetic image.
// No browser or real academic data required for these fast regression cases.
{
 const {brandWorkbook,BRAND_NAMES,zipScopedParts}=require("../src/scoped-print-workbook");
 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64");
 const marks=BRAND_NAMES.map(name=>({name,bytes:png}));
 const files=bridge.studentFiles(student),base=files.workbookParts();
 const branded=brandWorkbook(base,"student",marks),sheet=branded.get("xl/worksheets/sheet2.xml"),book=branded.get("xl/workbook.xml");
 assert.match(sheet,/mergeCell ref="A2:M2"/);assert.match(sheet,/نیمسال: /);
 assert.match(sheet,/ySplit="3" topLeftCell="A4"/);
 const dataRows=bridge.studentModel(student).days.flatMap(d=>d.classes).length;
 assert.match(book,new RegExp("\\$A\\$1:\\$M\\$"+(dataRows+4)+"<"));
 assert.match(book,/\$1:\$3/);
 assert.match(sheet,new RegExp('autoFilter ref="A3:M'+(dataRows+3)+'"'));
 assert.ok(sheet.indexOf("<autoFilter")<sheet.indexOf("<mergeCells"));
 const drawing=branded.get("xl/drawings/drawing1.xml"),anchors=[...drawing.matchAll(/<xdr:oneCellAnchor>([\s\S]*?)<\/xdr:oneCellAnchor>/g)];
 assert.equal(anchors.length,7);
 for(const [i,anchor] of anchors.entries()){
  assert.match(anchor[1],new RegExp("<xdr:row>"+(i?dataRows+3:0)+"</xdr:row>"));
  assert.ok(anchor[1].includes('name="'+BRAND_NAMES[i]+'"'));
  assert.ok(branded.get("xl/media/brand-"+BRAND_NAMES[i]+".png").equals(png));
 }
 assert.doesNotMatch(sheet,/<f(?:\s|>)/);
 assert.ok(!base.has("xl/drawings/drawing1.xml"),"Branding must not mutate the source workbook");
 assert.throws(()=>brandWorkbook(base,"student",marks.slice(1)),/Incomplete workbook brand/);
 assert.throws(()=>brandWorkbook(base,"student",marks.map((m,i)=>i===1?{...m,bytes:Buffer.alloc(40)}:m)),/Invalid brand PNG/);
 const educationParts=brandWorkbook(edu.workbookParts(),"education",marks.slice(0,1));
 assert.equal([...educationParts.get("xl/drawings/drawing1.xml").matchAll(/<xdr:oneCellAnchor>/g)].length,1);
 assert.match(educationParts.get("xl/worksheets/sheet2.xml"),/mergeCell ref="A1:M1"/);
 assert.equal(educationParts.get("xl/workbook.xml"),edu.workbookParts().get("xl/workbook.xml"));
 assert.deepEqual([...zipScopedParts(branded).subarray(0,4)],[80,75,3,4]);
 const empty=brandWorkbook(bridge.studentFiles({...student,offerings:[],externalDeliveries:[]}).workbookParts(),"student",marks);
 assert.match(empty.get("xl/workbook.xml"),/\$A\$1:\$M\$4/);
 assert.equal([...empty.get("xl/drawings/drawing1.xml").matchAll(/<xdr:oneCellAnchor>/g)].length,7);
}
