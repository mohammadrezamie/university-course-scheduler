const {createSyntheticPilotApi,createMultiTermDemoApi}=require("../src/demo-api");
const deps=Object.assign({},require("../src/slot-rules"),require("../src/sheets-adapter"),require("../src/scheduler"),require("../src/intake"),require("../src/assignment-service"),require("../src/proposal-service"),require("../src/quality"),require("../src/quality-sheets-adapter"),require("../src/quality-intake"),require("../src/planner"),require("../src/student-export"),require("../src/export-files"),require("../src/academic-scope"),require("../src/education-report"));
function demoTests(create,deps){const a=create(deps),term=a.schedulerPilotTerms()[0];let n=0;const t=(label,fn)=>{if(!fn())throw Error(label);n++};const read=()=>a.schedulerIntakeRead(term);
 t("synthetic 9 sections",()=>read().demand.reduce((n,x)=>n+x.required,0)===9);
 t("manual candidates",()=>a.schedulerRead(term,"C01").candidates.results.some(x=>x.instructor==="I01"&&x.slot==="S4"));
 let cmd={term,action:"create",assignment:{course:"C01",instructor:"I01",day:"Monday",slot:"S4",room:null}};
 t("manual assignment",()=>a.schedulerCommand(cmd).ok&&read().workspace.sections.length===1);
 t("conflict refused",()=>!a.schedulerCommand(cmd).ok);
 const p=a.schedulerPropose(term);t("proposal generation",()=>p.proposals.some(x=>x.ticket));
 const ticket=p.proposals.find(x=>x.ticket).ticket;
 t("proposal accepted",()=>a.schedulerAcceptProposal(ticket).ok&&read().workspace.sections.length>1);
 t("replay refused",()=>!a.schedulerAcceptProposal(ticket).ok);
 t("private assessment estimate",()=>a.schedulerQualityOverview(term).instructors[0].courses.some(c=>c.status==="estimated"));
 t("student export safe",()=>{const h=a.schedulerStudentExport(term);return h.includes("استاد فرضی الف")&&!h.includes("PAST-DEMO")});
 const snapshot=read();t("form save",()=>a.schedulerIntakeSave(term,{revision:snapshot.revision,table:"courses",row:null,values:["NEW","104","نمونه جدید","1","0"]}).ok&&read().workspace.courses.some(c=>c.id==="NEW"));
 t("stale form blocked",()=>{try{a.schedulerIntakeSave(term,{revision:snapshot.revision,table:"courses",row:null,values:["Z","105","نمونه","1","0"]});return false}catch{return true}});
 t("assessment save and recalculation",()=>{const q=a.schedulerQualityEntryRead(term),r=q.records.find(x=>x.values[0]==="I01");return a.schedulerQualityEntrySave(term,{revision:q.revision,row:r.row,values:r.values.map((x,i)=>i===4?"95":x)}).ok&&a.schedulerQualityOverview(term).instructors[0].overall.score>85});
 t("history identifies actor and before/after for all three write types",()=>{const h=a.schedulerHistory(term).events;return h.some(x=>x.action==="create"&&x.actor==="synthetic-admin"&&JSON.parse(x.before)===null&&JSON.parse(x.after).course==="C01")&&h.some(x=>x.action==="ویرایش ورودی"&&JSON.parse(x.after)[0]==="NEW")&&h.some(x=>x.source==="ارزیابی"&&JSON.parse(x.before)[4]==="85"&&JSON.parse(x.after)[4]==="95")});
 return n;}
console.log(demoTests(createSyntheticPilotApi,deps)+" synthetic pilot integration tests passed");

function multiTermTests(deps){
 const a=createMultiTermDemoApi(deps),id=a.schedulerPilotTerms()[0];let n=0;
 const test=(l,f)=>{if(!f())throw Error(l);n++};const fails=f=>{try{f();return false}catch{return true}};
 test("initial term seeded",()=>a.schedulerIntakeRead(id).workspace.courses.length===3);
 test("create new blank term",()=>{const r=a.schedulerAcademicSave(id,{action:"createTerm",name:"نیمسال دوم"});return r.ok&&a.schedulerIntakeRead(r.id).workspace.courses.length===0});const other=a.schedulerPilotTerms()[1];
 test("no seed evaluation copied",()=>a.schedulerQualityEntryRead(other).records.length===0);
 test("initial unchanged",()=>a.schedulerIntakeRead(id).workspace.courses.length===3);
 test("create scope",()=>a.schedulerAcademicSave(id,{action:"createProgram",major:"مهندسی برق",degree:"کارشناسی"}).ok);
 const pid=a.schedulerAcademicRead(id).programs[0].id;
 test("manual class",()=>a.schedulerCommand({term:id,action:"create",assignment:{course:"C01",instructor:"I01",day:"Monday",slot:"S4",room:null}}).ok);
 const sec=a.schedulerIntakeRead(id).workspace.sections[0].id;
 test("tag class",()=>a.schedulerAcademicSave(id,{action:"setSectionPrograms",section:sec,programs:[pid]}).ok);
 test("scope export",()=>a.schedulerStudentExport(id,false,[pid]).includes("استاد فرضی الف")&&!a.schedulerStudentExport(id,false,[""]).includes("استاد فرضی الف"));
 test("xlsx ZIP",()=>a.schedulerStudentExportFile(id,"xlsx",false,[pid]).bytes.slice(0,4).join(",")==="80,75,3,4");
 test("image SVG",()=>a.schedulerStudentExportFile(id,"svg",false,[pid]).text.includes("استاد فرضی الف"));
 test("no copied sections",()=>a.schedulerIntakeRead(other).workspace.sections.length===0);
 test("archive term",()=>a.schedulerAcademicSave(id,{action:"archiveTerm"}).ok&&a.schedulerSession(id).archived);
 test("archive write blocked",()=>fails(()=>a.schedulerCommand({term:id,action:"create",assignment:{course:"C01"}})));
 test("archived export readable",()=>a.schedulerStudentExport(id,false,[pid]).includes("استاد فرضی الف"));
 const cloned=a.schedulerAcademicSave(id,{action:"createTerm",name:"ترم با بانک دروس",copyCatalog:true}).id;
 const clone=a.schedulerIntakeRead(cloned).workspace;
 test("catalog copied explicitly",()=>clone.courses.length===3&&clone.instructors.length===3&&clone.aliases.length===1);
 test("no term-specific data copied",()=>clone.courses.every(c=>c.demand===0)&&clone.sections.length===0&&clone.instructors.every(i=>i.eligible.length===0&&i.availability.length===0)&&a.schedulerQualityEntryRead(cloned).records.length===0);
 test("catalog copy from archived preserves source",()=>a.schedulerSession(id).archived&&a.schedulerIntakeRead(id).workspace.sections.length===1);
 return n;
}
console.log(multiTermTests(deps)+" multi-term demo checks passed");
