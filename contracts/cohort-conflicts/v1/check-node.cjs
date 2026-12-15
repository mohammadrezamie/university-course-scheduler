"use strict";
const assert=require("node:assert/strict");const {createScheduler}=require("../../../src/scheduler");
const {cases}=require("./cases.json");
const availability=[{day:"Saturday",start:"11:00",end:"14:00",confirmed:true}];
const slot={id:"S",theoryCredits:1,practicalCredits:1,start:"11:00",end:"14:00",segments:[["11:00","12:10"],["12:40","14:00"]],provisional:true};
for(const c of cases){
 const courseCohorts=[["C",c.existing],["E",c.candidate]].filter(([,p])=>p!=="pending").map(([course,policy])=>({course,cohort:"G",policy}));
 const w={synthetic:true,term:"T",profile:{days:["Saturday"],start:"08:00",end:"18:30",theoryMinutesPerCredit:50,practicalMinutesPerCredit:100,breaks:[["12:10","12:40"]],slots:[slot]},courses:["C","E"].map(id=>({id,theoryCredits:1,practicalCredits:1,demand:1})),instructors:[{id:"I",eligible:["C"],availability},{id:"J",eligible:["E"],availability}],rooms:[{id:"R",types:["mixed"],capacity:30,availability},{id:"B",types:["mixed"],capacity:30,availability}],sections:[{id:"A",course:"C",instructor:"I",day:"Saturday",slot:"S",room:"R",state:"draft"}],courseCohorts};
 const result=createScheduler(w).validate({course:"E",instructor:"J",day:"Saturday",slot:"S",room:"B",state:"draft"});
 assert.equal(result.errors.some(x=>x.code==="COHORT_OVERLAP"),c.hard,JSON.stringify(c));assert.equal(result.warnings.some(x=>x.code==="COHORT_WARNING"),c.soft,JSON.stringify(c));assert.equal(result.ok,!c.hard);
}
assert.equal(cases.length,16);console.log("16 explicit cohort policy pairs match Node reference.");
