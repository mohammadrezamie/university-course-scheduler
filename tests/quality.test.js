const {createQualityModel,summarizeQuality}=require("../src/quality");
function qualityTests(createQualityModel,summarizeQuality){let n=0;const test=(label,fn)=>{if(!fn())throw Error(label);n++};const criteria=[{id:"A",weight:3,min:1,max:5,minSamples:5},{id:"B",weight:1,min:0,max:10,minSamples:5}];const row=(criterion,mean,sampleCount=8,extra={})=>({instructor:"I",course:"C",criterion,mean,sampleCount,term:"T",source:"survey",verified:true,...extra});const base={criteria,aggregates:[row("A",5),row("B",0)],terms:["T"],sources:["survey"],demo:true};const model=createQualityModel(base);const throws=f=>{try{f();return false}catch{return true}};
test("weighted different scales",()=>model.score("I","C").score===75);
test("missing is not zero",()=>model.score("X","C").score===null);
test("no cross course inference",()=>model.score("I","D").score===null);
test("low sample unknown",()=>createQualityModel({...base,aggregates:[row("A",5,2),row("B",0)]}).score("I","C").score===null);
test("unverified unknown",()=>createQualityModel({...base,aggregates:[row("A",5,8,{verified:false}),row("B",0)]}).score("I","C").score===null);
test("reject duplicate aggregate",()=>throws(()=>createQualityModel({...base,aggregates:[...base.aggregates,row("A",4)]})));
test("reject unapproved real policy",()=>throws(()=>createQualityModel({...base,demo:false})));
test("priority no double-count",()=>createQualityModel({...base,terms:["T","OLD"],aggregates:[...base.aggregates,row("A",1,100,{term:"OLD"})]}).score("I","C").score===75);
test("zero weight criterion optional",()=>createQualityModel({...base,criteria:[criteria[0],{...criteria[1],weight:0}],aggregates:[row("A",5)]}).score("I","C").score===100);
test("reject out of range",()=>throws(()=>createQualityModel({...base,aggregates:[row("A",6)]})));
test("incomplete course quality separated",()=>{const r=summarizeQuality([{course:"C",instructor:"I",state:"draft"},{course:"C",instructor:"X",state:"draft"}],model);return r.minimum===null&&r.known===1&&r.courses[0].knownMean===75&&r.courses[0].mean===null});
test("complete score and cancelled exclusion",()=>{const r=summarizeQuality([{course:"C",instructor:"I",state:"approved"},{course:"C",instructor:"X",state:"cancelled"}],model);return r.minimum===75&&r.spread===0});
return n;}
console.log(qualityTests(createQualityModel,summarizeQuality)+" quality tests passed");

function estimateTests(createQualityModel,summarizeQuality){
 const criteria=[{id:"K",weight:1,min:0,max:100,minSamples:5}];const row=(course,mean,count=10)=>({instructor:"I",course,criterion:"K",term:"T",source:"S",mean,sampleCount:count,verified:true});const aggregates=[row("A",90),row("B",70),row("C",10,2)];const args={criteria,aggregates,terms:["T"],sources:["S"],demo:true};const m=createQualityModel({...args,allowEstimates:true});let n=0;const t=(name,b)=>{if(!b)throw Error(name);n++};
 t("overall direct only",m.overall("I").score===80&&m.overall("I").evaluatedCourses===2);
 t("direct stays blank",m.score("I","C").score===null);
 t("estimated marked",m.estimate("I","C").score===80&&m.estimate("I","C").status==="estimated"&&m.estimate("I","C").directScore===null);
 t("measured preferred",m.effective("I","A").score===90&&m.effective("I","A").status==="measured");
 t("no evidence unknown",m.estimate("X","C").score===null);
 t("policy opt in",createQualityModel(args).effective("I","C").score===null);
 t("estimated count",summarizeQuality([{course:"C",instructor:"I",state:"draft"}],{score:m.effective}).estimated===1);
 return n;
}
console.log(estimateTests(createQualityModel,summarizeQuality)+" estimate tests passed");
