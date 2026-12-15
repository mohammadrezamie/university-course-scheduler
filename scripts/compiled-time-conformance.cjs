"use strict";
// Compare native research kernels against the actual authoritative JS validator.
const assert=require("node:assert/strict"),{spawnSync}=require("node:child_process");
const {createScheduler}=require("../src/scheduler"),fixture=require("../examples/synthetic-workspace.json");
const clock=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const slots=fixture.profile.slots,day="Monday";
const cases=[];
function add(slotIndex,availability,assignments,expected){
 const target=slots[slotIndex],w=structuredClone(fixture);
 w.sections=assignments.map(([index,state,d],i)=>({id:"N"+i,course:"C01",instructor:"I01",day:d,slot:slots[index].id,room:null,state}));
 w.instructors[0].availability=availability.map(([a,b,confirmed,d])=>({day:d,start:clock(a),end:clock(b),confirmed}));
 const v=createScheduler(w).validate({course:"C01",instructor:"I01",day,slot:target.id,room:null,state:"draft"});
 const result=[Number(!v.errors.some(e=>e.code==="NOT_AVAILABLE")),Number(v.errors.some(e=>e.code==="INSTRUCTOR_OVERLAP"))];
 if(expected)assert.deepEqual(result,expected);
 const enc=a=>a.length?a.map(s=>s.join(":")).join(","):"-";
 const confirmed=availability.filter(x=>x[2]&&x[3]===day).map(x=>x.slice(0,2));
 const active=assignments.filter(x=>x[1]!=="cancelled"&&x[2]===day).map(x=>[mins(slots[x[0]].start),mins(slots[x[0]].end)]);
 cases.push({input:[mins(target.start),mins(target.end),enc(confirmed),enc(active)].join("\t"),output:result.join("\t"),request:{target:[mins(target.start),mins(target.end)],confirmed,active},expected:{covered:!!result[0],overlap:!!result[1]}});
}
add(0,[[480,630,true,day]],[[1,"draft",day]],[1,0]);
add(0,[[480,550,true,day],[550,630,true,day]],[[0,"draft",day]],[1,1]);
add(0,[[480,550,true,day],[551,630,true,day]],[[0,"cancelled",day]],[0,0]);
add(0,[[480,630,false,day]],[[0,"approved","Saturday"]],[0,0]);
add(1,[[630,730,true,day],[760,810,true,day]],[],[0,0]);
add(1,[[630,810,true,day]],[[1,"approved",day]],[1,1]);
let seed=20261215;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
const states=["draft","approved","cancelled"],days=["Monday","Saturday"];
for(let i=0;i<512;i++){
 const index=rand(slots.length),s=mins(slots[index].start),e=mins(slots[index].end);
 const available=Array.from({length:rand(8)},()=>{const a=Math.max(0,s-80+rand(e-s+120));return [a,Math.min(1439,a+1+rand(250)),rand(4)!==0,days[rand(2)]]});
 const assigned=Array.from({length:rand(6)},()=>[rand(slots.length),states[rand(3)],days[rand(2)]]);
 add(index,available,assigned);
}
const binaries=process.argv.slice(2);
if(binaries.length===1&&binaries[0]==="--json"){console.log(JSON.stringify(cases.map(({request,expected})=>({request,expected}))));process.exit(0);}
 assert.ok(binaries.length>=1,"Supply compiled candidate binary path(s)");
for(const bin of binaries){
 const p=spawnSync(bin,[],{input:cases.map(c=>c.input).join("\n")+"\n",encoding:"utf8",timeout:10000,maxBuffer:1024*1024});
 if(p.error)throw p.error;
 assert.equal(p.status,0,p.stderr);
 assert.equal(p.stdout,cases.map(c=>c.output).join("\n")+"\n",bin+" parity mismatch");
 console.log(bin+": "+cases.length+" time-rule cases match authoritative JS validator");
}
