"use strict";
const assert=require("node:assert/strict");
const {createScheduler}=require("../../../src/scheduler");
const fixture=require("./cases.json");
const first="M_R_1_1_660_840_730_760",next="M_R_1_1_840_990_-1_-1";
const availability=[{day:"Saturday",start:"11:00",end:"16:30",confirmed:true}];
const instructor=(id,maxCredits)=>({id,maxCredits,eligible:["C"],availability:[{day:"Saturday",start:"11:00",end:"12:40",confirmed:true},{day:"Saturday",start:"12:40",end:"16:30",confirmed:true}]});
const room=(id,capacity,spans)=>({id,types:["mixed"],capacity,availability:spans});
const w={synthetic:true,term:"T-R-1",profile:{days:["Saturday","Sunday"],start:"08:00",end:"18:30",theoryMinutesPerCredit:50,practicalMinutesPerCredit:100,breaks:[["12:10","12:40"]],requireRoom:true,requireConfirmedRoom:true,requireKnownCapacity:true,slots:[{id:first,theoryCredits:1,practicalCredits:1,start:"11:00",end:"14:00",segments:[["11:00","12:10"],["12:40","14:00"]],provisional:true},{id:next,theoryCredits:1,practicalCredits:1,start:"14:00",end:"16:30",segments:[["14:00","16:30"]],provisional:true}]},courses:[{id:"C",theoryCredits:1,practicalCredits:1,demand:1,expectedSize:20}],instructors:[instructor("I",2),instructor("J",null)],rooms:[room("R",30,availability),room("Q",0,availability),room("U",null,[])],sections:[{id:"A",course:"C",instructor:"I",day:"Saturday",slot:first,room:"R",state:"draft",locked:false,revision:1}]};
const scheduler=createScheduler(w);
for(const c of fixture.cases){
 const result=scheduler.validate({course:"C",instructor:c.instructor,day:c.day,slot:c.slot,room:c.room,state:"draft"});
 assert.deepEqual(result.errors.map(x=>x.code),c.errors,JSON.stringify(c));assert.equal(result.ok,c.errors.length===0);
}
assert.equal(fixture.cases.length,32);
assert.equal(scheduler.audit()[0].ok,true);
console.log("32 shared draft conflict cases and self-excluding audit match Node reference.");
