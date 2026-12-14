const {stableJson,createProposalService}=require("../src/proposal-service");
const {createScheduler}=require("../src/scheduler");
const fixture=require("../examples/synthetic-workspace.json");
function proposalTests(createProposalService,engine,fixture,stableJson){
 const copy=x=>JSON.parse(JSON.stringify(x));let w=copy(fixture),stamp="Q1",audit=[],writes=0,seq=0,time=100000,role=true,failWrite=false;const actor={id:"A"};let n=0;
 const repo={transaction(term,fn){return fn({read:()=>({workspace:copy(w),qualityStamp:stamp}),commitAll({sections,events}){if(failWrite)throw Error("failure");w.sections.push(...copy(sections));audit.push(...copy(events));writes++}})}};
 const auth=(a,t,op)=>role&&a.id==="A"&&t===w.term;const sign=x=>"test:"+x;const svc=createProposalService({repository:repo,engine,authorize:auth,sign,verify:(x,s)=>sign(x)===s,digest:x=>x,makeId:()=>`ID${++seq}`,now:()=>time,ttlMs:1000});
 const first={course:"C02",instructor:"I02",day:"Monday",slot:"S01",room:"R02"},second={...first,slot:"S02"};const issue=rows=>svc.issue(actor,w,stamp,rows);const test=(label,fn)=>{if(!fn())throw Error(label);n++};const code=(r,k)=>r.errors.some(x=>x.code===k);
 test("stable object order",()=>stableJson({b:2,a:1})===stableJson({a:1,b:2}));
 let t=issue([first,second]);
 test("actor-bound",()=>code(svc.accept({id:"B"},t),"INVALID_TICKET"));
 test("tamper rejected",()=>{const x=copy(t);x.payload.additions[0].slot="S03";return code(svc.accept(actor,x),"INVALID_TICKET")&&writes===0});
 test("role revoked",()=>{role=false;const r=svc.accept(actor,t);role=true;return code(r,"FORBIDDEN")});
 test("expired",()=>{time+=1000;const r=svc.accept(actor,t);time-=1000;return code(r,"EXPIRED")});
 test("input change detected",()=>{w.courses[0].demand++;const r=svc.accept(actor,t);w.courses[0].demand--;return code(r,"STALE_SNAPSHOT")});
 test("quality change detected",()=>{stamp="Q2";const r=svc.accept(actor,t);stamp="Q1";return code(r,"STALE_SNAPSHOT")});
 test("second conflict rolls back whole batch",()=>!svc.accept(actor,issue([first,first])).ok&&writes===0&&audit.length===0);
 test("failed batch no partial mock write",()=>{failWrite=true;try{svc.accept(actor,t);return false}catch{return writes===0&&audit.length===0}finally{failWrite=false}});
 test("one batch for two draft rows and audits",()=>{const r=svc.accept(actor,t);return r.ok&&writes===1&&audit.length===2&&r.sections.every(x=>x.state==="draft"&&x.revision===1&&!x.locked)});
 test("replay stale",()=>code(svc.accept(actor,t),"STALE_SNAPSHOT")&&writes===1);
 test("existing locked untouched",()=>JSON.stringify(w.sections.slice(0,2))===JSON.stringify(fixture.sections));
 test("demand no excess",()=>{w.courses[1].demand=w.sections.filter(s=>s.course==="C02").length;return code(svc.accept(actor,issue([{...first,slot:"S03"}])),"DEMAND_FILLED")&&writes===1});
 return n;
}
console.log(proposalTests(createProposalService,createScheduler,fixture,stableJson)+" proposal acceptance tests passed");
