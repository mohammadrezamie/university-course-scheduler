"use strict";
const assert=require("node:assert/strict");
const {createQualityModel}=require("../src/quality");
const {cases}=require("../contracts/faculty-quality/v1/cases.json");
const defaults=require("../examples/default-quality-weights.json").criteria;
assert.deepEqual(cases[0].model.criteria.map(({id,weight})=>({id,weight})),defaults.map(({id,weight})=>({id,weight})));
const equal=(a,b)=>a===null||b===null?assert.equal(a,b):assert.ok(Math.abs(a-b)<1e-9,`expected ${b}, got ${a}`);
let queries=0;
for(const c of cases){
 if(c.reject){assert.throws(()=>createQualityModel(c.model),undefined,c.id);continue}
 const m=createQualityModel(c.model);
 for(const q of c.queries){
  const d=m.score(q.instructor,q.course),o=m.overall(q.instructor),e=m.effective(q.instructor,q.course),x=q.expected;
  equal(d.score,x.direct);equal(o.score,x.overall);equal(e.score,x.effective);
  assert.equal(e.status,x.status,c.id);assert.equal(o.evaluatedCourses,x.evaluatedCourses,c.id);
  if(x.chosen)assert.deepEqual(d.details.map(v=>[v.criterion,v.term,v.source,v.sampleCount]),x.chosen,c.id);
  queries++;
 }
}
console.log("Faculty quality shared contract: "+cases.length+" cases, "+queries+" score queries.");
