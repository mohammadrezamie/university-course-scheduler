/* Standalone synthetic in-memory pilot. Never use as a live backend. */
function createSyntheticPilotApi(deps){
 const {intakeSchema,createIntakeModel,parseWorkspace,createScheduler,createAssignmentService,createProposalService,stableJson,generateProposals,createQualityModel,parseQualitySheets,createQualityIntake,summarizeQuality,buildStudentTimetable,renderStudentTimetable,exportStudentFiles}=deps;
 const term="T-DEMO",opts={demo:true},actor={id:"synthetic-admin"},copy=x=>JSON.parse(JSON.stringify(x));
 let seq=0,clock=()=>Date.now(),audit=[];
 const tabs={"ترم‌ها":[["شناسه ترم","عنوان ترم","شناسه قوانین","وضعیت"],[term,"ترم ساختگی","P","آزمایشی"]],"قوانین":[["شناسه قوانین","عنوان قاعده","مقدار","وضعیت"],...Object.entries({"شروع روز":"08:00","پایان روز":"18:30","شروع وقفه":"12:10","پایان وقفه":"12:40","تدریس نظری به ازای واحد":50,"تدریس عملی به ازای واحد":100}).map(([k,v])=>["P",k,v,"تأیید آزمایشی"])],"بازه‌های کلاس":[["شناسه قوانین","شناسه بازه","نوع درس","واحد نظری","واحد عملی","شروع اشغال","پایان اشغال","دقیقه تدریس","وضعیت"],...[
 ["S1","08:00","10:30"],["S2","10:30","13:30"],["S3","13:30","16:00"],["S4","16:00","18:30"]].map(([s,a,b])=>["P",s,"نظری",3,0,a,b,150,"نمونه اولیه"])],"بخش‌های تدریس":[["شناسه قوانین","شناسه بازه","شماره بخش","شروع","پایان"],["P","S1",1,"08:00","10:30"],["P","S2",1,"10:30","12:10"],["P","S2",2,"12:40","13:30"],["P","S3",1,"13:30","16:00"],["P","S4",1,"16:00","18:30"]],"کلاس‌ها و منابع":[["شناسه منبع","عنوان","نوع","ظرفیت","وضعیت"]],"تخصیص‌ها":[["شناسه کلاس","شناسه ترم","شناسه درس","شناسه استاد","روز","شناسه بازه","شناسه منبع","وضعیت","قفل","نسخه","شماره گروه"]]};
 for(const schema of Object.values(intakeSchema()))tabs[schema.tab]=[[...(schema.term?["شناسه ترم"]:schema.profile?["شناسه قوانین"]:[]),...schema.fields.map(f=>f[0]),...(schema.derived||[])]];
 let data=tabs;
 const intake=createIntakeModel({parse:parseWorkspace,engine:createScheduler});
 const read=()=>intake.describe(data,term,opts);
 const revise=()=>stableJson(data);
 const assertTerm=t=>{if(t!==term)throw Error("ترم آزمایشی نامعتبر است.")};
 const add=(table,values)=>{data=intake.apply(data,term,opts,{table,values,row:null}).tabs;};
 add("courses",["C01","101","ریاضی ۱ (نمونه)","3","0"]);
 add("courses",["C02","102","مدارهای الکتریکی ۱ (نمونه)","3","0"]);
 add("courses",["C03","103","درس عمومی (نمونه)","2","0"]);
 add("instructors",["I01","استاد فرضی الف","هیئت علمی","گروه نمونه","","خیر"]);
 add("instructors",["I02","استاد فرضی ب","مدعو","گروه نمونه","","خیر"]);
 add("instructors",["I03","استاد فرضی ج","نامشخص","گروه دیگر","","بله"]);
 for(const [i,c] of [["I01","C01"],["I01","C02"],["I02","C02"],["I03","C03"]])add("eligibility",[i,c,"تأیید آزمایشی",""]);
 for(const row of [["I01","دوشنبه","15:00","18:30"],["I02","دوشنبه","08:00","18:30"],["I03","شنبه","08:00","13:30"]])add("availability",[...row,"تأیید آزمایشی"]);
 for(const row of [["C01","3"],["C02","4"],["C03","2"]])add("demand",row);
 add("aliases",["C02","مدار الکتریکی ۱ (نمونه)","چارت قدیم","تأیید آزمایشی","","1402"]);
 add("timing",["1","","","",""]);add("timing",["2","","","",""]);
 const week={Saturday:"شنبه",Sunday:"یکشنبه",Monday:"دوشنبه",Tuesday:"سه‌شنبه",Wednesday:"چهارشنبه",Thursday:"پنجشنبه",Friday:"جمعه"},states={draft:"پیش‌نویس",approved:"تأییدشده",cancelled:"لغوشده"};
 function row(s){return [s.id,term,s.course,s.instructor,week[s.day],s.slot,s.room||"",states[s.state],s.locked?"بله":"خیر",s.revision,s.group||""]}
 function persist(before,next,event){if(before)data["تخصیص‌ها"][before.row-1]=row(next);else data["تخصیص‌ها"].push(row(next));audit.push(copy(event))}
 const authorization=(a,t)=>a.id===actor.id&&t===term;
 const assignment=createAssignmentService({repository:{transaction(t,fn){assertTerm(t);return fn({read:()=>read().workspace,commit({before,next,audit:event}){persist(before,next,event)}})}},engine:createScheduler,authorize:authorization,makeId:()=>`SEC${++seq}`,now:()=>new Date(clock()).toISOString()});
 // Synthetic quality evidence only. These values are not operational scores.
 const criterionNames=["وضوح و کیفیت تدریس","تسلط علمی","نظم و آمادگی","عدالت در ارزیابی","پاسخ‌گویی","تجربه یادگیری"];
 const criteria=[30,25,15,15,5,10].map((weight,i)=>({id:"K"+(i+1),weight,min:0,max:100,minSamples:5}));
 let qualityTabs={"معیارهای پیشنهادی":[["شناسه معیار","عنوان معیار","وزن","حداقل پاسخ","وضعیت"],...criteria.map((c,i)=>[c.id,criterionNames[i],c.weight,c.minSamples,"پیشنهادی"])],"ارزیابی تجمیعی":[["شناسه استاد","شناسه ترم","شناسه درس","شناسه معیار","میانگین","تعداد پاسخ","منبع","وضعیت اطمینان"],...[["I01","C01",85],["I02","C02",72]].flatMap(([instructor,course,mean])=>criteria.map(c=>[instructor,"PAST-DEMO",course,c.id,mean,10,"DEMO","تأیید آزمایشی"]))]};
 const qualityPolicy={enabled:true,demo:true,terms:["PAST-DEMO"],sources:["DEMO"],scales:Object.fromEntries(criteria.map(c=>[c.id,{min:c.min,max:c.max}])),allowEstimates:true};
 const qualityIntake=createQualityIntake({parse:parseQualitySheets,createModel:createQualityModel});
 const quality=()=>parseQualitySheets(qualityTabs,qualityPolicy,createQualityModel);
 const qualityStamp=()=>stableJson(qualityTabs);
 const qualityRevision=()=>stableJson({qualityTabs,workspace:read().workspace});
 // Signer is deliberately noncryptographic and confined to standalone in-memory demo.
 const proposal=createProposalService({repository:{transaction(t,fn){assertTerm(t);return fn({read:()=>({workspace:read().workspace,qualityStamp:qualityStamp()}),commitAll({sections,events}){data["تخصیص‌ها"].push(...sections.map(row));audit.push(...copy(events))}})}},engine:createScheduler,authorize:authorization,sign:x=>"demo:"+x,verify:(x,s)=>s==="demo:"+x,digest:x=>x,makeId:()=>`SEC${++seq}`,now:clock});
 return {
 schedulerPilotTerms:()=>[term],
 schedulerSession(t){assertTerm(t);return {role:"admin"}},
 schedulerHistory(t){assertTerm(t);return {events:audit.slice(-100).reverse().map(e=>({time:e.timestamp,actor:e.actor,action:e.action,record:String(e.id),before:JSON.stringify(e.before),after:JSON.stringify(e.after),source:e.source||"برنامه‌ریزی"})),limitPerSource:100}},
 schedulerAccessRead(t){assertTerm(t);return {demoOnly:true,users:[{email:"manager@example.invalid",role:"admin",editable:false},{email:"representative@example.invalid",role:"member",editable:false},{email:"viewer@example.invalid",role:"member",editable:false}]}},
 schedulerIntakeRead(t){assertTerm(t);return {...read(),revision:revise()}},
 schedulerIntakeSave(t,cmd){assertTerm(t);if(cmd.revision!==revise())throw Error("اطلاعات تغییر کرده است.");const change=intake.apply(data,term,opts,cmd);data=change.tabs;audit.push({timestamp:new Date(clock()).toISOString(),actor:actor.id,action:"ویرایش ورودی",id:change.tab+":"+change.row,before:change.before,after:change.after});return {ok:true}},
 schedulerCommand(cmd){assertTerm(cmd.term);return assignment.execute(actor,cmd)},
 schedulerRead(t,c){assertTerm(t);return {candidates:createScheduler(read().workspace).candidates(c)}},
 schedulerPropose(t){assertTerm(t);const w=read().workspace,r=generateProposals(w,{engine:createScheduler,quality:quality(),summarize:summarizeQuality});return {...r,proposals:r.proposals.map(p=>({...p,ticket:p.additions.length?proposal.issue(actor,w,qualityStamp(),p.additions):null}))}},
 schedulerAcceptProposal(ticket){return proposal.accept(actor,ticket)},
 schedulerQualityEntryRead(t){assertTerm(t);const q=qualityIntake.describe(qualityTabs,qualityPolicy,read().workspace);return {enabled:true,revision:qualityRevision(),criteria:q.criteria,terms:q.terms,sources:q.sources,records:q.records}},
 schedulerQualityEntrySave(t,cmd){assertTerm(t);if(cmd.revision!==qualityRevision())throw Error("اطلاعات ارزیابی تغییر کرده است.");const change=qualityIntake.apply(qualityTabs,qualityPolicy,read().workspace,cmd);qualityTabs=change.tabs;audit.push({timestamp:new Date(clock()).toISOString(),actor:actor.id,action:"ویرایش ارزیابی",id:change.row,before:change.before,after:change.after,source:"ارزیابی"});return {ok:true}},
 schedulerQualityOverview(t){assertTerm(t);const q=quality();return {enabled:true,instructors:read().workspace.instructors.map(i=>({...i,overall:q.overall(i.id),courses:i.eligible.map(course=>({course,...q.estimate(i.id,course)}))}))}},
 schedulerStudentExportFile(t,format,confirmedOnly=false){assertTerm(t);if(!["xlsx","svg"].includes(format))throw Error("نوع فایل نامعتبر است.");const files=exportStudentFiles(buildStudentTimetable(read().workspace,{confirmedOnly}));if(format==="svg")return {mime:"image/svg+xml",text:files.svg()};return {mime:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",bytes:Array.from(files.xlsx())}},
 schedulerStudentExport(t,confirmedOnly=false){assertTerm(t);return renderStudentTimetable(buildStudentTimetable(read().workspace,{confirmedOnly}))}
 };
}
if(typeof module!=="undefined"&&module.exports)module.exports={createSyntheticPilotApi};
