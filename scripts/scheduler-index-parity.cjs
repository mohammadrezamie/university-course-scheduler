"use strict";
// Exact previous scheduler source, deterministic generated synthetic comparisons.
const assert=require("node:assert/strict"),{execFileSync}=require("node:child_process"),vm=require("node:vm");
const {createScheduler}=require("../src/scheduler"),base=require("../examples/synthetic-workspace.json");
const mod={exports:{}};vm.runInNewContext(execFileSync("git",["show","6b54149db14cb8b6c6ab16019b53b29cd241a1f1:src/scheduler.js"],{encoding:"utf8"}),{module:mod});
const previous=mod.exports.createScheduler,clone=x=>JSON.parse(JSON.stringify(x));
let seed=20261215,count=0;
function random(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;}
function equal(a,b,label){assert.equal(JSON.stringify(a),JSON.stringify(b),label);count++;}
for(let k=0;k<64;k++){
 const w=clone(base);
 w.profile.requireRoom=!!random(2);w.profile.requireConfirmedRoom=!!random(2);w.profile.requireKnownCapacity=!!random(2);
 w.courses[0].expectedSize=20+random(40);w.rooms[0].capacity=20+random(40);
 w.instructors[0].maxCredits=random(15);w.instructors[1].eligible.push("C01");w.instructors[0].eligible.push("C02");
 w.courseCohorts=[{course:"C01",cohort:"G1",policy:["hard","soft","none"][random(3)]},{course:"C02",cohort:"G1",policy:["hard","soft","none"][random(3)]}];
 w.sections=Array.from({length:12},(_,i)=>({id:"X"+i,course:["C01","C02"][random(2)],instructor:["I01","I02"][random(2)],day:w.profile.days[random(w.profile.days.length)],slot:w.profile.slots[random(w.profile.slots.length)].id,room:[null,"R01","R02"][random(3)],state:["draft","approved","cancelled"][random(3)],locked:!!random(2)}));
 const a=previous(w),b=createScheduler(w);
 equal(a.audit(),b.audit(),"audit order and codes");
 equal(a.timetable(),b.timetable(),"timetable");
 for(const c of w.courses){
  equal(a.demand(c.id),b.demand(c.id),"demand");
  for(const s of w.sections)equal(a.demand(c.id,s.id),b.demand(c.id,s.id),"excluded demand");
  equal(a.candidates(c.id,{includeRejected:true}),b.candidates(c.id,{includeRejected:true}),"candidate order and reasons");
 }
 for(const s of w.sections)equal(a.validate(s,{editId:s.id}),b.validate(s,{editId:s.id}),"edit validation");
 for(let j=0;j<20;j++){
  const c={course:["C01","C02","C03","missing"][random(4)],instructor:["I01","I02","I03","missing"][random(4)],day:["Monday","Saturday","missing"][random(3)],slot:["S01","S02","S03","S04","missing"][random(5)],room:[null,"R01","R02","missing"][random(4)],state:["draft","approved","cancelled"][random(3)]};
  equal(a.validate(c),b.validate(c),"new candidate");
 }
}
console.log(count+" exact scheduler index parity comparisons passed across 64 generated fixtures");
