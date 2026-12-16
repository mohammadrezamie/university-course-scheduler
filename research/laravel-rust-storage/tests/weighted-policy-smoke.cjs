"use strict";
// Distinct synthetic weights and a fractional-credit threshold boundary.
// No approved institutional policy or actual instructor data.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
module.exports=async function weightedPolicy({temp,cli,start,stop,post,login}){
 const dir=path.join(temp,"weighted-policy"),env={VAHEDCHI_DATA_DIR:dir};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const secret=fs.readFileSync(path.join(dir,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(dir,"root-credential"));
 await start(env);
 try{
  const root=await login("root",secret);
  const call=async(route,body,status=200)=>(await post("/scoped/v1/"+route,body,root,status)).value;
  const space=await call("workspace/create",{name:"Synthetic weighted policy"}),term=await call("term/publish",{name:"Synthetic term"});
  let rev=space.revision,fr=1;
  const f=await call("file/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Synthetic curriculum"});rev=f.revision;const file=f.file.id;
  const base=()=>({space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1}),stamp=()=>({...base(),file,expectedFileRevision:fr}),pins=()=>[{file,expectedFileRevision:fr}];
  function adopt(v){rev=v.revision;if(v.fileRevision!==undefined)fr=v.fileRevision;else if(Array.isArray(v.files))fr=v.files[0].revision;else fr=v.files[file];return v;}
  const course=adopt(await call("catalog/course/create",{stamp:stamp(),code:"001",name:"Synthetic mixed",theory100:150,practical100:50})).course.id;
  adopt(await call("demand/save",{stamp:stamp(),course,expectedDemandRevision:0,requested:1}));
  const instructor=adopt(await call("catalog/instructor/create",{stamp:stamp(),name:"Synthetic weighted teacher",appointment:"faculty",department:null,external:false,max100:200})).instructor.id;
  const scores=[90,70,80,60,100,50],weights=[30,25,15,15,5,10];
  const expected=scores.reduce((sum,n,i)=>sum+n*weights[i],0)/100;
  assert.equal(expected,75.5);
  adopt(await call("evaluation/save",{stamp:stamp(),instructor,course,expectedEvaluationRevision:0,scores:scores.map((score,i)=>({criterion:"K0"+(i+1),score}))}));
  assert.equal((await call("evaluation/read",{stamp:stamp(),instructor,course})).directScore,expected);
  const offering=adopt(await call("offering/create",{...base(),capacity:20,participants:[{file,course,expectedFileRevision:fr,kind:"main",seats:20,coverage:"pending",approvalRef:null,approver:null,programLabel:"Synthetic",cohortLabel:"Synthetic"}]})).offering.id;
  const component=adopt(await call("offering/components",{...base(),offering,expectedOfferingRevision:1,files:pins(),components:[{theory100:150,practical100:50,participants:[{file,course}],evidenceRef:null}]})).offering.components[0].id;
  const context=adopt(await call("teaching/context/create",{...base(),name:"Synthetic context",files:pins(),rooms:[{name:"Synthetic room",capacity:20}]})).context;
  const at=()=>({...base(),context:context.id});
  adopt(await call("teaching/rules/create",{...at(),files:pins(),instructorFile:file,instructor,eligible:[{file,course}],availability:[{day:0,startMinute:600,endMinute:900}],maxOccupiedMinutes:420}));
  const policy={evidenceReference:"SYNTHETIC_POLICY_ONLY",minutesPerTheoryCredit:50,minutesPerPracticalCredit:100,requireKnownCreditCap:true,minimumDirectQuality:76,templates:[{day:0,startMinute:630,endMinute:785,theory100:150,practical100:50,segments:[{startMinute:630,endMinute:705,kind:"theory"},{startMinute:735,endMinute:785,kind:"practical"}],breaks:[{startMinute:705,endMinute:735}]}],cohorts:[]};
  const save=(expectedPolicyRevision)=>({...at(),files:pins(),expectedPolicyRevision,policy});
  adopt(await call("teaching/policy/save",save(0)));
  const session=()=>({...at(),files:pins(),offering,component,instructorFile:file,instructor,room:context.rooms[0].id,day:0,startMinute:630,endMinute:785});
  const report=()=>call("report/snapshot",{...stamp(),audience:"student"});
  const before=await report();
  await call("teaching/session/preview",session(),422);await call("teaching/session/create",session(),422);
  assert.deepEqual(await report(),before,"Denied threshold must leave snapshot unchanged");
  policy.minimumDirectQuality=75;adopt(await call("teaching/policy/save",save(1)));
  const preview=await call("teaching/session/preview",session());
  assert.equal(preview.policyTiming.teachingMinutes,125);assert.equal(preview.occupiedMinutes,155);
  assert.equal(preview.publicationAllowed,false);assert.equal(preview.resourceBooking,false);
  assert.deepEqual(await call("teaching/session/preview",session()),preview);
  adopt(await call("teaching/session/create",session()));
  const after=await report();assert.equal(after.publicationAllowed,false);
  assert.equal(after.offerings[0].sessions[0].teachingMinutes,125);
  assert.ok(!JSON.stringify(after).includes("SYNTHETIC_POLICY_ONLY"));
  console.log("Weighted policy: 75.5 direct score, 76 denial/75 acceptance, fractional segments and safe student projection passed.");
 }finally{await stop();}
};
