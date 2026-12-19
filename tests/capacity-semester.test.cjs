"use strict";
const assert=require("node:assert/strict"),{semesterInfo,termDisplay,roomCapacityClass,capacityDemandPreview:preview,ROOM_CEILINGS}=require("../research/laravel-rust-storage/browser/client");
assert.deepEqual(ROOM_CEILINGS,{small:30,medium:45,large:55});
for(const [n,c] of [[1,"small"],[30,"small"],[31,"medium"],[45,"medium"],[46,"large"],[55,"large"],[56,null],[0,null],[null,null],[2.5,null]])assert.equal(roomCapacityClass(n),c);
for(const [input,code,year,season] of [["۴۰۵۱","4051",1405,1],["٤٠٥٢","4052",1405,2],["4053","4053",1405,3],["4031","4031",1403,1]]){
 const v=semesterInfo(input);assert.equal(v.code,code);assert.equal(v.year,year);assert.equal(v.nextYear,year+1);assert.equal(v.season,season);
}
for(const v of ["4054","0001","legacy","405","40511"])assert.equal(semesterInfo(v),null);
for(const [n,groups] of [[0,0],[1,1],[30,1],[31,1],[45,1],[46,1],[55,1],[56,2],[70,2],[90,2],[110,2],[111,3],[1000000,18182]]){
 const a=preview(n,[30,45,55]);assert.equal(a.groups,groups);assert.equal(a.unserved,0);assert.equal(a.capacityOnly,true);
 assert.equal(a.allocation.reduce((sum,x)=>sum+x.groups*x.studentsPerGroup,0),n);
 assert.equal(a.allocation.reduce((sum,x)=>sum+x.groups,0),groups);
 assert.ok(a.allocation.every(x=>x.studentsPerGroup<=x.capacity&&x.capacity<=55));assert.ok(a.allocation.length<=2);
}
assert.deepEqual(preview(70,[30,45,55]).allocation,[{studentsPerGroup:35,groups:2,capacity:45,roomClass:"medium"}]);
assert.equal(preview(61,[29,40]).groups,2);assert.equal(preview(60,[29]).groups,3);
assert.equal(preview(31,[null,0,56]).groups,null);assert.equal(preview(31,[]).unserved,31);
assert.equal(preview(0,[]).groups,0);assert.throws(()=>preview(-1,[30]));assert.throws(()=>preview(1.5,[30]));assert.throws(()=>preview(1000001,[30]));
assert.equal(termDisplay({name:"۴۰۵۱"}),"۴۰۵۱","unreviewed legacy code is not official");
const official=semesterInfo("4051");const semester={code:official.code,academicYear:official.year,nextYear:official.nextYear,season:official.season,label:official.label};
assert.equal(termDisplay({name:"4051",semester}),official.label);
assert.equal(termDisplay({name:"Legacy",semester}),official.label+" · Legacy");
console.log("Capacity-only demand estimates, room classes and semester code contracts passed.");
const {planDeltas}=require("../research/laravel-rust-storage/browser/client");
const fitTarget={offering:"o",newGroups:12,autoDemand:true,fitRooms:true,files:["f"],componentIds:["c"]};
const assignment={target:0,part:0,instructorFile:"f",slot:{day:0,startMinute:480,endMinute:540}};
const check=(sizing,target=fitTarget)=>planDeltas([{file:"f"}],[target],[{template:"o",newGroup:true,sourceComponent:"c",assignment:{...assignment,sizing}}]);
assert.equal(check({seats:24,roomCapacity:26}).delta.get("f"),2);
for(const sizing of [undefined,null,{seats:0,roomCapacity:26},{seats:27,roomCapacity:26},{seats:24,roomCapacity:56},{seats:24.5,roomCapacity:26}]){
 assert.throws(()=>check(sizing));
}
assert.throws(()=>check({seats:24,roomCapacity:26},{...fitTarget,fitRooms:false}));

const multi={...fitTarget,componentIds:["c","d"]};
const component=(part,seats,roomCapacity)=>({template:"o",newGroup:true,sourceComponent:multi.componentIds[part],assignment:{...assignment,part,sizing:{seats,roomCapacity}}});
const tally=rows=>planDeltas([{file:"f"}],[multi],rows);
const first=component(0,26,55),second=component(1,26,26);
assert.equal(tally([first,second]).delta.get("f"),3);
assert.deepEqual(tally([first,second]).groups,[0]);
for(const rows of [[first],[second],[first,first],[first,component(1,25,26)],[first,{...second,sourceComponent:"c"}]])assert.throws(()=>tally(rows));

const linked=[{file:"f",course:"math"},{file:"g",course:"math"}];
const joint={...multi,participants:linked,files:["f","g"]};
const split=(session,counts)=>({...session,assignment:{...session.assignment,sizing:{...session.assignment.sizing,
 shares:counts.map((seats,i)=>({...linked[i],seats}))}}});
const sharedTally=rows=>planDeltas([{file:"f"},{file:"g"}],[joint],rows);
const firstShared=split(first,[20,6]),secondShared=split(second,[20,6]);
assert.deepEqual([...sharedTally([firstShared,secondShared]).delta],[["f",3],["g",3]]);
for(const counts of [[19,7],[20,5],[26,0],[27,-1],[20.5,5.5],[26]])assert.throws(()=>sharedTally([firstShared,split(second,counts)]));
const duplicate=split(first,[20,6]);duplicate.assignment.sizing.shares[1].file="f";
assert.throws(()=>sharedTally([duplicate,secondShared]));
assert.throws(()=>sharedTally([first,second]));
assert.throws(()=>tally([firstShared,secondShared]));
