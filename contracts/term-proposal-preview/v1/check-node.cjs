"use strict";
const assert=require("node:assert/strict");const {createScheduler}=require("../../../src/scheduler");const {generateProposals}=require("../../../src/planner");
const availability=[{day:"Saturday",start:"11:00",end:"16:30",confirmed:true}];
const instructor=(id,maxCredits)=>({id,maxCredits,eligible:["C","E"],availability});
const w={synthetic:true,term:"T-R-1",profile:{days:["Saturday","Sunday"],start:"08:00",end:"18:30",theoryMinutesPerCredit:50,practicalMinutesPerCredit:100,breaks:[["12:10","12:40"]],requireRoom:true,requireConfirmedRoom:true,requireKnownCapacity:true,slots:[{id:"M_R_1_1_660_840_730_760",theoryCredits:1,practicalCredits:1,start:"11:00",end:"14:00",segments:[["11:00","12:10"],["12:40","14:00"]],provisional:true},{id:"M_R_1_1_840_990_-1_-1",theoryCredits:1,practicalCredits:1,start:"14:00",end:"16:30",segments:[["14:00","16:30"]],provisional:true}]},courses:["C","E"].map(id=>({id,theoryCredits:1,practicalCredits:1,demand:1,expectedSize:20})),instructors:[instructor("I",2),instructor("J",null)],rooms:[{id:"R",types:["mixed"],capacity:30,availability},{id:"Q",types:["mixed"],capacity:0,availability},{id:"U",types:["mixed"],capacity:null,availability:[]}],sections:[],courseCohorts:[{course:"C",cohort:"G",policy:"hard"},{course:"E",cohort:"G",policy:"soft"}]};
const summarize=()=>({minimum:null,mean:null,spread:null});
for(const [maxAdded,status,added] of [[1,"partial",1],[2,"complete",2]]){
 const result=generateProposals(w,{engine:createScheduler,summarize,beamWidth:8,maxExpansions:2000,maxAdded,maxProposals:3});
 assert.equal(result.status,status);assert.equal(result.proposals[0].additions.length,added);assert.equal(result.optimal,false);assert.equal(result.qualityApplied,false);
 const audit=createScheduler({...w,sections:result.proposals[0].additions}).audit();assert(audit.every(x=>x.ok));
}
console.log("Selected two-course partial/complete outcome and feasibility match the Node reference.");
