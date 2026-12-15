"use strict";
const assert=require("node:assert/strict");
const {createScheduler}=require("../../../src/scheduler");
const f=require("./cases.json");
const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const confirmed=s=>s==="تأییدشده"||s==="تأیید آزمایشی";
const slot={id:"S",...f.course,start:clock(f.target.startMinute),end:clock(f.target.endMinute),segments:[[clock(f.target.startMinute),clock(f.target.endMinute)]]};
let count=0;
for(const e of f.eligibility)for(const a of f.availability)for(const cap of f.caps){
 const workspace={synthetic:true,term:"T",profile:{theoryMinutesPerCredit:40,practicalMinutesPerCredit:40,days:["Saturday","Sunday"],start:"08:00",end:"18:00",breaks:[],slots:[slot]},courses:[{id:"C",...f.course,demand:1}],instructors:[{id:"I",eligible:confirmed(e.value)?["C"]:[],maxCredits:cap.value,availability:a.spans.map(s=>({day:s.day,start:clock(s.startMinute),end:clock(s.endMinute),confirmed:confirmed(s.status)}))}],rooms:[],sections:[]};
 const result=createScheduler(workspace).validate({course:"C",instructor:"I",day:f.target.day,slot:"S",room:null,state:"draft"});
 const expected=[...(!e.passes?["NOT_ELIGIBLE"]:[]),...(!a.passes?["NOT_AVAILABLE"]:[]),...(!cap.passes?["WORKLOAD"]:[])];
 assert.deepEqual(result.errors.map(x=>x.code),expected,JSON.stringify([e.value,a.id,cap.value]));
 assert.equal(result.ok,expected.length===0);count++;
}
assert.equal(count,112);
console.log("112 faculty-only synthetic cases match the existing Node scheduler with no assigned sections.");
