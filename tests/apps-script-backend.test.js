const {buildAssignmentBatch}=require("../src/apps-script-backend");
console.log(((fn)=>{const a={id:"X",course:"C",instructor:"I",day:"Monday",slot:"S",room:null,state:"draft",locked:false,revision:1};const event={timestamp:"2026-01-01",actor:"demo",action:"create",id:"X",revision:1,before:null,after:a};const x=fn(15,16,"T",null,a,event);if(x.length!==2||x[0].appendCells.rows[0].values[4].userEnteredValue.stringValue!=="دوشنبه"||x[1].appendCells.rows[0].values.length!==8)throw Error("batch create");const y=fn(15,16,"T",{...a,row:4},{...a,revision:2},{...event,action:"update",revision:2});if(y[0].updateCells.start.rowIndex!==3||!y[1].appendCells)throw Error("batch update");return 2;})(buildAssignmentBatch)+" batch request tests passed");

const {buildProposalBatch}=require("../src/apps-script-backend");
console.log((function batchTests(buildProposalBatch){const a={id:"X",course:"C",instructor:"I",day:"Monday",slot:"S",room:null,state:"draft",locked:false,revision:1};const b={...a,id:"Y"};const event=x=>({timestamp:"2026-01-01",actor:"demo",action:"create",id:x.id,revision:1,before:null,after:x});const r=buildProposalBatch(15,16,"T",[a,b],[event(a),event(b)]);if(r.length!==2||r[0].appendCells.rows.length!==2||r[1].appendCells.rows.length!==2||r[0].appendCells.sheetId!==15||r[1].appendCells.sheetId!==16)throw Error("batch");try{buildProposalBatch(15,16,"T",[a],[]);throw Error("not rejected")}catch(e){if(e.message==="not rejected")throw e}return 2;})(buildProposalBatch)+" proposal batch tests passed");

const {roleAllows_,changePilotRole_}=require("../src/apps-script-backend");
function accessTests(allows,change){
 const config={profiles:{T:{demo:true},R:{demo:false}},roles:{"owner@example.invalid":{role:"admin",terms:["T","R"]},"editor@example.invalid":{role:"editor",terms:["T"]},"viewer@example.invalid":{role:"viewer",terms:["T"]},"other@example.invalid":{role:"admin",terms:["T"]},"multi@example.invalid":{role:"editor",terms:["T","R"]}}};
 const owner={id:"owner@example.invalid"},editor={id:"editor@example.invalid"},viewer={id:"viewer@example.invalid"};let n=0;
 const t=(name,value)=>{if(!value)throw Error(name);n++};const fails=fn=>{try{fn();return false}catch{return true}};
 t("editor intake",allows(config,editor,"T","pilotIntake"));
 t("member can assess",allows(config,editor,"T","manageQuality"));
 t("member can propose",allows(config,editor,"T","propose"));
 t("legacy viewer becomes full member",["export","pilotRead","create","approve","readHistory","lock","acceptProposal"].every(op=>allows(config,viewer,"T",op)));
 t("scope denied",!allows(config,editor,"R","read"));
 t("unlisted denied",!allows(config,{id:"nobody@example.invalid"},"T","read"));
 t("editor cannot manage",fails(()=>change(config,editor,"T",{email:"new@example.invalid",role:"member"})));
 t("admin grant normalized",change(config,owner,"T",{email:" NEW@EXAMPLE.INVALID ",role:"member"})["new@example.invalid"].role==="member");
 t("admin cannot promote",fails(()=>change(config,owner,"T",{email:"new@example.invalid",role:"admin"})));
 t("owner cannot remove self",fails(()=>change(config,owner,"T",{email:owner.id,role:"remove"})));
 t("other admin protected",fails(()=>change(config,owner,"T",{email:"other@example.invalid",role:"remove"})));
 t("multi term protected",fails(()=>change(config,owner,"T",{email:"multi@example.invalid",role:"viewer"})));
 t("real term blocked",fails(()=>change(config,owner,"R",{email:"new@example.invalid",role:"viewer"})));
 t("revoke",!change(config,owner,"T",{email:editor.id,role:"remove"})[editor.id]);
 t("input not mutated",config.roles[editor.id].role==="editor"&&!config.roles["new@example.invalid"]);
 return n;
}
console.log(accessTests(roleAllows_,changePilotRole_)+" role management checks passed");

const {pilotBackupAllowed_,buildPilotBackup_}=require("../src/apps-script-backend");
function backupChecks(allowed,build){
 let n=0;const t=(l,x)=>{if(!x)throw Error(l);n++};const fails=fn=>{try{fn();return false}catch{return true}};
 const config={profiles:{T:{demo:true}},roles:{root:{role:"admin",terms:["T"]},member:{role:"member",terms:["T"]}},spreadsheetId:"PRIVATE_ID",evaluationId:"PRIVATE_Q",qualityPolicies:{T:{demo:true}}};
 t("admin backup allowed",allowed(config,{id:"root"},"T"));
 t("member backup denied",!allowed(config,{id:"member"},"T"));
 t("cross term denied",!allowed(config,{id:"root"},"R"));
 t("multi-term workbook denied",!allowed({...config,profiles:{...config.profiles,R:{demo:true}}},{id:"root"},"T"));
 t("real data guard",!allowed({...config,profiles:{T:{demo:false}}},{id:"root"},"T"));
 t("assessment same workbook denied",!allowed({...config,evaluationId:config.spreadsheetId},{id:"root"},"T"));
 const sheet=(name,values,formulas)=>({getName:()=>name,getDataRange:()=>({getNumRows:()=>values.length,getNumColumns:()=>values[0].length,getValues:()=>values,getFormulas:()=>formulas,getNumberFormats:()=>values.map(row=>row.map(()=>"General"))})});
 const book=sheets=>({getSheets:()=>sheets,getSpreadsheetTimeZone:()=>"Asia/Tehran",getSpreadsheetLocale:()=>"en_US"});
 const raw=build([{kind:"schedule",book:book([sheet("sample",[[0,new Date("2026-01-01T00:00:00Z")],["",5]],[["",""],["","=2+3"]]),sheet("audit",[["event"]],[[""]])])},{kind:"quality",book:book([sheet("assessment",[[91]],[[""]])])}],"T",config.profiles.T,config.qualityPolicies.T,"2026-01-01T00:00:00Z");
 const x=JSON.parse(raw);
 t("both workbooks and history",x.books.length===2&&x.books[0].sheets[1].name==="audit");
 t("zero and blank distinct",x.books[0].sheets[0].values[0][0]===0&&x.books[0].sheets[0].values[1][0]==="");
 t("dates and formula retained",x.books[0].sheets[0].values[0][1].date==="2026-01-01T00:00:00.000Z"&&x.books[0].sheets[0].formulas[1][1]==="=2+3");
 t("no workbook IDs or role list",!raw.includes("PRIVATE_ID")&&!raw.includes("PRIVATE_Q")&&!raw.includes('"roles"'));
 t("not a demo import",x.format==="vahedchin-private-pilot");
 const huge={getName:()=>"large",getDataRange:()=>({getNumRows:()=>300001,getNumColumns:()=>1})};
 t("size limit enforced",fails(()=>build([{kind:"schedule",book:book([huge])}],"T",{},null,"now")));
 return n;
}
console.log(backupChecks(pilotBackupAllowed_,buildPilotBackup_)+" private backup checks passed");

const {buildPilotBootstrap_,pilotTermList_}=require("../src/apps-script-backend");
(function(){const assert=require("node:assert/strict");const actor={id:"member@example.invalid"};const config={profiles:{T:{demo:true},R:{demo:false},U:{demo:true}},roles:{[actor.id]:{role:"member",terms:["T","R"]}}};const context={actor,config,data:{demand:[]},revision:"synthetic-revision"};assert.deepEqual(pilotTermList_(config,actor),["T"]);const b=buildPilotBootstrap_(context,"T");assert.deepEqual(b,{terms:["T"],term:"T",session:{role:"member",archived:false},intake:{demand:[],revision:"synthetic-revision"}});assert.throws(()=>buildPilotBootstrap_(context,"R"));assert.throws(()=>buildPilotBootstrap_(context,"U"));assert.throws(()=>buildPilotBootstrap_({...context,actor:{id:"unlisted@example.invalid"}},"T"));assert.equal(buildPilotBootstrap_({...context,config:{...config,roles:{[actor.id]:{role:"admin",terms:["T"]}}}},"T").session.role,"admin");console.log("6 bootstrap authorization and response checks passed");})();
