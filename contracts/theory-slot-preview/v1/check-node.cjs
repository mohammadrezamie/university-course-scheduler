"use strict";
const assert=require("node:assert/strict");
const {buildTheorySlots}=require("../../../src/slot-rules");
const {cases}=require("./cases.json");
const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
for(const c of cases){
 const result=buildTheorySlots({credits:c.credits,start:clock(c.start),end:clock(c.end),minutesPerCredit:c.minutesPerCredit,noBreak:c.breaks.length===0,...(c.breaks.length?{breakStart:clock(c.breaks[0][0]),breakEnd:clock(c.breaks[0][1])}:{})});
 const normalized=result.slots.map(s=>({id:s.id,theoryCredits:s.theoryCredits,practicalCredits:s.practicalCredits,startMinute:minute(s.start),endMinute:minute(s.end),segments:s.segments.map(x=>x.map(minute)),teachingMinutes:s.segments.reduce((n,[a,b])=>n+minute(b)-minute(a),0),occupiedMinutes:minute(s.end)-minute(s.start)}));
 assert.deepEqual(normalized,c.expected,JSON.stringify(c));assert.equal(result.provisional,false);
}
assert.equal(cases.length,54);console.log("54 explicit single/no-break theory patterns match the shared independent minute oracle.");
