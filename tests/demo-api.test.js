const {createSyntheticPilotApi}=require("../src/demo-api");
const deps=Object.assign({},require("../src/slot-rules"),require("../src/sheets-adapter"),require("../src/scheduler"),require("../src/intake"),require("../src/assignment-service"),require("../src/proposal-service"),require("../src/quality"),require("../src/quality-sheets-adapter"),require("../src/quality-intake"),require("../src/planner"),require("../src/student-export"));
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
 return n;}
console.log(demoTests(createSyntheticPilotApi,deps)+" synthetic pilot integration tests passed");
