"use strict";
(()=>{
 const {createScopedBrowserClient,credits100,nullableInt,semesterInfo,termDisplay,capacityDemandPreview,ROOM_CEILINGS,minute,clock,parseRuleWindows,instructorGroups,scopeOverview,studentAgenda,educationReview,fileDisplayName,filterFilePage,filterHistoryPage,proposalReviewSummary}=VahedchiScopedClient,c=createScopedBrowserClient(),$=id=>document.getElementById(id);
 const status=(text,code="ok")=>{$("status").textContent=text;$("status").dataset.state=code;};
 const navLinks=[...document.querySelectorAll(".section-nav a")];
 const clearNav=()=>navLinks.forEach(link=>link.removeAttribute("aria-current"));
 for(const link of navLinks)link.addEventListener("click",()=>{clearNav();link.setAttribute("aria-current","location");});
 const values=(select,items,label="انتخاب کنید",chosen="")=>{select.replaceChildren(new Option(label,""));for(const i of items)select.add(new Option(i.name,i.id));select.value=chosen;};
 let chosenMove=null,running=false,previousScope=null,historyCursor=null,historyRevision=null,historyRows=[],historyPages=[],evalKey=null,ruleKey=null,editKey=null,sharedRuleKey=null;
 const days=["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"],form=id=>$(id).elements,scoreIds=["K01","K02","K03","K04","K05","K06"];
 const planForms=["room-edit","choice-form","commitment-form","participant-add","many-offering","explicit-components","report-detail","edit-rule","append-policy","batch-plan","split-component","shared-rule","shared-policy","shared-offering","shared-context","evaluation","new-offering","new-context","teacher-rule","teaching-policy","manual-session","auto-plan","edit-session"];
 const fillDays=(id,name,optional=false)=>{const s=form(id)[name];s.replaceChildren();if(optional)s.add(new Option("بدون روز دوم",""));days.forEach((v,i)=>s.add(new Option(v,String(i))));};
 for(const id of ["append-policy","shared-rule","shared-policy","teacher-rule","teaching-policy","manual-session","edit-session"]){fillDays(id,"day");if(form(id).day2)fillDays(id,"day2",true);if(form(id).day3)fillDays(id,"day3",true);}
 const opts=(s,items)=>values(s,items,"انتخاب کنید",s.value);
 const bound=(v,max)=>{const n=nullableInt(v);if(n!==null&&n>max)throw Error("Outside range");return n;};
 const windows=v=>[v.day,...(v.day2!==""?[v.day2]:[])].map(day=>({day:Number(day),startMinute:minute(v.start),endMinute:minute(v.end)}));
 const setEnabled=(id,yes)=>{for(const e of form(id))e.disabled=!yes;};
 const sessionChoice=()=>c.state().details?.sessions.find(x=>x.id===form("edit-session").id.value);
 function sessionButtons(){const x=sessionChoice(),s=c.state(),ok=x&&x.state==="draft"&&!s.file.archived&&!s.term.archived&&s.details?.context&&s.details.offerings.some(o=>o.id===x.offering&&o.state==="draft");$("session-edit").disabled=!ok||x.locked;$("session-lock").disabled=!ok||x.locked;$("session-unlock").disabled=!ok||!x.locked;$("session-cancel").disabled=!ok||x.locked;}
 function showPortfolioWarnings(host,warnings){
  if(!warnings?.length)return;
  const labels={
   "eligible-courses-below-minimum":"تعداد درس‌های مجاز کمتر از حداقل سبد است",
   "eligible-courses-below-quota":"درس‌های مجاز برای این شرط کافی نیستند",
   "quota-exceeds-global-maximum":"حداقل این شرط از سقف سبد بیشتر است",
   "quota-conflict":"حداقل یک شرط از سقف شرط دیگر بیشتر است",
   "disjoint-quotas-exceed-course-maximum":"شرط‌های بدون درس مشترک از سقف تعداد درس عبور می‌کنند",
   "commitments-exceed-course-maximum":"تعداد درس‌های تعهدشده از سقف سبد بیشتر است",
   "commitments-exceed-group-maximum":"تعداد گروه‌های تعهدشده از سقف سبد بیشتر است",
   "commitments-exceed-quota":"تعهدهای قطعی از سقف این شرط بیشترند",
   "commitments-disjoint-from-quota":"درس‌های تعهدشده خارج از این شرط، ظرفیت کافی برای حداقل آن باقی نمی‌گذارند",
   "commitment-ineligible":"یک درس تعهدشده دیگر برای استاد مجاز نیست",
   "commitment-outside-availability":"زمان تعهد قطعی خارج از ساعات حضور استاد است",
   "fixed-commitments-exceed-time-cap":"مدت تعهدهای قطعی از سقف زمانی استاد بیشتر است"
  };
  const list=document.createElement("ul");list.setAttribute("role","alert");
  for(const warning of warnings){
   const [key,...names]=warning.split(":"),item=document.createElement("li");
   item.textContent=Object.hasOwn(labels,key)?labels[key]:"شرایط سبد نیازمند بازبینی است";
   if(names.length){const title=document.createElement("bdi");title.textContent=names.join(":");item.append(" — ",title);}
   list.append(item);
  }
  host.append(list);
 }
 function showProposal(){
  const s=c.state(),p=s.preview?.proposals.find(x=>x.proposal===$("proposals").value),host=$("proposal-detail"),diag=$("proposal-technical");
  clearView(host);diag.textContent="";$("proposal-technical-box").hidden=!s.preview;if(!s.preview)$("proposal-technical-box").open=false;
  const review=proposalReviewSummary(s.preview,p);
  if(s.preview?.commitmentsSatisfied===false){
   const warning=document.createElement("p");warning.setAttribute("role","alert");warning.textContent="تعهدات قطعی کامل تأمین نشده‌اند؛ اعمال خودکار برنامه مجاز نیست.";
   host.append(warning);
   for(const c of s.preview.commitments||[]){
    if(c.satisfied===true)continue;
    const line=document.createElement("p"),teacher=s.details.instructors.find(x=>x.id===c.instructor)?.name||c.instructor,course=s.details.courses?.find(x=>x.id===c.course)?.name||c.course;
    line.textContent=teacher+" — "+course+": گروه قطعی "+c.requiredGroups+"، تخصیص "+c.assignedGroups+"، کمبود "+c.remainingGroups+"، اضافه "+c.excessGroups+"؛ زمان‌های قطعی "+c.matchedFixedGroups+" از "+c.requiredFixedGroups;
    host.append(line);
   }
  }
  if(s.preview?.teachingChoicesSatisfied===false){
   const warning=document.createElement("p");warning.setAttribute("role","alert");warning.textContent="شرایط الزامی سبد تدریس تأمین نشده‌اند؛ اعمال خودکار مجاز نیست.";host.append(warning);
   for(const x of s.preview.teachingChoices||[]){if(x.satisfied)continue;const line=document.createElement("p");line.textContent=(s.details.instructors.find(i=>i.id===x.instructor)?.name||x.instructor)+" — کمبود "+x.deficit+"، اضافه "+x.excess;host.append(line);for(const q of x.quotas||[]){if(q.advisory||!(q.deficit||q.excess))continue;const p=document.createElement("p");p.textContent=q.label+": کمبود "+q.deficit+"، اضافه "+q.excess;host.append(p);}}
  }
  if(s.preview)diag.textContent=JSON.stringify({selectedRank:p?.rank??null,selectedUnassigned:p?.unassignedTargets??null,bestProposalOutcomes:s.preview.bestProposalOutcomes,targets:s.preview.targets},null,2);
  if(p){
   const splitLabel=a=>{
    const shares=a.assignment.sizing?.shares;
    if(!shares)return "";
    return " · سهم درس‌ها: "+shares.map(v=>{
     const part=s.selectedOffering?.participants.find(x=>x.file===v.file&&x.course===v.course);
     return (part?part.name+" ("+part.code+"، "+part.programLabel+"، "+part.cohortLabel+")":v.file+" / "+v.course)+" "+v.seats+" نفر";
    }).join("، ");
   };
   const rows=p.assignments.map(a=>[[...s.details.offerings,...s.batchPicks].find(o=>o.id===a.template)?.courses.map(x=>x.name).join(" / ")||"گروه انتخاب‌شده",s.details.instructors.find(x=>x.id===a.assignment.instructor)?.name||("استاد پرونده "+a.assignment.instructorFile.slice(0,8)+" · "+a.assignment.instructor.slice(0,8)),(s.details.context.rooms.find(x=>x.id===a.assignment.room)?.name||"اتاق نامشخص")+(a.assignment.sizing?" · گروه "+(a.assignment.target+1)+"، ظرفیت مشترک اجزا "+a.assignment.sizing.seats+" از "+a.assignment.sizing.roomCapacity+splitLabel(a):""),days[a.assignment.slot.day]||"روز نامشخص",clock(a.assignment.slot.startMinute)+" – "+clock(a.assignment.slot.endMinute)]);
   const model={rows,unassigned:review.unassigned,qualityStatus:review.qualityStatus,quality:review.quality};
   if(window.VahedchiTypedViews)window.VahedchiTypedViews.proposal(host,model);else{
    const summary=document.createElement("p");summary.textContent="جلسات پیشنهادی: "+rows.length.toLocaleString("fa-IR")+" · اهداف بدون تخصیص: "+(model.unassigned===null?"نامشخص":model.unassigned.toLocaleString("fa-IR"));host.append(summary);
    const quality=document.createElement("p");quality.textContent=model.qualityStatus+(model.quality?" · کمترین میانگین درس: "+model.quality.minimum.toLocaleString("fa-IR")+" · میانگین کل: "+model.quality.mean.toLocaleString("fa-IR")+" · فاصله میان درس‌ها: "+model.quality.spread.toLocaleString("fa-IR"):"");host.append(quality);
    const list=document.createElement("ul");list.className="proposal-rows";for(const [course,teacher,room,day,time] of rows){const li=document.createElement("li"),title=document.createElement("strong"),detail=document.createElement("span"),clockLabel=document.createElement("bdi");title.textContent=course;title.dir="auto";clockLabel.dir="ltr";clockLabel.textContent=time;detail.append(day+" · ",clockLabel," · "+teacher+" · "+room);li.append(title,detail);list.append(li);}host.append(list);
   }

  }
  const bestNote=$("plan-best-outcomes");bestNote.textContent="";bestNote.hidden=!s.preview;
  if(s.preview){const note=bestNote;
   note.textContent="نتیجه بهترین پیشنهاد: "+(review.reasons===null?"جزئیات اهداف نامشخص است.":review.reasons.length?review.reasons.map(x=>x.label+" ("+x.count.toLocaleString("fa-IR")+")").join(" · "):"همه اهداف درخواست تخصیص یافته‌اند.");
   if(Number.isSafeInteger(p?.unservedStudents))note.textContent="پیشنهاد انتخابی در جست‌وجوی محدود · گروه جدید "+new Set(p.assignments.map(a=>a.assignment.target)).size+" · صندلی جدید "+p.studentCoverage+" · دانشجوی بدون ظرفیت "+p.unservedStudents;
   if(!s.preview.proposals.length&&s.preview.targets?.[0]?.headcountBudgets?.[0]?.seatsPerClone===null)note.textContent="تقاضای باقی‌مانده "+s.preview.targets[0].headcountBudgets.reduce((sum,x)=>sum+x.remainingStudents,0)+" نفر است. رده و ظرفیت اتاق‌ها، زمان‌ها و شرایط استاد را بررسی کنید.";
   if(!s.preview.proposals.length)note.textContent="پیشنهاد قابل ثبت وجود ندارد. "+note.textContent;
  }
  $("apply-plan").disabled=!p||!p.assignments.length||s.file.archived||s.term.archived;
 }
 function participantOptions(s){
  const f=form("participant-add");
  const courses=f.source.value==="local"?s.details?.courses:s.coord?.peer?.courses;
  values(f.course,courses||[],"انتخاب درس");
 }
 function showCoverage(){
  const o=c.state().selectedOffering,f=form("explicit-components");
  let message="";
  if(o&&f.components.value.trim()){
   try{
    const rows=VahedchiScopedClient.explicitComponents(o.participants,f.components.value);
    message=rows.length+" جزء با واحدهای نظری و عملی تمام درس‌ها تطبیق دارد.";
   }catch{message="قالب یا جمع واحدها برای همه درس‌ها معتبر نیست.";}
  }
  $("component-check").textContent=message;
 }
 async function previewMove(id,offset=0,keyboard=false,mode=$("move-mode").value){chosenMove=null;await act(()=>c.moveOptions(id,offset,mode),"مقصدهای مجاز بررسی شدند");
  if(c.state().moveReview?.id===id){
   const buttons=[...$("move-week").querySelectorAll("[data-move-session]")];
   const focus=keyboard?$("move-week").querySelector("[data-move-option]")||$("move-cancel"):buttons.find(b=>b.dataset.moveSession===id);
   focus?.focus({preventScroll:!keyboard});
  }
 }
 function repairLabel(option,mode,s){
  if(mode==="room")return "اتاق: "+(s.details?.context?.rooms.find(r=>r.id===option.room)?.name||option.room);
  if(mode==="teacher"){const t=s.moveBoard?.instructors.find(t=>t.id===option.instructor&&t.instructorFile===option.instructorFile);return "استاد: "+(t?t.name+" · "+t.fileName:option.instructor);}
  return days[option.day]+"، "+clock(option.startMinute)+" تا "+clock(option.endMinute);
 }
 function chooseMove(index){const s=c.state(),review=s.moveReview,option=review?.options[index];if(running||!option)return;
  chosenMove=index;for(const b of $("move-week").querySelectorAll("[data-move-option]"))b.setAttribute("aria-pressed",String(Number(b.dataset.moveOption)===index));
  $("move-confirm-text").textContent="تغییر به "+repairLabel(option,review.mode,s)+(option.conditional||option.commitmentImproves||option.portfolioImpact.improves?"؛ "+moveWarnings(option).join(" · "):"؛ بررسی قیود ثبت‌شده موفق");
  $("move-confirm").disabled=false;$("move-confirm").focus();
 }
 function portfolioImpactText(impact){
  const remaining=impact.unresolvedInstructors;
  return (impact.improves?"وضعیت سبد تدریس بهتر می‌شود":"محدودیت‌های الزامی سبد تدریس بدتر نمی‌شوند")+
   (remaining?"؛ سبد نیازمند اصلاح برای "+remaining.toLocaleString("fa-IR")+" استاد":"");
 }
 function moveWarnings(x){
  return [x.portfolioImpact.improves||x.portfolioImpact.unresolvedInstructors?portfolioImpactText(x.portfolioImpact):null,!x.commitmentChecked?"اثر بر تعهدات بررسی نشده":null,x.commitmentImproves?"بهبود تعهدات قطعی":null,x.capacityUnresolved?"ظرفیت نامشخص":null,!x.availabilityChecked?"شرایط حضور یا صلاحیت بررسی نشده":null,
   !x.occupiedLimitKnown?"سقف زمانی نامشخص":null,!x.creditCapKnown?"سقف واحد نامشخص":null,
   x.softCohortConflicts?"هشدار تداخل ورودی: "+x.softCohortConflicts.toLocaleString("fa-IR"):null].filter(Boolean);
 }
 function renderMoveBoard(s){
  const host=$("move-week"),d=s.details,board=s.moveBoard,review=s.moveReview,visible=!!d?.context;
  $("move-board").hidden=!visible;host.replaceChildren();chosenMove=null;$("move-confirm").disabled=true;$("move-confirm-text").textContent="";
  $("move-cancel").hidden=!review;$("move-previous").hidden=!review||review.offset===0;
  $("move-next").hidden=!review||review.offset+review.examined>=review.total;
  $("move-filters").hidden=!board;$("move-load").disabled=!visible||!!review;
  $("move-search").disabled=$("move-day-filter").disabled=$("move-mode").disabled=!!review;
  if(!visible){$("move-search").value="";$("move-day-filter").value="all";$("move-mode").value="time";return;}
  if(!board){$("move-status").textContent="برنامه کامل پرونده را دریافت کنید؛ هیچ تغییری خودکار ثبت نمی‌شود.";return;}
  const writable=!s.stale&&!s.file.archived&&!s.term.archived;
  const search=$("move-search").value.trim().toLocaleLowerCase("fa"),dayFilter=$("move-day-filter").value;
  const groups=new Map(board.offerings.map(o=>[o.id,o])),teachers=new Map(board.instructors.map(x=>[JSON.stringify([x.instructorFile,x.id]),x]));
  const roomNames=new Map(d.context.rooms.map(x=>[x.id,x.name]));
  const rows=board.sessions.filter(x=>{
   if(review)return true;
   const o=groups.get(x.offering),hay=[...o.courses.map(y=>y.name+" "+y.code),teachers.get(JSON.stringify([x.instructorFile,x.instructor]))?.name||"",roomNames.get(x.room)||""].join(" ").toLocaleLowerCase("fa");
   return (dayFilter==="all"||String(x.day)===dayFilter)&&hay.includes(search);
  });
  $("move-status").textContent=review?review.options.length.toLocaleString("fa-IR")+" مقصد بررسی‌شده در این صفحه؛ "+(review.examined-review.options.length).toLocaleString("fa-IR")+" مقصد قابل انتقال نبود. هیچ تغییری هنوز ثبت نشده است.":
   "نمایش "+rows.length.toLocaleString("fa-IR")+" از "+board.sessions.length.toLocaleString("fa-IR")+" جلسه پیش‌نویس پرونده. یک جلسه را برای بررسی مقصد انتخاب کنید.";
  for(let day=0;day<7;day++){
   if(!review&&dayFilter!=="all"&&String(day)!==dayFilter)continue;
   const col=document.createElement("section"),title=document.createElement("h4"),entries=[];col.className="move-day";title.textContent=days[day];col.append(title);
   for(const x of rows.filter(y=>y.day===day)){
    const o=groups.get(x.offering),b=document.createElement("button"),label=document.createElement("strong"),detail=document.createElement("span"),meta=document.createElement("span");
    b.type="button";b.className="move-source";b.dataset.moveSession=x.id;label.textContent=o.courses.map(y=>y.name).join(" / ");
    detail.textContent=clock(x.startMinute)+" – "+clock(x.endMinute)+" · "+(teachers.get(JSON.stringify([x.instructorFile,x.instructor]))?.name||"استاد پرونده دیگر");
    meta.textContent=(o.courses.length===1?((o.courses[0].theory100+o.courses[0].practical100)/100).toLocaleString("fa-IR")+" واحد · ":"")+
     (roomNames.get(x.room)||"اتاق نامشخص")+(x.locked?" · قفل‌شده":"");
    b.append(label,detail,meta);b.disabled=!writable||x.locked||!x.component||!x.policyTiming?.template||o.state!=="draft"||!d.policy;
    b.setAttribute("aria-pressed",String(review?.id===x.id));b.draggable=!b.disabled&&review?.id===x.id&&review.mode==="time";
    b.onclick=e=>previewMove(x.id,0,e.detail===0);
    b.ondragstart=e=>{if(!b.draggable){e.preventDefault();return;}e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",x.id);};
    entries.push({at:x.startMinute,kind:0,key:x.id,node:b});
   }
   for(const [index,x] of (review?.options||[]).entries())if(x.day===day){
    const b=document.createElement("button");b.type="button";b.className="move-target"+(x.conditional?" conditional":"");b.dataset.moveOption=String(index);
    b.setAttribute("aria-pressed","false");b.textContent=(x.conditional?"مقصد با هشدار":"مقصد بررسی‌شده")+" · "+repairLabel(x,review.mode,s);
    for(const warning of moveWarnings(x)){const span=document.createElement("span");span.textContent=warning;b.append(span);}
    b.onclick=()=>chooseMove(index);b.ondragover=e=>{if(!running&&review?.id&&review.mode==="time"){e.preventDefault();e.dataTransfer.dropEffect="move";}};
    b.ondrop=e=>{e.preventDefault();if(review?.mode==="time"&&e.dataTransfer.getData("text/plain")===review.id)chooseMove(index);};
    entries.push({at:x.startMinute,kind:1,key:String(index),node:b});
   }
   for(const entry of entries.sort((a,b)=>a.at-b.at||a.kind-b.kind||a.key.localeCompare(b.key)))col.append(entry.node);
   if(entries.length===0){const empty=document.createElement("p");empty.className="muted";empty.textContent="—";col.append(empty);}host.append(col);
  }
 }
 $("move-load").onclick=()=>act(()=>c.loadMoveBoard(),"برنامه هفتگی خوانده شد");
 for(const id of ["move-search","move-day-filter"])$(id).addEventListener("input",()=>{if(!running&&!c.state().moveReview)renderMoveBoard(c.state());});
 $("move-confirm").onclick=()=>{const review=c.state().moveReview,index=chosenMove;if(review&&index!==null)act(()=>c.applyMove(review.id,index),"جلسه ویرایش شد",()=>c.loadMoveBoard());};
 $("move-cancel").onclick=()=>{if(!running){const id=c.state().moveReview?.id;c.clearMoveReview();renderMoveBoard(c.state());const source=[...$("move-week").querySelectorAll("[data-move-session]")].find(b=>b.dataset.moveSession===id);(source||$("move-load")).focus();}};
 $("move-next").onclick=()=>{const r=c.state().moveReview;if(r)previewMove(r.id,r.offset+32,true,r.mode);};
 $("move-previous").onclick=()=>{const r=c.state().moveReview;if(r)previewMove(r.id,r.offset-32,true,r.mode);};
 let repairKey=null;
 function renderRepair(s){
  const board=s.moveBoard,d=s.details,host=$("repair-rows");
  const key=board&&d&&!s.file.archived&&!s.term.archived?JSON.stringify(board.pin):null;
  $("repair-editor").hidden=!key;
  if(key!==repairKey||!key){
   host.replaceChildren();$("repair-result").replaceChildren();$("repair-choice").replaceChildren();repairKey=key;
  }
  if(!key){$("repair-apply").disabled=true;$("repair-suggest").disabled=true;return;}
  const selected=new Set([...host.children].map(x=>x.dataset.session));
  const available=board.sessions.filter(x=>!x.locked&&x.state==="draft"&&!selected.has(x.id));
  const label=x=>board.offerings.find(o=>o.id===x.offering).courses.map(y=>y.name).join(" / ")+" · "+days[x.day]+" "+clock(x.startMinute)+" – "+clock(x.endMinute)+" · "+x.id.slice(0,8);
  opts($("repair-choice"),available.map(x=>({id:x.id,name:label(x)})));
  $("repair-add").disabled=host.children.length>=8||available.length===0;
  $("repair-preview").disabled=host.children.length<2;
  $("repair-suggest").disabled=host.children.length!==0||!available.some(x=>x.component&&x.policyTiming?.template);
  const result=$("repair-result");result.replaceChildren();
  if(s.repairSearch){const info=document.createElement("p"),q=s.repairSearch;info.textContent="بررسی محدود: "+q.examined+" از "+q.total+" جابه‌جایی هم‌نوع؛ "+q.feasible+" پیشنهاد قابل پیش‌نمایش."+(q.feasible?" بهترین موردِ بررسی‌شده در زیر آمده است.":" نتیجه به معنی ناممکن بودن تمام راه‌حل‌ها نیست.");result.append(info);}
  const review=s.repairReview;
  $("repair-apply").disabled=!review;
  if(review){
   const summary=document.createElement("p");summary.textContent="پیش‌نمایش "+review.sessions.length+" جلسه؛ "+(review.commitmentImpact.improves?"تعهدات بهتر می‌شوند.":"تعهدات بدتر نمی‌شوند.")+" "+portfolioImpactText(review.portfolioImpact)+". هنوز هیچ تغییری ثبت نشده است.";result.append(summary);
   const list=document.createElement("ul");
   const teacher=x=>board.instructors.find(t=>t.id===x.instructor&&t.instructorFile===x.instructorFile)?.name||"استاد نامشخص";
   const room=x=>d.context.rooms.find(r=>r.id===x.room)?.name||"اتاق نامشخص";
   for(const x of review.sessions){
    const old=board.sessions.find(y=>y.id===x.id),li=document.createElement("li");
    li.textContent=label(old)+" · "+teacher(old)+" / "+room(old)+" ← "+days[x.day]+" "+clock(x.startMinute)+" – "+clock(x.endMinute)+" · "+teacher(x)+" / "+room(x);
    if(x.capacityUnresolved||!x.eligibilityAvailabilityChecked||!x.occupiedLimitKnown||x.policyTiming?.creditCapKnown!==true||x.policyTiming?.softCohortConflicts>0)li.textContent+=" · نیازمند بازبینی قیود یا هشدار";
    list.append(li);
   }result.append(list);
  }
 }
 function invalidateRepair(){c.clearRepairReview();renderRepair(c.state());}
 function appendRepairRow(s,x,next=x){
  const id=x.id,host=$("repair-rows");
  if(!x||x.locked||host.children.length>=8||[...host.children].some(y=>y.dataset.session===id))return;
  const field=document.createElement("fieldset"),legend=document.createElement("legend");
  field.dataset.session=id;legend.textContent=s.moveBoard.offerings.find(o=>o.id===x.offering).courses.map(y=>y.name).join(" / ")+" · "+days[x.day]+" "+clock(x.startMinute)+" · "+id.slice(0,8);field.append(legend);
  const select=(name,label,items,chosen)=>{const l=document.createElement("label"),input=document.createElement("select");l.textContent=label;input.name=name;for(const i of items)input.add(new Option(i.name,i.id));input.value=chosen;l.append(input);field.append(l);};
  select("teacher","استاد",s.moveBoard.instructors.map(t=>({name:t.name+" · "+t.fileName,id:JSON.stringify([t.instructorFile,t.id])})),JSON.stringify([next.instructorFile,next.instructor]));
  select("room","اتاق",s.details.context.rooms,next.room);
  select("day","روز",days.map((name,i)=>({name,id:String(i)})),String(next.day));
  for(const [name,label,value] of [["start","شروع",clock(next.startMinute)],["end","پایان",clock(next.endMinute)]]){
   const l=document.createElement("label"),input=document.createElement("input");l.textContent=label;input.name=name;input.value=value;input.required=true;input.dir="ltr";l.append(input);field.append(l);
  }
  const remove=document.createElement("button");remove.type="button";remove.textContent="حذف از این پیش‌نمایش";remove.onclick=()=>{field.remove();invalidateRepair();$("repair-choice").focus();};field.append(remove);
  field.addEventListener("input",invalidateRepair);field.addEventListener("change",invalidateRepair);
  host.append(field);return field;
 }
 $("repair-add").onclick=()=>{
  if(running)return;const s=c.state(),x=s.moveBoard?.sessions.find(y=>y.id===$("repair-choice").value);if(!x)return;
  const field=appendRepairRow(s,x);if(field){invalidateRepair();field.querySelector("select").focus();}
 };
 $("repair-suggest").onclick=()=>{
  const id=$("repair-choice").value;if(running||!id||$("repair-rows").children.length)return;
  act(async()=>{const {review}=await c.suggestRepairSwap(id);if(review){const s=c.state();for(const next of review.sessions){const old=s.moveBoard.sessions.find(x=>x.id===next.id);appendRepairRow(s,old,next);}}},"بررسی جابه‌جایی پیشنهادی انجام شد");
 };
 $("repair-preview").onclick=()=>act(async()=>{
  const rows=[...$("repair-rows").children].map(field=>{
   const get=name=>field.querySelector('[name="'+name+'"]').value,[instructorFile,instructor]=JSON.parse(get("teacher"));
   return {id:field.dataset.session,instructorFile,instructor,room:get("room"),day:get("day"),start:get("start"),end:get("end")};
  });
  const result=await c.previewRepair(rows);
  if(result.refused){const e=Error("Batch refused without changes");e.status=422;throw e;}
 },"پیش‌نمایش چند جلسه آماده شد");
 $("repair-apply").onclick=()=>act(()=>c.applyRepair(),"اصلاح چند جلسه ثبت شد",()=>c.loadMoveBoard());
 $("repair-clear").onclick=()=>{if(!running){$("repair-rows").replaceChildren();invalidateRepair();$("repair-choice").focus();}};
 function renderPlanning(s){const d=s.details,ok=!!d&&!s.file.archived&&!s.term.archived,local=ok&&d.context?.files.length===1&&d.context.files[0].file===s.file.id,o=s.selectedOffering;
  for(const id of ["evaluation","new-offering","teaching-policy"])opts(form(id).course,d?.courses||[]);
  const localCourses=form("teacher-rule").course, selectedCourses=new Set(Array.from(localCourses.selectedOptions,o=>o.value));
  const localRule=s.rule?.instructor===form("teacher-rule").instructor.value&&ruleKey===s.rule?.instructor?s.rule.record:null;
  const localItems=new Map((d?.courses||[]).map(x=>[x.id,x.name]));
  for(const [f,id] of localRule?.eligible||[])if(f===s.file?.id&&!localItems.has(id))localItems.set(id,"درس ثبت‌شده خارج از صفحه جاری · "+id);
  localCourses.replaceChildren();for(const [id,name] of localItems){const o=new Option(name,id);o.selected=selectedCourses.has(id);localCourses.add(o);}
  for(const id of ["evaluation","teacher-rule","edit-session"])opts(form(id).instructor,d?.instructors||[]);
  renderOptions(s);
  for(const id of ["manual-session","edit-session"])opts(form(id).room,d?.context?.rooms||[]);
  opts($("offering"),(d?.offerings||[]).map(x=>({id:x.id,name:x.courses.map(y=>y.name).join(" / ")+" · "+x.id.slice(0,8)+(x.shared?" (مشترک)":"")+(x.state==="cancelled"?" (لغوشده)":"")})));
  if(o)$("offering").value=o.id;
  const peer=s.coord?.peer,ready=ok&&!!peer;
  opts($("peer-file"),s.coord?.files||[]);$("peer-file").value=peer?.file.id||"";
  $("peer-files").disabled=!ok;$("peer-next-files").disabled=!ok||!s.coord?.cursor;$("peer-next-courses").disabled=!ready||!peer.next;
  $("peer-summary").textContent=peer?peer.file.name+" · نسخه "+peer.file.revision+" · "+peer.courses.length+" درس":"";
  opts(form("shared-offering").main,d?.courses||[]);opts(form("shared-offering").other,peer?.courses||[]);
  setEnabled("shared-offering",ready);const canPin=ready&&!d.context&&peer.context===null;
  $("pin-peer").disabled=!canPin||s.contextPeers.length>=99||s.contextPeers.some(x=>x.id===peer.file.id);
  $("reset-peers").disabled=!s.contextPeers.length;
  $("context-peers").textContent=s.contextPeers.length?
   "محیط با پرونده جاری و فقط این پرونده‌ها ساخته می‌شود: "+s.contextPeers.map(x=>x.name+" · "+x.id.slice(0,8)).join("، "):
   "در صورت خالی بودن فهرست، پرونده جاری و پرونده دوم در محیط قرار می‌گیرند.";
  setEnabled("shared-context",ok&&!d.context&&(canPin||s.contextPeers.length>0));
  $("many-group").hidden=!ok||!d.context;
  participantOptions(s);
  $("group-parts").replaceChildren();
  for(const x of s.groupParts){
   const li=document.createElement("li");
   li.textContent=[x.name,x.programLabel,x.cohortLabel,x.file.slice(0,8),x.seats??"نامشخص"].join(" · ");
   $("group-parts").append(li);
  }
  $("undo-part").disabled=!s.groupParts.length;
  setEnabled("many-offering",ok&&s.groupParts.length>=2);
  const same=o?.participants.length>=2&&o.participants.every(x=>x.theory100===o.participants[0].theory100&&x.practical100===o.participants[0].practical100);
  const ids=o?[...new Set(o.participants.map(x=>x.file))]:[];
  const inContext=!!d?.context&&ids.includes(s.file.id)&&ids.every(id=>d.context.files.some(x=>x.file===id&&!x.archived));
  const canConfigure=ok&&o?.state==="draft"&&o.components.length===0&&(inContext||ready&&ids.length===2&&ids.includes(peer.file.id)&&ids.includes(s.file.id));
  $("configure-shared").disabled=!same||!canConfigure;
  $("explicit-editor").hidden=!canConfigure;
  const componentKey=o?JSON.stringify([s.workspace.id,s.term.id,o.id,o.revision]):"";
  if($("explicit-editor").dataset.group!==componentKey){
   $("explicit-components").reset();
   $("explicit-editor").dataset.group=componentKey;
  }
  $("component-parts").replaceChildren();
  for(const part of o?.participants||[]){
   const li=document.createElement("li");
   li.textContent=part.name+" · "+part.code+" · "+part.programLabel+" · "+part.cohortLabel+
    " · "+part.theory100/100+" نظری / "+part.practical100/100+" عملی";
   $("component-parts").append(li);
  }
  showCoverage();
  $("split-signatures").textContent=o?.participants.map(x=>x.name+" · "+x.theory100/100+" نظری / "+x.practical100/100+" عملی").join(" | ")||"";
  setEnabled("split-component",canConfigure&&o.participants.length===2);
  const whole=ok&&inContext&&d.context.files.length>1&&d.context.files.every(x=>!x.archived)&&o.state==="draft";
  opts(form("shared-rule").instructor,d?.instructors||[]);setEnabled("shared-rule",whole);setEnabled("shared-policy",whole&&!d.policy&&o.components.length>0);
  const sr=form("shared-rule").instructor.value;if(!s.rule||s.rule.instructor!==sharedRuleKey)sharedRuleKey=null;
  $("shared-rule-save").disabled=!whole||!sharedRuleKey||sharedRuleKey!==sr||s.rule?.instructor!==sr||s.rule?.record!==null;
  $("shared-rule-result").textContent=whole&&s.rule&&sharedRuleKey===sr?(s.rule.record?"شرایط قبلی موجود است؛ ویرایش کامل لازم است":"شرایط قبلی ثبت نشده"):"";
  const localGroup=ok&&o?.state==="draft"&&o.participants.length===1&&o.participants[0].file===s.file.id;
  $("offering-summary").textContent=o?o.participants.map(x=>x.name+" · سهم "+(x.seats??"نامشخص")).join(" / ")+" · "+o.components.length+" جزء":"";
  $("configure-component").disabled=!localGroup||o.components.length>0;
  opts(form("manual-session").component,(o?.components||[]).map(x=>({id:x.id,name:x.theory100/100+" نظری / "+x.practical100/100+" عملی"})));
  $("new-context").hidden=!!d?.context;$("local-teaching").hidden=!d?.context;
  for(const id of ["evaluation","new-offering"])setEnabled(id,ok);
  setEnabled("new-context",ok&&!d.context);setEnabled("teacher-rule",local);setEnabled("teaching-policy",local&&!d.policy);setEnabled("manual-session",ok&&inContext&&o.state==="draft"&&o.components.length>0);setEnabled("auto-plan",ok&&inContext&&o.state==="draft"&&o.components.length>0&&!!d.policy);setEnabled("edit-session",ok&&!!d.context);
  const rf=form("room-edit"),roomList=d?.context?.rooms??[],roomWritable=ok&&!!d.context&&d.context.files.every(x=>!x.archived)&&["root","manager"].includes(s.workspace.role);opts(rf.room,roomList);setEnabled("room-edit",roomWritable&&roomList.length>0);const selectedRoom=roomList.find(x=>x.id===rf.room.value);$("room-current").textContent=selectedRoom?"ظرفیت فعلی: "+(selectedRoom.capacity??"نامشخص")+" · "+({small:"کوچک",medium:"متوسط",large:"بزرگ"}[selectedRoom.class]??"طبقه‌بندی نشده"):"اتاق را انتخاب کنید";
  const er=form("edit-rule"),usable=ok&&!!d.context&&d.context.files.every(x=>!x.archived);opts(er.instructor,d?.instructors||[]);
  const loaded=usable&&!!s.rule?.record&&s.rule.instructor===er.instructor.value&&editKey===er.instructor.value;
  setEnabled("edit-rule",usable);for(const e of [er.remove,er.windows,er.cap,er.confirm,$("edit-rule-save")])e.disabled=!loaded;
  er.addSelected.disabled=!loaded||!inContext||o?.state!=="draft";if(er.addSelected.disabled)er.addSelected.checked=false;
  $("edit-rule-group").textContent=inContext?o.participants.map(x=>x.name).join(" / "):"گروهی برای افزودن انتخاب نشده است";
  if(!loaded){editKey=null;er.remove.replaceChildren();er.windows.value="";er.cap.value="";er.confirm.checked=false;}
  $("edit-rule-result").textContent=loaded?"شرایط فعلی خوانده شده؛ فقط حذف‌های انتخاب‌شده اعمال می‌شوند":"برای اصلاح، ابتدا شرایط استاد را بخوانید.";
  const ap=form("append-policy");opts(ap.source,(d?.policy?.policy?.templates||[]).map((x,i)=>({id:String(i),name:days[x.day]+" "+clock(x.startMinute)+"–"+clock(x.endMinute)+" · "+x.theory100/100+" نظری / "+x.practical100/100+" عملی"})));
  setEnabled("append-policy",usable&&!!d.policy&&!d.policy.policy.generation&&!d.sessions.some(x=>x.state==="draft")&&d.policy.policy.templates.length<200);
  const slots=$("planning-slots");
  const policyKey=d?.policy?JSON.stringify([s.workspace.id,s.term.id,d.context.id,d.policy.revision]):"";
  if(slots.dataset.policy!==policyKey){
   slots.replaceChildren();
   slots.dataset.policy=policyKey;
   const distinct=new Set();
   for(const t of d?.policy?.policy.templates||[]){
    const key=[t.day,t.startMinute,t.endMinute].join(":");
    if(distinct.has(key))continue;
    slots.add(new Option(days[t.day]+" · "+clock(t.startMinute)+" – "+clock(t.endMinute),String(distinct.size)));
    distinct.add(key);
   }
  }
  slots.disabled=!usable||!d.policy;
  const batch=form("batch-plan").targets,chosen=new Set([...batch.selectedOptions].map(x=>x.value));
  $("context-targets").hidden=!usable;
  opts($("batch-source"),(d?.context?.files||[]).map(x=>({id:x.file,name:(x.name||x.file)+" · "+x.file.slice(0,8)})));
  if(s.batchPage)$("batch-source").value=s.batchPage.sourceFile;
  opts($("batch-row"),(s.batchPage?.items||[]).map(x=>({id:x.id,name:x.courses.map(y=>y.name).join(" / ")+" · "+x.id.slice(0,8)})));
  $("batch-more").disabled=!s.batchPage?.next;
  $("batch-add").disabled=!s.batchPage?.items.length||s.batchPicks.length>=12;
  $("batch-note").textContent=s.batchPage?"گروه‌های قابل انتخاب در صفحه: "+s.batchPage.items.length+" · افزوده: "+s.batchPicks.length:"";
  const choices=new Map([...(d?.offerings||[]),...s.batchPicks].map(x=>[x.id,x]));
  batch.replaceChildren();for(const x of choices.values()){if(x.state!=="draft"||x.componentCount===0)continue;const option=new Option(x.courses.map(y=>y.name).join(" / ")+" · "+x.id.slice(0,8),x.id);option.selected=chosen.has(x.id);batch.add(option);}
  setEnabled("batch-plan",ok&&!!d.context&&!!d.policy&&d.context.files.every(x=>!x.archived)&&batch.options.length>0);
  const ek=s.evaluation&&form("evaluation").instructor.value&&form("evaluation").course.value?JSON.stringify([form("evaluation").instructor.value,form("evaluation").course.value]):null;
  $("evaluation-save").disabled=!ok||!ek||ek!==evalKey;$("evaluation-result").textContent=s.evaluation&&ek===evalKey?"امتیاز مستقیم: "+(s.evaluation.directScore??"نامشخص")+" · میانگین درس‌های ارزیابی‌شده: "+(s.evaluation.overallScore??"نامشخص")+
   " · تعداد درس‌ها: "+s.evaluation.evaluatedCourses+" · "+
   (s.evaluation.status==="estimated"?"برآورد از میانگین: "+s.evaluation.effectiveScore:
    s.evaluation.status==="measured"?"ارزیابی مستقیم":"بدون شواهد کافی"):"";
  for(const k of scoreIds)form("evaluation")[k].disabled=!ok||!ek||ek!==evalKey;
  const choiceForm=form("choice-form"),choiceEd=s.choiceEditor;
  opts(choiceForm.instructor,d?.instructors||[]);setEnabled("choice-form",ok&&!!d.context&&d.context.files.every(x=>!x.archived));
  const choiceReady=!!choiceEd&&choiceEd.instructor===choiceForm.instructor.value&&ok&&!!d.context&&d.context.files.every(x=>!x.archived);
  for(const x of Array.from(choiceForm))if(x!==choiceForm.instructor&&x!==$("choice-read"))x.disabled=!choiceReady;
  if(!choiceReady){$("choice-rows").replaceChildren();choiceForm.confirm.checked=false;}
  $("choice-status").replaceChildren();
  if(choiceReady)showPortfolioWarnings($("choice-status"),choiceEd.warnings);
  const choiceReport=$("choice-current");choiceReport.replaceChildren();
  for(const item of d?.teachingChoiceReview||[]){const line=document.createElement("p");line.textContent=(d.instructors.find(x=>x.id===item.instructor)?.name||item.instructor)+" — "+item.assignedCourses+" درس، "+item.assignedGroups+" گروه؛ کمبود "+item.deficit+"، اضافه "+item.excess+(item.advisoryPenalty?"؛ فاصله از ترجیحات "+item.advisoryPenalty:"");if(!item.satisfied)line.setAttribute("role","alert");choiceReport.append(line);for(const q of item.quotas||[]){const p=document.createElement("p");p.textContent=q.label+": "+q.assigned+"؛ کمبود "+q.deficit+"، اضافه "+q.excess+(q.advisory?" (ترجیحی)":" (الزامی)");choiceReport.append(p);}}
  const cf=form("commitment-form"),ce=s.commitmentEditor;
  opts(cf.instructor,d?.instructors||[]);setEnabled("commitment-form",ok&&!!d.context&&d.context.files.every(x=>!x.archived));
  const loadedCommitment=!!ce&&ce.instructor===cf.instructor.value&&ok&&!!d.context&&d.context.files.every(x=>!x.archived);
  if(loadedCommitment)opts(cf.course,ce.courses.map(x=>({id:JSON.stringify([x.file,x.course]),name:x.name+" · "+x.file.slice(0,8)+(x.eligible?"":" (دیگر مجاز نیست)")})));else cf.course.replaceChildren(new Option("ابتدا تعهدات استاد را بخوانید",""));
  const selectedCommitment=loadedCommitment&&!!cf.course.value;
  for(const field of [cf.course,cf.count,cf.fixed,cf.confirm,$("commitment-save")])field.disabled=!loadedCommitment;
  $("commitment-save").disabled=!selectedCommitment;
  $("commitment-release").disabled=!selectedCommitment||!ce?.items.some(x=>JSON.stringify([x.courseFile,x.course])===cf.course.value&&x.active);
  const report=$("commitment-current");report.replaceChildren();
  if(loadedCommitment)showPortfolioWarnings(report,ce.warnings);
  if(Array.isArray(d?.commitmentReview)){const note=document.createElement("p");const violations=d.commitmentReview.filter(x=>!x.satisfied);note.textContent=violations.length?"تعهدات نیازمند اصلاح: "+violations.length:"تمام تعهدات ثبت‌شده در برنامه فعلی تأمین شده‌اند.";if(violations.length)note.setAttribute("role","alert");report.append(note);for(const item of d.commitmentReview){const line=document.createElement("p"),teacher=d.instructors.find(x=>x.id===item.instructor)?.name||item.instructor,course=d.courses.find(x=>x.id===item.course)?.name||item.course;line.textContent=teacher+" — "+course+": "+item.assignedGroups+" از "+item.requiredGroups+" گروه؛ کمبود "+item.remainingGroups+"، اضافه "+item.excessGroups+"؛ زمان قطعی "+item.matchedFixedGroups+" از "+item.requiredFixedGroups;report.append(line);}}
  if(d?.scheduleReview){const review=d.scheduleReview,head=document.createElement("h4");head.textContent="بازبینی خودکار برنامه";report.append(head);
   const labels={"appointment-unresolved":"نوع همکاری نامشخص؛ ابتدا اصلاح شود","teacher-rules-unknown":"شرایط استاد ثبت نشده","teacher-ineligible":"استاد مجاز به تدریس نیست","teacher-unavailable":"خارج از زمان حضور استاد","occupied-limit-unknown":"سقف زمانی نامشخص","occupied-limit-exceeded":"تجاوز از سقف زمانی","teacher-overlap":"تداخل استاد","room-overlap":"تداخل اتاق","offering-overlap":"تداخل جلسات گروه","credit-cap-unknown":"سقف واحد نامشخص","credit-cap-exceeded":"تجاوز از سقف واحد","direct-quality-unknown":"ارزیابی مستقیم نامشخص","direct-quality-below-threshold":"ارزیابی کمتر از حداقل","duplicate-component":"جزء تکراری","hard-cohort-overlap":"تداخل قطعی ورودی","policy-evidence-stale":"شواهد الگو نیازمند بازبینی"};
   const note=document.createElement("p");note.textContent=review.checkedSessions+" جلسه بررسی شد؛ "+review.issues.length+" جلسه نیازمند بررسی"+(review.policyStatus==="checked"?"":review.policyStatus==="not-configured"?"؛ الگوی آموزشی تعریف نشده":"؛ شواهد الگوی آموزشی ناقص است");if(!review.valid)note.setAttribute("role","alert");report.append(note);
   for(const issue of review.issues){const row=document.createElement("p"),session=d.sessions.find(x=>x.id===issue.session);row.textContent=(session?days[session.day]+" "+clock(session.startMinute)+" — ":"")+"جلسه "+issue.session.slice(0,8)+": "+issue.codes.map(code=>labels[code]||code).join("، ");report.append(row);}
  }
  $("rule-save").disabled=!local||s.rule?.instructor!==form("teacher-rule").instructor.value||ruleKey!==form("teacher-rule").instructor.value;
  $("rule-result").textContent=s.rule&&s.rule.instructor===ruleKey?(s.rule.record?"شرایط ثبت‌شده":"شرایط ثبت نشده"):"";
  $("policy-result").textContent=d?.policy?"نسخه الگو "+d.policy.revision+"؛ بدون تأیید رسمی":"الگوی صریح ثبت نشده";
  tableRows("sessions",(d?.sessions||[]).map(x=>[days[x.day],clock(x.startMinute)+" – "+clock(x.endMinute),d.instructors.find(t=>t.id===x.instructor)?.name||"استاد پرونده دیگر",d.context.rooms.find(r=>r.id===x.room)?.name||"—",x.state==="cancelled"?"لغوشده":x.locked?"قفل":"پیش‌نویس"]));
  opts(form("edit-session").id,(d?.sessions||[]).filter(x=>x.state==="draft").map(x=>({id:x.id,name:days[x.day]+" "+clock(x.startMinute)+" · "+x.id.slice(0,8)})));sessionButtons();renderMoveBoard(s);renderRepair(s);
  opts($("proposals"),(s.preview?.proposals||[]).map((x,i)=>({id:x.proposal,name:"پیشنهاد "+(i+1)+" · "+x.assignments.length+" جلسه"+(x.studentCoverage>0?" · پوشش "+x.studentCoverage+" نفر":"")})));$("plan-diagnostics").textContent=s.preview?(s.preview.searchPruned?"جست‌وجو محدود شده است؛ ":"")+"پیشنهادها پیش‌نویس هستند؛ نتیجه بررسی و تخصیص‌های انجام‌نشده را قبل از ثبت بخوانید.":"";showProposal();
  $("archive").disabled=!ok;
 }
 const reportKeys={header:[["major","رشته"],["degree","مقطع"],["track","گرایش"],["programCode","کد رشته / گروه"],["headName","نام کامل مدیر گروه"],["registrationCodeSeries","سری / پیشوند کد ثبت در سامانه (پیش‌فرض)"],["registrationInstruction","دستور اجرایی ثبت در سامانه (پیش‌فرض)"]],offering:[["notes","توضیحات"],["examDate","تاریخ امتحان"],["examTime","زمان امتحان (HH:MM)"],["groupNumber","شماره گروه"],["registrationCodeSeries","سری / پیشوند کد ویژه این گروه (خالی = پیش‌فرض)"],["registrationInstruction","دستور اجرایی ویژه این گروه (خالی = پیش‌فرض)"]],session:[["givenName","نام استاد"],["familyName","نام خانوادگی استاد"]],pending:[["notes","توضیحات"],["capacity","ظرفیت (خالی = نامشخص)"]]};
 let reportFormKey=null;
 function clearReportFields(){reportFormKey=null;$("report-detail-fields").replaceChildren();form("report-detail").confirmStale.checked=false;$("report-stale-label").hidden=true;$("report-detail-save").disabled=true;}
 function renderReportEditor(s){const e=form("report-detail"),k=e.kind.value,d=s.details,items=k==="header"?[]:k==="offering"?(d?.offerings||[]).filter(x=>x.state==="draft").map(x=>({id:x.id,name:x.courses.map(y=>y.name).join(" / ")+" · "+x.id.slice(0,8)})):k==="session"?(d?.sessions||[]).filter(x=>x.state==="draft"&&d.offerings.some(o=>o.id===x.offering)).map(x=>({id:x.id,name:days[x.day]+" "+clock(x.startMinute)+" · "+x.id.slice(0,8)})):d?.courses||[];
  opts(e.entity,items);e.entity.disabled=k==="header"||!d;e.kind.disabled=!d;$("report-detail-read").disabled=!d||k!=="header"&&!e.entity.value;
  const entity=k==="header"?null:e.entity.value,v=s.reportDetail,matching=!!v&&v.kind===k&&v.entity===entity,key=matching?JSON.stringify([s.workspace.revision,s.file.id,k,entity,v.record?.revision??0]):null;
  if(!matching){clearReportFields();$("report-detail-state").textContent="ابتدا اطلاعات دقیق این مورد را بخوانید.";return;}
  if(reportFormKey!==key){clearReportFields();reportFormKey=key;const box=$("report-detail-fields"),fields=v.record?.fields||{};
   const add=(name,label,value)=>{const l=document.createElement("label"),i=document.createElement("input");l.textContent=label;i.name=name;i.value=value??"";if(name==="capacity")i.inputMode="numeric";if(name.startsWith("registration"))i.maxLength=250;l.append(i);box.append(l);};
   for(const [name,label] of reportKeys[k]){
    add(name,label,fields[name]);
    if(k!=="offering"||!name.startsWith("registration"))continue;
    const field=e.elements.namedItem(name),option=document.createElement("label"),blank=document.createElement("input");
    blank.type="checkbox";blank.name=name+"Blank";blank.checked=fields[name]==="";
    const update=()=>{field.readOnly=blank.checked;field.hidden=blank.checked;};
    blank.onchange=update;update();
    option.append(blank,document.createTextNode(name==="registrationCodeSeries"?"سری کد این گروه خالی بماند و از پیش‌فرض استفاده نشود":"دستور اجرایی این گروه خالی بماند و از پیش‌فرض استفاده نشود"));
    box.append(option);
   }
   if(k==="offering")for(const [i,x] of v.equivalents.entries()){const prior=(fields.equivalents||[]).find(y=>y.file===x.file&&y.course===x.course);const p=document.createElement("p");p.textContent="درس معادل: "+x.name+" · "+x.course.slice(0,8);box.append(p);add("eqType"+i,"نوع درس معادل",prior?.type);add("eqCode"+i,"کد برنامه معادل",prior?.programCode);}
  }
  $("report-detail-state").textContent=!v.record?"رکوردی ثبت نشده است":v.current?"رکورد فعلی، نسخه "+v.record.revision:"اطلاعات قدیمی است؛ تا بازبینی در خروجی استفاده نمی‌شود.";
  $("report-stale-label").hidden=!v.record||v.current;const locked=s.file.archived||s.term.archived;
  for(const x of $("report-detail-fields").querySelectorAll("input"))x.disabled=locked;e.confirmStale.disabled=locked;
  $("report-detail-save").disabled=locked||!!v.record&&!v.current&&!e.confirmStale.checked;
 }
 function detailButtons(){const d=c.state().details,k=$("detail-kind").value,stack=d?.pages[k];$("detail-position").textContent=stack?"صفحه "+stack.length+" · "+d[k].length+" مورد":"";$("detail-first").disabled=$("detail-previous").disabled=!stack||stack.length===1;$("detail-next").disabled=!d?.more[k];}
 let agendaView=null;
 function clearView(host){if(window.VahedchiTypedViews)window.VahedchiTypedViews.clear(host);else host.replaceChildren();}
 function applyAgendaMode(){const listOnly=$("agenda-mode").value==="list";for(const id of ["agenda-timeline","agenda-grid-note","agenda-list-link"])$(id).hidden=listOnly;}
 function clearAgenda(){
  $("manual-feedback").textContent="";
  $("agenda-course").replaceChildren(new Option("همه درس‌ها",""));
  $("agenda-cohort").replaceChildren(new Option("همه ورودی‌ها",""));
  agendaView=null;$("agenda").hidden=true;clearView($("agenda-grid"));clearView($("agenda-list"));$("agenda-meta").textContent="";$("agenda-visible-count").textContent="";$("agenda-mode").value="both";applyAgendaMode();$("agenda-day").value="all";$("agenda-instructor").replaceChildren(new Option("همه استادان",""));}
 function renderOverview(s){let v;try{v=scopeOverview(s);}catch{v=null;}const box=$("overview-metrics");clearView(box);$("overview-demand").textContent="";if(!v){$("overview-note").textContent="پرونده را انتخاب و اطلاعات آن را بازخوانی کنید.";return;}
  $("overview-note").textContent="فقط داده‌های صفحه جاری · جلسات مربوط به صفحه محیط مشترک"+(v.archived?" · بایگانی و فقط خواندن":"");
  if(window.VahedchiTypedViews)window.VahedchiTypedViews.overview(box,v);else for(const [label,num] of [["درس",v.courses],["استاد",v.instructors],["گروه فیزیکی",v.groups],["جلسه فعال محیط",v.contextSessions]]){const card=document.createElement("div"),name=document.createElement("span"),value=document.createElement("strong");name.textContent=label;value.textContent=num.toLocaleString("fa-IR");card.append(name,value);box.append(card);}
  $("overview-note").textContent+=" · جلسات قفل‌شده از میان فعال‌ها "+v.locked+" · جلسات لغوشده "+v.cancelled;
  const d=v.demand;$("overview-demand").textContent="صفحه "+d.page.toLocaleString("fa-IR")+" تقاضا: "+d.known+" درس با تقاضای مشخص، "+d.unknown+" نامشخص؛ "+d.requested+" گروه درخواستی، "+d.assigned+" گروه ثبت‌شده برای تقاضای مشخص، "+d.remaining+" باقی‌مانده، "+d.excess+" مازاد."+(d.more?" صفحات بیشتری وجود دارد.":"");
 }
 function renderAgenda(){
  if(!agendaView)return;
  const course=$("agenda-course").value,cohort=$("agenda-cohort").value;
  const matches=x=>!course&&!cohort||x.courses?.some(p=>(!course||p.id===course)&&(!cohort||p.cohort===cohort));
  const v={...agendaView,days:agendaView.days.map(d=>({...d,sessions:d.sessions.filter(matches)}))};
  const grid=$("agenda-grid"),list=$("agenda-list"),choice=$("agenda-day").value,instructor=$("agenda-instructor").value,showGrid=$("agenda-mode").value!=="list";
  $("agenda-meta").textContent=v.termLabel+" · "+v.fileLabel+" · نسخه "+v.revision+" · "+v.count+" جلسه";$("agenda").hidden=false;
  const visible=v.days.filter(d=>choice==="all"||String(d.day)===choice).reduce((n,d)=>n+d.sessions.filter(x=>!instructor||x.instructor===instructor).length,0);
  $("agenda-visible-count").textContent="نمایش "+visible.toLocaleString("fa-IR")+" از "+v.count.toLocaleString("fa-IR")+" جلسه"+(visible===0?"؛ جلسه‌ای با این فیلترها یافت نشد.":"");applyAgendaMode();
  if(window.VahedchiTypedViews){window.VahedchiTypedViews.agenda(grid,list,v,{day:choice,instructor,showGrid});return;}
  grid.replaceChildren();list.replaceChildren();const shown=v.days.filter(d=>choice==="all"||String(d.day)===choice).map(d=>({...d,sessions:d.sessions.filter(x=>!instructor||x.instructor===instructor)})),height=(v.end-v.start)*1.1;
  if(showGrid){const axis=document.createElement("div");axis.className="agenda-axis";const spacer=document.createElement("div");spacer.className="agenda-day-title";spacer.textContent="ساعت";axis.append(spacer);const ticks=document.createElement("div");ticks.className="agenda-track";ticks.style.height=height+"px";for(let min=Math.ceil(v.start/60)*60;min<v.end;min+=60){const tick=document.createElement("span");tick.textContent=clock(min);if(min===v.start)tick.className="axis-start";tick.style.top=(min-v.start)*1.1+"px";ticks.append(tick);}axis.append(ticks);grid.append(axis);}
  for(const d of shown){const col=document.createElement("div"),title=document.createElement("h4"),track=document.createElement("div"),heading=document.createElement("h4"),ul=document.createElement("ul");col.className="agenda-col";title.className="agenda-day-title";title.textContent=days[d.day];track.className="agenda-track";track.style.height=height+"px";heading.textContent=days[d.day]+" · "+d.sessions.length+" جلسه";ul.className="agenda-items";
   if(showGrid)for(let min=Math.ceil(v.start/60)*60;min<v.end;min+=60){const line=document.createElement("div");line.className="agenda-line";line.style.top=(min-v.start)*1.1+"px";track.append(line);}
   for(const x of d.sessions){const li=document.createElement("li"),label=document.createElement("strong"),detail=document.createElement("span");if(showGrid){const card=document.createElement("div"),time=document.createElement("span"),name=document.createElement("strong");card.className="agenda-event"+(x.external?" external":"");card.style.top=(x.startMinute-v.start)*1.1+"px";card.style.height=(x.endMinute-x.startMinute)*1.1+"px";card.style.insetInlineStart=(100*x.lane/x.lanes)+"%";card.style.width=(100/x.lanes)+"%";time.textContent=clock(x.startMinute)+"–"+clock(x.endMinute);time.dir="ltr";name.textContent=x.title;name.dir="auto";card.append(time,name);for(const b of x.breaks){const marker=document.createElement("i");marker.className="agenda-break";marker.style.top=((b.startMinute-x.startMinute)/(x.endMinute-x.startMinute)*100)+"%";marker.style.height=((b.endMinute-b.startMinute)/(x.endMinute-x.startMinute)*100)+"%";card.append(marker);}track.append(card);}
    label.textContent=x.title;detail.textContent=clock(x.startMinute)+" – "+clock(x.endMinute)+" · "+(x.instructor||"استاد نامشخص")+" · "+(x.room||"اتاق نامشخص")+" · گروه "+(x.group||"نامشخص")+(x.provisional?" (موقت)":"")+(x.external?" · زمان گزارش‌شده بیرونی، بدون رزرو محلی":"")+(x.coverageUnknown?" · پوشش نامشخص":"");li.append(label,detail);const timing=document.createElement("span");timing.className="agenda-timing";timing.textContent=x.external?"زمان تدریس محلی ندارد":x.teachingMinutes===null?"زمان تدریس نامشخص":"تدریس: "+x.teachingMinutes+" دقیقه · اشغال: "+(x.endMinute-x.startMinute)+" دقیقه · "+x.segments.map(y=>(y.kind==="theory"?"نظری":"عملی")+" "+clock(y.startMinute)+"–"+clock(y.endMinute)).join(" / ")+(x.breaks.length?" · وقفه: "+x.breaks.map(b=>clock(b.startMinute)+"–"+clock(b.endMinute)).join(" / "):"");li.append(timing);ul.append(li);}
   if(!d.sessions.length){const li=document.createElement("li");li.textContent="جلسه‌ای ثبت نشده است.";ul.append(li);}if(showGrid){col.append(title,track);grid.append(col);}list.append(heading,ul);}
  $("agenda-meta").textContent=v.termLabel+" · "+v.fileLabel+" · نسخه "+v.revision+" · "+v.count+" جلسه";$("agenda").hidden=false;
 }
 $("agenda-course").onchange=$("agenda-cohort").onchange=$("agenda-day").onchange=$("agenda-instructor").onchange=renderAgenda;$("agenda-mode").onchange=renderAgenda;
 function clearSecret(){$("one-time-user").value="";$("one-time-value").value="";$("one-time-secret").hidden=true;}
 function showSecret(v){const s=c.state();if(v?.secret&&s.session&&!s.stale&&(s.globalRole==="root"||s.workspace?.role==="manager")){$("one-time-user").value=v.username;$("one-time-value").value=v.secret;$("one-time-secret").hidden=false;}}
 $("dismiss-secret").onclick=clearSecret;window.addEventListener("pagehide",clearSecret);
 const roleLabel=x=>({root:"مدیر سامانه",manager:"مدیر گروه",representative:"نماینده",member:"عضو"})[x]||"نامشخص";
 const invitationLabel=x=>({none:"بدون دعوت",accepted:"پذیرفته",pending:"در انتظار",expired:"منقضی",cancelled:"لغوشده",invalid:"نامعتبر"})[x]||"نامشخص";
 function tableRows(id,rows){const host=$(id);clearView(host);if(window.VahedchiTypedViews){if(rows.length)window.VahedchiTypedViews.table(host,rows);return;}for(const cells of rows){const tr=document.createElement("tr");for(const value of cells){const td=document.createElement("td");td.textContent=value;tr.append(td);}host.append(tr);}}
 function accountButtons(s){const a=s.selectedAccount,exact=a?.id===$("admin-account").value&&a?.role==="member";$("account-read").disabled=!s.accountPage||!$("admin-account").value;for(const op of ["disable","enable","reset"])$("account-"+op).disabled=!exact||(op==="enable"&&a.active)||(op==="disable"&&!a.active);setEnabled("grant-existing",!!exact&&a.active&&!!s.workspace);$("account-summary").textContent=exact?a.username+" · نسخه "+a.generation+" · "+(a.active?"فعال":"غیرفعال"):"ابتدا حساب را به‌صورت دقیق بازخوانی کنید.";}
 function renderAdmin(s){const root=s.session&&s.globalRole==="root"&&!s.stale,can=!!s.session&&!s.stale&&!!s.workspace&&["root","manager"].includes(s.workspace.role);$("workspace").dataset.role=s.session&&!s.stale&&s.globalRole!=="root"?"member":"other";$("admin-panel").hidden=!root&&!can;$("root-admin").hidden=!root;$("member-admin").hidden=!can;
  $("admin-title").textContent=root?"مدیریت سامانه و دسترسی‌ها":"مدیریت نمایندگان";$("admin-scope").textContent=can?s.workspace.name+" · نسخه "+s.workspace.revision:"";$("file-picker").hidden=root;$("file-choice").hidden=root;$("file-filter").hidden=root||!s.term;$("file-page-note").hidden=root||!s.term;$("first-files").hidden=root;$("previous-files").hidden=root||s.filePage<=1;$("more-files").hidden=root||!s.fileCursor;$("archive-term").disabled=!root||!s.term||s.term.archived;const assignment=$("assign-semester");assignment.hidden=!root||!s.term||s.term.archived||!!s.term.semester;for(const e of assignment.elements)e.disabled=assignment.hidden;
  tableRows("admin-accounts",(s.accountPage?.items||[]).map(x=>[x.username,roleLabel(x.role),x.active?"فعال":"غیرفعال",x.generation]));opts($("admin-account"),(s.accountPage?.items||[]).map(x=>({id:x.id,name:x.username+" · "+roleLabel(x.role)})));$("account-next").disabled=!s.accountPage?.after;accountButtons(s);
  tableRows("admin-members",(s.members?.items||[]).map(x=>[x.name,roleLabel(x.role),x.membershipActive?"فعال":"لغوشده",x.accountActive?"فعال":"غیرفعال",invitationLabel(x.acceptanceState)]));opts($("revoke-member"),(s.members?.items||[]).filter(x=>x.membershipActive&&(root||x.role==="representative")).map(x=>({id:x.actor,name:x.name+" · "+roleLabel(x.role)})));$("member-revoke").disabled=!can||!$("revoke-member").value;$("members-next").disabled=!s.members?.after;
  const roles=form("invite-member").role;roles.options[1].disabled=!root;if(!root)roles.value="representative";setEnabled("invite-member",can);if(!root)for(const id of ["create-workspace","publish-term","grant-existing"])$(id).reset();if(!can)$("invite-member").reset();
 }
 let fileFilterKey=null;
 function renderFileFilter(s){
  const key=s.session&&!s.stale&&s.term?JSON.stringify([s.workspace.id,s.workspace.revision,s.term.id,s.term.revision,s.filePage,s.files.map(x=>x.id)]):null;
  const input=$("file-search");if(key!==fileFilterKey||key===null)input.value="";fileFilterKey=key;
  const matches=filterFilePage(s.files,input.value),selected=s.files.find(x=>x.id===s.file?.id),rows=selected&&!matches.some(x=>x.id===selected.id)?[selected,...matches]:matches;
  values($("files"),rows.map(x=>({...x,name:fileDisplayName(x)})),"انتخاب پرونده",s.file?.id);
  input.disabled=!key;$("file-page-note").textContent=key?(s.filePage?"صفحه "+s.filePage:"فهرست پس از تغییر؛ برای مرور کامل از صفحه اول شروع کنید")+" · "+matches.length+" از "+s.files.length+" پرونده این صفحه"+(s.fileCursor?" · صفحه بعد موجود است":"")+(selected&&!matches.some(x=>x.id===selected.id)?" · پرونده انتخاب‌شده حفظ شده":""):"";
 }
 $("file-search").oninput=()=>renderFileFilter(c.state());
 function render(){const s=c.state(),d=s.details,scopeKey=s.session&&s.workspace?JSON.stringify([s.workspace.id,s.term?.id??null,s.file?.id??null]):null;
  if(scopeKey!==previousScope||!s.session||s.stale){for(const id of ["new-file","rename-file","catalog-edit","new-course","new-teacher","demand","create-workspace","publish-term","invite-member","grant-existing",...planForms])$(id).reset();evalKey=null;ruleKey=null;editKey=null;sharedRuleKey=null;clearHistory();clearNav();$("headcount-preview-result").textContent="";$("demand-unit-summary").textContent="";$("semester-code-preview").textContent="";}previousScope=scopeKey;
  const loginEntry=location.pathname==="/login";
  if(!s.session)$("signin").reset(); $("welcome").hidden=s.session;$("public-landing").hidden=s.session||loginEntry;$("login-panel").hidden=s.session||!loginEntry;$("signin").hidden=s.session||!loginEntry;
  $("public-nav").hidden=s.session||loginEntry;$("app-header").hidden=!s.session;$("mast-brand").href=s.session?"#main":"/";
  $("mast-brand").setAttribute("aria-label",s.session?"واحدچی، محتوای فضای کاری":"واحدچی، صفحه اصلی");
  document.title=s.session?"واحدچی | فضای کاری":loginEntry?"واحدچی | ورود":"واحدچی | برنامه‌ریزی دروس دانشگاهی";
  $("workspace").hidden=!s.session;$("details").hidden=!s.file||s.globalRole==="root";
  values($("spaces"),s.workspaces,"انتخاب فضا",s.workspace?.id);values($("terms"),s.terms.map(t=>({...t,name:termDisplay(t)})),"انتخاب ترم",s.term?.id);renderFileFilter(s);
  $("more-spaces").hidden=!s.workspaceAfter;$("more-terms").hidden=!s.termAfter;$("more-files").hidden=!s.fileCursor;$("new-file").hidden=!s.term||s.term.archived||s.globalRole==="root";
  $("scope").textContent=s.file?[s.workspace.name,termDisplay(s.term),s.file.name,"نسخه "+s.workspace.revision+"/"+s.term.revision+"/"+s.file.revision,s.term.archived||s.file.archived?"بایگانی؛ فقط خواندن":"پیش‌نویس"].join(" · "):"";
  clearView($("courses"));clearView($("teachers"));$("report-summary").textContent="";clearAgenda();clearEducationReview();renderOverview(s);$("context").textContent=d?.context?.name||"";
  const demands=new Map((d?.demand||[]).map(x=>[x.id,x]));
  tableRows("courses",(d?.courses||[]).map(x=>{const row=demands.get(x.id);return [x.code,x.name,x.theory100/100,x.practical100/100,row?(row.mode==="students"?(row.requestedStudents==null?"نامشخص":row.requestedStudents)+" نفر":(row.requested??"نامشخص")):"در صفحه تقاضا نیست",row?.draftGroups??"—"];}));
  const groups=instructorGroups(d?.instructors||[]);
  if(window.VahedchiTypedViews)window.VahedchiTypedViews.faculty($("teachers"),groups);
  else for(const group of groups){
   const li=document.createElement("li"),title=document.createElement("strong"),list=document.createElement("ul");
   title.textContent=group.title+" · "+group.people.length.toLocaleString("fa-IR");
   for(const person of group.people){
    const row=document.createElement("li"),name=document.createElement("bdi");
    name.textContent=person.name;row.append(name," · "+person.detail);list.append(row);
   }
   li.append(title,list);$("teachers").append(li);
  }
  values($("demand").elements.course,d?.demand||[],"انتخاب درس");
  $("page-note").textContent=d?"فهرست‌ها مستقل صفحه‌بندی می‌شوند؛ نبودن تقاضا در صفحه جاری به معنای نامشخص بودن آن نیست. تغییر صفحه انتخاب‌های عملیاتی را بازخوانی می‌کند.":"";
  detailButtons();$("first-spaces").disabled=!s.session;$("first-terms").disabled=!s.workspace;$("first-files").disabled=!s.term;
  const disabled=!s.file||s.file.archived||s.term.archived||!d;for(const form of [$("new-course"),$("new-teacher"),$("demand")])for(const x of form.elements)x.disabled=disabled;
  if(!s.evaluation||!evalKey){evalKey=null;for(const k of scoreIds)form("evaluation")[k].value="";}if(!s.rule||!ruleKey){ruleKey=null;form("teacher-rule").cap.value="";}renderPlanning(s);renderCoordination(s);renderReportEditor(s);renderAdmin(s);renderLegacy(s);renderHistory(s);renderCatalog(s);renderReuse(s);renderRegistration(s);renderGenerator(s);
 }
 async function act(fn,success="انجام شد",refreshDetails=false){if(running)return;const prior=document.activeElement,wasSignedIn=c.state().session,panels=["signin","accept-panel","workspace","details","education-editor","admin-panel","audit-panel","legacy-panel"];clearSecret();running=true;status("در حال دریافت…","busy");for(const id of panels){$(id).inert=true;$(id).setAttribute("aria-busy","true");}try{await fn();if(refreshDetails){status("ثبت شد؛ در حال بازخوانی","saved");await c.loadDetails();if(typeof refreshDetails==="function")await refreshDetails();}render();status(success);}
 catch(e){render();const saved=$("status").dataset.state==="saved";status(e.status===409?(saved?"ثبت انجام شد؛ اطلاعات تغییر کرده، فضا را دوباره انتخاب کنید":"اطلاعات تغییر کرده؛ فضا را دوباره انتخاب کنید. ثبت خودکار انجام نشد."):e.status===401||e.status===403||e.status===404?"دسترسی برقرار نیست؛ دوباره وارد شوید.":e.status===422?"اطلاعات یا قالب خروجی معتبر نیست؛ ورودی را بررسی کنید.":"عملیات تأیید نشد؛ اطلاعات را بازخوانی کنید.",e.status===409?"stale":"error");}
 finally{for(const id of panels){$(id).inert=false;$(id).removeAttribute("aria-busy");}running=false;const signedIn=c.state().session;const available=el=>el instanceof HTMLElement&&el.isConnected&&el.getClientRects().length>0&&!el.matches(":disabled")&&!el.closest("[hidden],[inert]");if(signedIn&&!wasSignedIn){$("spaces").focus({preventScroll:true});}else if(!signedIn&&wasSignedIn){form("signin").username.focus({preventScroll:true});}else if(!available(document.activeElement)||document.activeElement===document.body){const target=available(prior)?prior:signedIn?$("spaces"):form("signin").username;target.focus({preventScroll:true});}}}
 const submit=(id,fn)=>$(id).addEventListener("submit",e=>{e.preventDefault();const form=e.currentTarget,fields=Object.fromEntries(new FormData(form));fn(fields,form);});
 function renderExternal(s){
  const row=s.external?.items.find(x=>x.id===$("external-row").value);
  const fields=form("external-form"),data=row?.details;
  $("external-form").reset();
  const courses=[...(s.details?.courses||[])];
  if(row&&!courses.some(x=>x.id===row.course))courses.push({id:row.course,name:row.course});
  values(fields.course,courses,"انتخاب درس",row?.course||"");
  setEnabled("external-form",!!s.details&&!s.file.archived&&!s.term.archived&&data?.status!=="cancelled");
  if(row){
   fields.course.disabled=fields.direction.disabled=true;
   fields.direction.value=row.direction;
   for(const [key,value] of Object.entries(data))if(fields.namedItem(key))fields.namedItem(key).value=value??"";
   fields.start.value=data.startMinute==null?"":clock(data.startMinute);
   fields.end.value=data.endMinute==null?"":clock(data.endMinute);
   fields.link.checked=!!row.localOffering;
  }
  $("external-info").textContent=row?.localOffering?
   "گروه پیوندی "+row.localOffering.slice(0,12)+(row.localLinkCurrent?"":" · نیازمند بازبینی"):
   s.external&&!s.external.items.length?"درخواستی ثبت نشده است":"";
 }
 function renderCoordination(s){
  const d=s.details,o=s.selectedOffering,editable=!!d&&!s.file.archived&&!s.term.archived;
  $("external-first").disabled=!d;
  $("external-next").disabled=!s.external?.nextAfter;
  values($("external-row"),(s.external?.items||[]).map(x=>({id:x.id,name:x.details.sourceDepartment+" · "+x.id.slice(0,8)})),"درخواست جدید",$("external-row").value);
  renderExternal(s);
  const box=$("allocation-parts"),a=form("allocation-form");
  box.replaceChildren();
  a.capacity.value=o?.capacity?.physicalCapacity??"";
  a.responsibleDepartment.value=o?.review?.responsibleDepartment??"";
  for(const [i,p] of (o?.participants||[]).entries()){
   const group=document.createElement("fieldset"),legend=document.createElement("legend");
   legend.textContent=p.name+" · "+p.file.slice(0,8);
   group.append(legend);
   function field(key,label,value,options){
    const wrapper=document.createElement("label"),control=document.createElement(options?"select":"input");
    control.name=key+i;
    if(options)for(const [id,title] of options)control.add(new Option(title,id));
    control.value=value??"";
    wrapper.append(label,control);group.append(wrapper);
   }
   field("seats","سهم ظرفیت",p.seats);
   field("coverage","پوشش",p.coverage,[["pending","در انتظار"],["common","مشترک"],["additional-required","نیازمند جزء تکمیلی"]]);
   field("source","گروه مبدأ",o.review?.participants?.find(x=>x.file===p.file&&x.course===p.course)?.sourceDepartment);
   field("approver","تأییدکننده",p.approver);
   field("reference","مرجع پوشش",p.approvalRef);
   box.append(group);
  }
  setEnabled("allocation-form",editable&&o?.state==="draft");
  $("policy-review-result").textContent="";
  $("policy-check").disabled=!d?.context;
  const f=form("policy-revision"),policy=d?.policy?.policy;
  $("policy-revision").reset();
  values(f.course,d?.courses||[],"بدون تغییر ورودی");
  $("cohort-summary").textContent=(policy?.cohorts||[]).map(x=>x.cohort+" · "+x.course.slice(0,8)+" · "+x.mode).join("، ");
  if(policy){
   f.reference.value=policy.evidenceReference;
   f.quality.value=policy.minimumDirectQuality??"";
   f.known.checked=policy.requireKnownCreditCap;
   f.theory.value=policy.minutesPerTheoryCredit;
   f.practice.value=policy.minutesPerPracticalCredit;
   f.templates.value=policy.templates.map(t=>[t.day,t.theory100/100,t.practical100/100,
    ...t.segments.map(x=>(x.kind==="theory"?"T":"P")+clock(x.startMinute)+"-"+clock(x.endMinute))].join(" ")).join("\n");
  }
  setEnabled("policy-revision",editable&&!!policy&&!d.sessions.some(x=>x.state==="draft")&&d.context.files.every(x=>!x.archived));
  if(policy?.generation){f.theory.disabled=f.practice.disabled=f.templates.disabled=true;}
 }
 fillDays("external-form","day",true);
 form("external-form").day.options[0].text="زمان نامشخص";
 $("external-first").onclick=()=>act(()=>c.externalPage());
 $("external-next").onclick=()=>act(()=>c.externalPage(true));
 $("external-row").onchange=()=>renderExternal(c.state());
 submit("external-form",v=>act(()=>{
  const s=c.state(),fields={};
  for(const k of ["sourceDepartment","responsibleDepartment","status","reportedInstructor","reportedAppointment",
   "reportedHomeDepartment","groupNumber","reviewer","evidenceRef"])fields[k]=v[k].trim()||null;
  fields.requestedSeats=bound(v.requestedSeats,1000000);
  fields.reservedSeats=bound(v.reservedSeats,1000000);
  fields.day=nullableInt(v.day);
  fields.startMinute=v.start?minute(v.start):null;
  fields.endMinute=v.end?minute(v.end):null;
  const id=$("external-row").value,prior=s.external?.items.find(x=>x.id===id);
  if(v.link&&!s.selectedOffering)throw Error("Select the linked group");
  if(prior?.localOffering&&prior.localOffering!==(v.link?s.selectedOffering.id:null)&&
   !confirm("پیوند قبلی گروه تغییر کند؟"))throw Error("Link change declined");
  return c.saveExternal(id,v.course,v.direction,fields,v.link?s.selectedOffering.id:null);
 },"هماهنگی بیرونی ثبت شد",true));
 submit("allocation-form",v=>act(()=>{
  const parts=c.state().selectedOffering.participants.map((p,i)=>({
   seats:bound(v["seats"+i],1000000),coverage:v["coverage"+i],approver:v["approver"+i].trim()||null,
   approvalRef:v["reference"+i].trim()||null,sourceDepartment:v["source"+i].trim()||null
  }));
  return c.reviewOffering(bound(v.capacity,1000000),v.responsibleDepartment.trim()||null,parts);
 },"بازبینی ثبت شد",true));
 $("cancel-offering").onclick=()=>{if(confirm("گروه انتخابی لغو شود؟"))act(()=>c.cancelOffering(),"گروه لغو شد",true);};
 $("policy-check").onclick=async()=>{
  let result;
  await act(async()=>{result=await c.revalidatePolicy();});
  if(result)$("policy-review-result").textContent=result.valid===null?"سیاست تعریف نشده است":
   result.checkedSessions+" جلسه بررسی شد · "+result.issues.length+" مورد نیازمند اصلاح "+
   result.issues.map(x=>x.session.slice(0,8)+" ("+x.codes.join("، ")+")").join("، ");
 };
 submit("policy-revision",v=>act(()=>{
  const current=c.state().details?.policy?.policy;
  if(current?.generation)return c.revisePolicy({evidenceReference:v.reference,minimumDirectQuality:bound(v.quality,100),requireKnownCreditCap:!!v.known},v.course?{course:v.course,cohort:v.cohort.trim(),mode:v.mode}:null);
  const templates=v.templates.trim().split(/\r?\n/).map(line=>{
   const [day,theory,practice,...intervals]=line.trim().split(/\s+/);
   const breaks=[],segments=[];
   for(const interval of intervals){
    const match=/^([TP])(\d\d:\d\d)-(\d\d:\d\d)$/.exec(interval);
    if(!match)throw Error("Invalid segment");
    const startMinute=minute(match[2]),endMinute=minute(match[3]),previous=segments.at(-1);
    if(previous&&previous.endMinute<startMinute)breaks.push({startMinute:previous.endMinute,endMinute:startMinute});
    segments.push({startMinute,endMinute,kind:match[1]==="T"?"theory":"practical"});
   }
   return {day:bound(day,6),theory100:credits100(theory),practical100:credits100(practice),
    startMinute:segments[0].startMinute,endMinute:segments.at(-1).endMinute,segments,breaks};
  });
  return c.revisePolicy({evidenceReference:v.reference,minimumDirectQuality:bound(v.quality,100),
   requireKnownCreditCap:!!v.known,minutesPerTheoryCredit:bound(v.theory,1440),
   minutesPerPracticalCredit:bound(v.practice,1440),templates},
   v.course?{course:v.course,cohort:v.cohort.trim(),mode:v.mode}:null);
 },"نسخهٔ جدید سیاست ثبت شد",true));
 // The editor only parses explicit user input. All timing calculation is native.
 let genKey=null,genPreview=null;
 function genLabel(host,caption,input){const label=document.createElement("label");label.textContent=caption;label.append(input);host.append(label);return input;}
 function genInput(host,caption,value="",mode="text"){const i=document.createElement("input");i.inputMode=mode;i.value=value;return genLabel(host,caption,i);}
 function genSelect(host,caption,options,value=""){const i=document.createElement("select");for(const [v,t] of options)i.add(new Option(t,v));i.value=value;return genLabel(host,caption,i);}
 function genRows(host,title,source,max,fields){
  const group=document.createElement("div"),rows=document.createElement("div"),add=document.createElement("button");
  group.className="policy-list";group.setAttribute("role","group");group.setAttribute("aria-label",title);
  add.type="button";add.textContent="افزودن "+title;
  group.append(rows,add);host.append(group);
  function append(item){
   const row=document.createElement("div"),remove=document.createElement("button");
   row.className="policy-row";row.read=fields(row,item);
   remove.type="button";remove.textContent="حذف "+title;
   remove.onclick=()=>{row.remove();add.hidden=false;genInvalidate();add.focus();};
   row.append(remove);rows.append(row);add.hidden=rows.childElementCount>=max;
   return row;
  }
  for(const item of source??[])append(item);
  add.onclick=()=>{
   if(rows.childElementCount>=max)return;
   genInvalidate();append(null).querySelector("input,select").focus();
  };
  return ()=>Array.from(rows.children,row=>row.read());
 }
 function genStarts(host,title,source){
  return genRows(host,title,source,200,(row,item)=>{
   const day=genSelect(row,"روز",[["","انتخاب کنید"],...days.map((d,i)=>[String(i),d])],item?.day??"");
   const time=genInput(row,"ساعت شروع",item?clock(item.minute):"");
   return ()=>({day:genNumber(day.value,6),minute:minute(time.value)});
  });
 }
 function genCheck(host,caption,value){const i=document.createElement("input");i.type="checkbox";i.checked=!!value;return genLabel(host,caption,i);}
 function genInvalidate(){genPreview=null;$("generator-save").disabled=true;$("generator-status").textContent="";clearView($("generator-preview-rows"));}
 function genDay(i,source){const box=document.createElement("fieldset"),legend=document.createElement("legend");legend.textContent=days[i];box.append(legend);
  box.enabled=genCheck(box,"روز فعال",!!source);box.start=genInput(box,"شروع",source?clock(source.startMinute):"");box.end=genInput(box,"پایان",source?clock(source.endMinute):"");
  box.breaks=genRows(box,"استراحت",source?.breaks,32,(row,item)=>{
   const start=genInput(row,"شروع استراحت",item?clock(item.startMinute):"");
   const end=genInput(row,"پایان استراحت",item?clock(item.endMinute):"");
   const kind=genSelect(row,"نوع استراحت",[["","انتخاب کنید"],["protected","عمومی"],["optional","اختیاری"],["prohibited","ممنوع"]],item?.kind??"");
   return ()=>{if(!kind.value)throw Error("Missing break kind");return {startMinute:minute(start.value),endMinute:minute(end.value),kind:kind.value};};
  });
  $("generator-days").append(box);
 }
 function genRule(source){const box=document.createElement("fieldset"),legend=document.createElement("legend");legend.textContent="قاعده تعداد واحد";box.append(legend);
  box.theory=genInput(box,"واحد نظری",source?source.theory100/100:"","decimal");box.practice=genInput(box,"واحد عملی",source?source.practical100/100:"","decimal");
  box.category=genSelect(box,"نوع ویژه درس",[["","نظری / عملی عادی"],["laboratory","آزمایشگاهی"],["workshop","کارگاهی"],["project","پروژه"],["internship","کارآموزی"],["seminar","سمینار"],["fieldwork","میدانی"],["other","سایر"]],source?.category??"");
  box.tRate=genInput(box,"دقیقه هر واحد نظری در این قاعده (اختیاری)",source?.minutesPerTheoryCredit??"","numeric");box.pRate=genInput(box,"دقیقه هر واحد عملی در این قاعده (برای نوع ویژه صریح وارد کنید)",source?.minutesPerPracticalCredit??"","numeric");
  box.tMinutes=genInput(box,"مدت اختصاصی نظری (دقیقه، اختیاری)",source?.theoryMinutes??"","numeric");box.pMinutes=genInput(box,"مدت اختصاصی عملی (دقیقه، اختیاری)",source?.practicalMinutes??"","numeric");
  box.mode=genSelect(box,"روش تولید",[["","انتخاب کنید"],["auto","متوالی"],["manual","اختصاصی"],["mixed","ترکیبی"]],source?.mode??"");
  box.behavior=genSelect(box,"برخورد با استراحت",[["","انتخاب کنید"],["split","تقسیم تدریس"],["reject","رد نوبت متداخل"],["shift","انتقال پس از استراحت"],["continue","ادامه فقط در استراحت اختیاری"]],source?.breakBehavior??"");
  box.spacing=genInput(box,"فاصله میان نوبت‌های متوالی (دقیقه؛ صفر مجاز)",source?.spacingMinutes??"","numeric");
  const weekdayBox=document.createElement("div");box.append(weekdayBox);box.weekdays=days.map((d,i)=>genCheck(weekdayBox,d,source?.days.includes(i)));
  box.starts=genStarts(box,"شروع اختصاصی",source?.starts);
  box.excluded=genStarts(box,"شروع غیرفعال",source?.excludedStarts);
  box.pauses=genRows(box,"وقفه داخلی",source?.pauses,19,(row,item)=>{
   const after=genInput(row,"پس از چند دقیقه تدریس",item?.afterTeachingMinutes??"","numeric");
   const duration=genInput(row,"مدت وقفه (دقیقه)",item?.minutes??"","numeric");
   return ()=>({afterTeachingMinutes:genNumber(after.value,1440),minutes:genNumber(duration.value,1440)});
  });
  const button=document.createElement("button");button.type="button";button.textContent="حذف قاعده";button.onclick=()=>{box.remove();genInvalidate();};box.append(button);$("generator-rules").append(box);
 }
 function genNumber(v,max){const n=bound(v,max);if(n===null)throw Error("Explicit numeric value required");return n;}
 const rateLevels=[["institution","دانشگاه"],["unit","واحد دانشگاهی"],["faculty","دانشکده"],["group","گروه آموزشی"]];
 const rateBox=document.createElement("section"),rateRows=document.createElement("div");
 const rateMode=genCheck(rateBox,"محاسبه زمان بر اساس مقررات چندسطحی",false);
 rateBox.append(rateRows);
 form("policy-generator").practice.closest("label").after(rateBox);
 const rateInputs={};
 function populateRateLayers(chain){
  rateRows.replaceChildren();rateMode.checked=!!chain;
  const note=document.createElement("p");
  note.textContent="دو مقدار بالا برای دانشگاه هستند. مقدار خالی در سطوح بعدی از سطح بالاتر گرفته می‌شود. برای هر سطح مرجع را بنویسید. فقط همین فضای آموزشی تغییر می‌کند. زمان اختصاصی هر قاعده اولویت دارد.";
  rateRows.append(note);
  for(const [key,title] of rateLevels){
   const box=document.createElement("fieldset"),legend=document.createElement("legend");
   legend.textContent=title;box.append(legend);rateRows.append(box);
   const item=chain?.[key],reference=genInput(box,"مرجع "+title,item?.reference??"");
   reference.maxLength=120;
   rateInputs[key]={reference};
   if(key!=="institution"){
    rateInputs[key].theory=genInput(box,"دقیقه نظری "+title,item?.theory??"","numeric");
    rateInputs[key].practice=genInput(box,"دقیقه عملی "+title,item?.practice??"","numeric");
   }
  }
 }
 function updateRateControls(enabled,locked){
  rateMode.disabled=!enabled||locked;
  rateRows.hidden=!rateMode.checked;
  for(const item of Object.values(rateInputs)){
   item.reference.required=rateMode.checked;
   for(const input of Object.values(item))input.disabled=!enabled||!rateMode.checked;
  }
 }
 rateMode.onchange=()=>{updateRateControls(!rateMode.disabled,false);genInvalidate();};
 function rateFields(f){
  let theory=genNumber(f.theory.value,1440),practice=genNumber(f.practice.value,1440);
  const fields={};
  if(rateMode.checked){
   const chain={};
   for(const [key] of rateLevels){
    const row=rateInputs[key];
    chain[key]={reference:row.reference.value.trim(),theory:row.theory?bound(row.theory.value,1440):theory,practice:row.practice?bound(row.practice.value,1440):practice};
    theory=chain[key].theory??theory;practice=chain[key].practice??practice;
   }
   fields.rateHierarchy=chain;
  }
  return {...fields,minutesPerTheoryCredit:theory,minutesPerPracticalCredit:practice};
 }
 function rateSummary(p){
  if(!p.rateHierarchy)return "";
  const source=field=>rateLevels.slice().reverse().find(([key])=>p.rateHierarchy[key][field]!=null)[1];
  return " زمان پایه هر واحد نظری "+p.minutesPerTheoryCredit+" دقیقه از "+source("theory")+" و عملی "+p.minutesPerPracticalCredit+" دقیقه از "+source("practice")+" است.";
 }
 function genPayload(){
  const f=form("policy-generator"),generation={days:[],rules:[],...(f.minimumGap.value.trim()?{minimumSessionGap:genNumber(f.minimumGap.value,1440)}:{})};
  for(const [day,b] of [...$("generator-days").children].entries())if(b.enabled.checked){
   generation.days.push({day,startMinute:minute(b.start.value),endMinute:minute(b.end.value),breaks:b.breaks().sort((a,b)=>a.startMinute-b.startMinute)});
  }
  for(const b of $("generator-rules").children){
   if(!b.theory.value.trim()||!b.practice.value.trim()||!b.mode.value||!b.behavior.value)throw Error("Complete rule");
   generation.rules.push({theory100:credits100(b.theory.value),practical100:credits100(b.practice.value),...(b.category.value?{category:b.category.value}:{}),...(b.tRate.value.trim()?{minutesPerTheoryCredit:genNumber(b.tRate.value,1440)}:{}),...(b.pRate.value.trim()?{minutesPerPracticalCredit:genNumber(b.pRate.value,1440)}:{}),theoryMinutes:bound(b.tMinutes.value,1440),practicalMinutes:bound(b.pMinutes.value,1440),mode:b.mode.value,breakBehavior:b.behavior.value,spacingMinutes:genNumber(b.spacing.value,1440),days:b.weekdays.flatMap((x,i)=>x.checked?[i]:[]),starts:b.starts(),excludedStarts:b.excluded(),pauses:b.pauses().sort((a,b)=>a.afterTeachingMinutes-b.afterTeachingMinutes)});
  }
  return {fields:{evidenceReference:f.reference.value.trim(),...rateFields(f),minimumDirectQuality:bound(f.quality.value,100),requireKnownCreditCap:f.known.checked},generation};
 }
 function renderGenerator(s){
  const d=s.details,key=s.session&&!s.stale&&s.workspace&&s.term&&s.file&&d?.context?JSON.stringify([s.workspace.id,s.workspace.revision,s.term.id,s.term.revision,s.file.id,s.file.revision,d.context.id]):null;
  const enabled=!!key&&!s.term.archived&&!s.file.archived&&d.context.files.every(x=>!x.archived);
  if(key!==genKey||!key){genKey=key;genInvalidate();$("policy-generator").reset();populateRateLayers(key?d.policy?.policy.rateHierarchy:null);$("generator-days").replaceChildren();$("generator-rules").replaceChildren();
   if(key){const p=d.policy?.policy,g=p?.generation,f=form("policy-generator");if(p){f.reference.value=p.evidenceReference;f.theory.value=p.rateHierarchy?.institution.theory??p.minutesPerTheoryCredit;f.practice.value=p.rateHierarchy?.institution.practice??p.minutesPerPracticalCredit;f.quality.value=p.minimumDirectQuality??"";f.known.checked=p.requireKnownCreditCap;f.minimumGap.value=g?.minimumSessionGap??"";}
    days.forEach((_,i)=>genDay(i,g?.days.find(x=>x.day===i)));for(const r of g?.rules??[])genRule(r);if(!g)genRule(null);
   }
  }
  setEnabled("policy-generator",enabled);updateRateControls(enabled,!!d?.policy?.policy.rateHierarchy);$("generator-save").disabled=!enabled||!genPreview||genPreview.activationBlocked;
  if(genPreview){const slots=genPreview.policy.templates;tableRows("generator-preview-rows",slots.map(t=>[days[t.day],t.theory100/100+" / "+t.practical100/100+(t.category?" · "+({laboratory:"آزمایشگاهی",workshop:"کارگاهی",project:"پروژه",internship:"کارآموزی",seminar:"سمینار",fieldwork:"میدانی",other:"سایر"}[t.category]??t.category):""),clock(t.startMinute)+" – "+clock(t.endMinute),t.segments.reduce((n,x)=>n+x.endMinute-x.startMinute,0)+" دقیقه",t.breaks.map(x=>clock(x.startMinute)+" – "+clock(x.endMinute)).join(" / ")||"بدون وقفه"]));
   $("generator-status").textContent=slots.length+" نوبت معتبر"+(genPreview.activationBlocked?"؛ جلسات فعال وجود دارند. ذخیره بدون تغییر برنامه قبلی مجاز نیست.":"؛ هنوز ذخیره نشده است.")+rateSummary(genPreview.policy);
  }
 }
 $("policy-generator").addEventListener("input",genInvalidate);
 $("generator-add-rule").onclick=()=>{if($("generator-rules").children.length<100){genRule(null);genInvalidate();}};
 submit("policy-generator",()=>act(async()=>{const p=genPayload();genPreview=await c.compilePolicy(p.fields,p.generation);},"پیش‌نمایش سیاست آماده شد"));
 $("generator-save").onclick=()=>{if(genPreview&&!genPreview.activationBlocked&&confirm("همین نوبت‌های پیش‌نمایش‌شده در سیاست آموزشی این فضای آموزشی ذخیره شوند؟"))act(()=>c.confirmCompiledPolicy(genPreview.policy),"سیاست زمانی ثبت شد",true);};
 submit("signin",(v,form)=>act(async()=>{try{await c.login(v.username,v.secret);}finally{form.elements.secret.value="";}},"ورود موفق"));
 submit("accept-invite",(v,f)=>act(async()=>{try{if(v.password!==v.confirm)throw Error("Password confirmation");await c.acceptInvitation(v.username,v.invitation,v.password);f.reset();$("accept-panel").open=false;}finally{f.elements.invitation.value="";f.elements.password.value="";f.elements.confirm.value="";}},"حساب فعال شد؛ وارد شوید"));
 submit("create-workspace",v=>act(()=>c.createWorkspace(v.name),"فضا ایجاد شد؛ فضاها را بازخوانی کنید"));
 form("publish-term").name.oninput=e=>{$("semester-code-preview").textContent=semesterInfo(e.target.value)?.label??"";};
 submit("publish-term",v=>act(()=>c.publishTerm(semesterInfo(v.name)?.code??v.name),"نیمسال ایجاد شد؛ نیمسال‌ها را بازخوانی کنید"));
 submit("assign-semester",v=>{const x=semesterInfo(v.code);if(x&&confirm("کد "+x.label+" برای همین نیمسال ثبت شود؟"))act(()=>c.assignSemester(x.code),"کد رسمی ثبت شد");});
 $("archive-term").onclick=()=>{if(confirm("نیمسال انتخاب‌شده سراسری بایگانی شود؟"))act(()=>c.archiveTerm(),"نیمسال بایگانی شد");};
 $("members-first").onclick=()=>act(()=>c.readMembers(),"اعضا خوانده شدند");$("members-next").onclick=()=>act(()=>c.nextMembers(),"اعضا خوانده شدند");
 $("revoke-member").onchange=()=>{$("member-revoke").disabled=!$("revoke-member").value;};$("member-revoke").onclick=()=>{if(confirm("عضویت انتخابی در همین فضا لغو شود؟"))act(()=>c.revokeMember($("revoke-member").value),"عضویت لغو شد؛ بازخوانی کنید");};
 submit("invite-member",async v=>{let secret;await act(async()=>{secret=await c.inviteMember(v.name,v.role);},"دعوت ایجاد شد");if(secret)showSecret(secret);});
 $("account-first").onclick=()=>act(()=>c.readAccounts(),"حساب‌ها خوانده شدند");$("account-next").onclick=()=>act(()=>c.nextAccounts(),"حساب‌ها خوانده شدند");$("admin-account").onchange=()=>{clearSecret();accountButtons(c.state());};$("account-read").onclick=()=>act(()=>c.readAccount($("admin-account").value),"حساب خوانده شد");
 for(const op of ["enable","disable","reset"])$("account-"+op).onclick=async()=>{if(!confirm("تغییر حساب سراسری و پایان نشست‌های قبلی تأیید شود؟"))return;let secret;await act(async()=>{secret=await c.changeAccount($("admin-account").value,op);},"حساب تغییر کرد؛ بازخوانی کنید");if(secret)showSecret(secret);};
 submit("grant-existing",v=>act(()=>c.grantExisting($("admin-account").value,v.name,v.role),"دسترسی ثبت شد؛ بازخوانی کنید"));
 $("refresh").onclick=()=>act(()=>c.refresh());$("logout").onclick=()=>act(()=>c.logout(),"خروج انجام شد");
 $("spaces").onchange=e=>{if(e.target.value)act(()=>c.chooseWorkspace(e.target.value));};$("terms").onchange=e=>{if(e.target.value)act(()=>c.chooseTerm(e.target.value));};$("files").onchange=e=>{if(e.target.value)act(()=>c.chooseFile(e.target.value));};
 $("detail-kind").onchange=detailButtons;
 for(const direction of ["first","previous","next"])$("detail-"+direction).onclick=()=>act(()=>c.detailPage($("detail-kind").value,direction));
 $("first-spaces").onclick=()=>act(()=>c.firstWorkspaces());$("first-terms").onclick=()=>act(()=>c.firstTerms());$("first-files").onclick=()=>act(()=>c.firstFiles());$("previous-files").onclick=()=>act(()=>c.previousFiles());
 $("more-spaces").onclick=()=>act(()=>c.nextWorkspaces());$("more-terms").onclick=()=>act(()=>c.nextTerms());$("more-files").onclick=()=>act(()=>c.nextFiles());
 submit("new-file",(v,form)=>act(async()=>{await c.createFile(v.name);form.reset();},"پرونده ثبت شد",true));
 function renderReuse(s){
  const u=s.reuse,ok=!!s.details&&!s.file.archived&&!s.term.archived;
  const set=(id,rows,chosen)=>values($(id),rows.map(x=>({...x,name:(id==="reuse-term"?termDisplay(x):x.name)+(x.archived?" (بایگانی)":"")})),"انتخاب کنید",chosen||"");
  $("reuse-start").disabled=!ok;set("reuse-term",u?.terms||[],u?.term?.id);set("reuse-file",u?.files||[],u?.source?.id);
  $("reuse-term").disabled=!ok||!u;$("reuse-file").disabled=!ok||!u?.term;
  $("reuse-kind").value=u?.kind||"course";$("reuse-kind").disabled=!ok||!u?.source;
  values($("reuse-record"),(u?.rows||[]).filter(x=>!u.picks.some(p=>p.kind===u.kind&&p.record.id===x.id)).map(x=>({...x,name:u.kind==="course"?x.code+" · "+x.name+" · "+x.theory100/100+" نظری / "+x.practical100/100+" عملی":x.name})),"انتخاب رکورد","");
  $("reuse-record").disabled=!ok||!u?.source;$("reuse-pick").disabled=true;
  for(const [prefix,stack,next] of [["term",u?.termStack,u?.termNext],["file",u?.fileStack,u?.fileNext],["record",u?.rowStack,u?.rowNext]]){$("reuse-"+prefix+"-previous").disabled=!ok||!(stack?.length>1);$("reuse-"+prefix+"-next").disabled=!ok||!next;$("reuse-"+prefix+"-page").textContent=stack?.length?"صفحه "+stack.length:"";}
  $("reuse-scope").textContent=u?.source?termDisplay(u.term)+" / "+u.source.name+" → "+termDisplay(s.term)+" / "+s.file.name:"مبدأ و مقصد باید در فضای کاری مجاز یکسان باشند.";
  const host=$("reuse-picks");host.replaceChildren();
  for(const p of u?.picks||[]){const li=document.createElement("li"),label=document.createElement("span"),remove=document.createElement("button");label.textContent=(p.kind==="course"?"درس: ":"استاد: ")+p.record.name+" · نسخه "+p.record.recordRevision;remove.type="button";remove.textContent="حذف انتخاب";remove.setAttribute("aria-label","حذف انتخاب "+p.record.name);remove.onclick=()=>act(()=>c.reuseRemove(p.kind,p.record.id));li.append(label,remove);host.append(li);}
  $("reuse-count").textContent=(u?.picks.length??0)+" از ۴۰ رکورد در این انتقال";$("reuse-commit").disabled=!ok||!u?.picks.length;
 }
 $("reuse-start").onclick=()=>act(()=>c.reuseTerms(),"نیمسال‌های مبدأ خوانده شدند");
 for(const [prefix,method] of [["term","reuseTermPage"],["file","reuseFilePage"],["record","reuseRecordPage"]])for(const direction of ["previous","next"])$("reuse-"+prefix+"-"+direction).onclick=()=>act(()=>c[method](direction));
 $("reuse-term").onchange=e=>{if(e.target.value)act(()=>c.reuseChooseTerm(e.target.value),"پرونده‌های مبدأ خوانده شدند");else act(()=>c.reuseTerms());};
 $("reuse-file").onchange=e=>{if(e.target.value)act(()=>c.reuseChooseFile(e.target.value),"رکوردهای مبدأ خوانده شدند");else act(()=>c.reuseChooseTerm(c.state().reuse.term.id));};
 $("reuse-kind").onchange=e=>act(()=>c.reuseKind(e.target.value));
 $("reuse-record").onchange=()=>{$("reuse-pick").disabled=!$("reuse-record").value||c.state().reuse.picks.length>=40;};
 $("reuse-pick").onclick=()=>act(()=>c.reusePick($("reuse-record").value),"رکورد به فهرست انتقال افزوده شد");
 $("reuse-commit").onclick=()=>{if(confirm("رکوردهای انتخاب‌شده با شناسه جدید کپی شوند؟ ارزیابی، تقاضا، زمان‌بندی و سقف واحد استاد منتقل نمی‌شوند."))act(()=>c.reuseCommit(),"رکوردها منتقل شدند",true);};
 let catalogFormKey=null;
 function renderCatalog(s){
  const f=form("catalog-edit"),kind=f.kind.value,items=s.details?.[kind==="course"?"courses":"instructors"]||[];opts(f.record,items);f.kind.disabled=!s.details;f.record.disabled=!s.details;$("catalog-read").disabled=!s.details||!f.record.value;
  const d=s.catalogDetail,matched=d?.kind===kind&&d.id===f.record.value,key=matched?JSON.stringify([s.workspace.revision,s.file.id,kind,d.id,d.record.recordRevision]):null,box=$("catalog-edit-fields");
  if(key!==catalogFormKey||!matched){box.replaceChildren();catalogFormKey=key;}
  const locked=!s.details||s.file.archived||s.term.archived;
  $("rename-file").hidden=!s.file;$("rename-file").elements.name.disabled=locked;$("rename-file").querySelector("button").disabled=locked;
  if($("rename-file").dataset.revision!==String(s.file?.revision??"")||$("rename-file").dataset.file!==s.file?.id){$("rename-file").elements.name.value=s.file?.name??"";$("rename-file").dataset.revision=String(s.file?.revision??"");$("rename-file").dataset.file=s.file?.id??"";}
  $("catalog-edit-save").disabled=!matched||locked;$("catalog-edit-state").textContent=matched?"نسخه رکورد "+d.record.recordRevision+" · "+(locked?"فقط خواندنی":"تغییر پس از بازبینی صریح"):"ابتدا رکورد دقیق را بخوانید.";
  if(!matched||box.childElementCount)return;
  const x=d.record,add=(name,label,value,mode)=>{const l=document.createElement("label"),input=document.createElement("input");l.textContent=label;input.name=name;input.value=value??"";if(mode)input.inputMode=mode;input.disabled=locked;l.append(input);box.append(l);};
  if(kind==="course"){
   add("code","کد درس",x.code);add("name","نام درس",x.name);add("theory","واحد نظری",x.theory100/100,"decimal");add("practical","واحد عملی",x.practical100/100,"decimal");
   for(const [k,l] of [["major","رشته"],["degree","مقطع"],["track","گرایش"],["cohort","ورودی"],["curriculum","چارت"]])add(k,l,x.metadata[k]);
   const categories=document.createElement("select"),categoryLabel=document.createElement("label");categoryLabel.textContent="دسته‌های آموزشی (اختیاری؛ بدون حدس از نام درس)";categories.name="teachingCategories";categories.multiple=true;categories.size=4;for(const [id,name] of choiceCategories){const o=new Option(name,id);o.selected=(x.metadata.teachingCategories||[]).includes(id);categories.add(o);}categories.disabled=locked;categoryLabel.append(categories);box.append(categoryLabel);
   const note=document.createElement("p");note.textContent="نام‌های معادل ثبت‌شده: "+x.aliases.length+"؛ بدون تغییر حفظ می‌شوند. تغییر شناسه یا امضای واحد درس استفاده‌شده مجاز نیست؛ برای امضای متفاوت درس مستقل بسازید.";box.append(note);
  }else{
   add("name","نام استاد",x.name);const l=document.createElement("label"),select=document.createElement("select");l.textContent="نوع همکاری";select.name="appointment";for(const [v,t] of [["faculty","هیئت علمی"],["visiting","مدعو"],["assistant","دستیار"],["unknown","نامشخص"]])select.add(new Option(t,v));select.value=x.appointment;select.disabled=locked;l.append(select);box.append(l);add("department","گروه آموزشی",x.department);add("cap","سقف واحد (خالی = نامشخص)",x.max100===null?"":x.max100/100,"decimal");const label=document.createElement("label"),check=document.createElement("input");check.type="checkbox";check.name="external";check.checked=x.external;check.disabled=locked;label.append(check,document.createTextNode("استاد بیرونی"));box.append(label);
  }
  if(x.origin){const note=document.createElement("p");note.textContent="دارای منشأ کپی ثبت‌شده؛ نسخه منشأ "+x.origin.recordRevision;box.append(note);}
 }
 form("catalog-edit").kind.onchange=()=>{form("catalog-edit").record.value="";renderCatalog(c.state());};
 form("catalog-edit").record.onchange=()=>renderCatalog(c.state());
 $("catalog-read").onclick=()=>act(()=>{const f=form("catalog-edit");catalogFormKey=null;return c.readCatalog(f.kind.value,f.record.value);},"رکورد خوانده شد");
 submit("catalog-edit",(v,f)=>act(()=>{const nullable=x=>String(x??"").trim()||null,fields=v.kind==="course"?{code:v.code,name:v.name,theory100:credits100(v.theory),practical100:credits100(v.practical),metadata:{...Object.fromEntries(["major","degree","track","cohort","curriculum"].map(k=>[k,nullable(v[k])])),teachingCategories:Array.from(f.elements.teachingCategories.selectedOptions,o=>o.value)}}:{name:v.name,appointment:v.appointment,department:nullable(v.department),external:f.elements.external.checked,max100:v.cap.trim()?credits100(v.cap):null};return c.changeCatalog(v.kind,v.record,fields);},"رکورد اصلاح شد",true));
 submit("rename-file",v=>act(()=>c.renameFile(v.name),"نام پرونده اصلاح شد",true));
 submit("new-course",(v,form)=>act(async()=>{await c.createCourse(v.code,v.name,credits100(v.theory),credits100(v.practical));form.reset();},"درس ثبت شد",true));
 submit("new-teacher",(v,form)=>act(async()=>{await c.createInstructor(v.name,v.appointment,v.cap.trim()?credits100(v.cap):null,!!v.external,v.department.trim()||null);form.reset();},"استاد ثبت شد",true));
 function demandUnitSummary(){const d=form("demand"),row=c.state().details?.demand.find(x=>x.id===d.course.value);$("demand-unit-summary").textContent=row?.mode==="students"?"ظرفیت تخصیص‌یافته معلوم: "+row.knownSeats+" نفر؛ گروه با ظرفیت نامشخص: "+row.unknownSeatGroups+(row.remainingStudents==null?"":"؛ نیاز باقی‌مانده: "+row.remainingStudents+" نفر"):"تقاضای گروه‌محور؛ تعداد گروه را وارد کنید.";}
 $("demand").elements.course.onchange=e=>{const row=c.state().details?.demand.find(x=>x.id===e.target.value),d=form("demand");d.mode.value=row?.mode??"groups";d.requested.value=(d.mode.value==="students"?row?.requestedStudents:row?.requested)??"";d.confirmModeChange.checked=false;d.headcountPreview.value="";$("headcount-preview-result").textContent="";demandUnitSummary();};
 form("demand").mode.onchange=()=>{const d=form("demand");d.requested.value="";d.confirmModeChange.checked=false;};
 submit("demand",v=>act(()=>c.saveDemand(v.course,nullableInt(v.requested),v.mode,v.confirmModeChange==="yes"),"تقاضا ثبت شد",true));
 $("headcount-preview").onclick=()=>{const out=$("headcount-preview-result"),s=c.state();try{const n=nullableInt(form("demand").headcountPreview.value);if(n===null||!s.details||s.stale)throw Error("Missing input");const rooms=s.details.context?.rooms??[],caps=rooms.length?rooms.map(r=>r.capacity):Object.values(ROOM_CEILINGS),v=capacityDemandPreview(n,caps);out.textContent=(rooms.length?"بر اساس ظرفیت‌های ثبت‌شده، بدون بررسی زمان: ":"بر اساس سقف‌های فرضی ۳۰/۴۵/۵۵: ")+(v.groups===null?"ظرفیت معلوم و قابل استفاده نیست.":v.groups+" گروه؛ "+v.allocation.map(a=>a.groups+" گروه "+a.studentsPerGroup+" نفره (ظرفیت "+a.capacity+")").join("، "));}catch{out.textContent="تعداد معتبر دانشجو و پرونده جاری لازم است.";}};
 form("demand").headcountPreview.oninput=()=>{$("headcount-preview-result").textContent="";};
 form("evaluation").instructor.onchange=form("evaluation").course.onchange=()=>{evalKey=null;for(const k of scoreIds)form("evaluation")[k].value="";$("evaluation-result").textContent="";$("evaluation-save").disabled=true;};
 $("evaluation-read").onclick=()=>act(async()=>{const e=form("evaluation"),v=await c.readEvaluation(e.instructor.value,e.course.value);evalKey=JSON.stringify([e.instructor.value,e.course.value]);for(const k of scoreIds)e[k].value=v.evaluation?.scores[k]??"";},"ارزیابی خوانده شد");
 submit("evaluation",v=>act(()=>c.saveEvaluation(v.instructor,v.course,c.state().evaluation?.evaluation?.revision??0,scoreIds.map(criterion=>({criterion,score:bound(v[criterion],100)}))),"ارزیابی ثبت شد",true));
 submit("new-offering",(v,f)=>act(async()=>{await c.createOffering(v.course,nullableInt(v.capacity),nullableInt(v.seats),v.program,v.cohort);f.reset();},"گروه ثبت شد",true));
 $("offering").onchange=e=>{if(e.target.value)act(()=>c.readOffering(e.target.value),"گروه خوانده شد");else act(()=>c.readOffering(null));};
 $("peer-files").onclick=()=>act(()=>c.peerFiles());$("peer-next-files").onclick=()=>act(()=>c.peerNextFiles());
 $("peer-file").onchange=e=>{if(e.target.value)act(()=>c.peerRead(e.target.value),"پرونده دوم خوانده شد");else act(()=>c.peerFiles());};
 $("peer-next-courses").onclick=()=>act(()=>c.peerNextCourses(),"پرونده دوم خوانده شد");
 form("participant-add").source.onchange=()=>participantOptions(c.state());
 submit("participant-add",(v,f)=>act(async()=>{
  await c.addParticipant(v.source,v.course,nullableInt(v.seats),v.program,v.cohort);
  f.reset();
 },"درس به فهرست افزوده شد"));
 $("undo-part").onclick=()=>act(()=>c.undoParticipant());
 submit("many-offering",(v,f)=>act(async()=>{await c.createConsolidated(nullableInt(v.capacity));f.reset();},"گروه چنددرسی ثبت شد",true));
 form("explicit-components").components.oninput=showCoverage;
 submit("explicit-components",v=>act(()=>c.configureExplicit(v.components),"اجزای تدریس ثبت شد",true));
 submit("shared-offering",v=>act(()=>c.createSharedOffering(v.main,v.other,nullableInt(v.capacity),nullableInt(v.seats),nullableInt(v.otherSeats),v.program,v.cohort,v.otherProgram,v.otherCohort),"گروه مشترک ثبت شد",true));
 $("pin-peer").onclick=()=>act(()=>c.pinContextPeer(),"پرونده به فهرست افزوده شد");
 $("reset-peers").onclick=()=>act(()=>c.resetContextPeers());
 $("batch-source").onchange=()=>{
  $("batch-row").replaceChildren();$("batch-add").disabled=$("batch-more").disabled=true;
 };
 $("batch-read").onclick=()=>act(()=>c.batchOfferings($("batch-source").value),"گروه‌ها خوانده شدند");
 $("batch-more").onclick=()=>act(()=>c.batchOfferings($("batch-source").value,true),"گروه‌ها خوانده شدند");
 $("batch-add").onclick=()=>act(()=>c.pickBatchOffering($("batch-row").value),"گزینه افزوده شد");
 $("batch-clear").onclick=()=>act(()=>c.clearBatch());
 function contextRooms(v){
  const rooms=[{name:v.room,capacity:nullableInt(v.capacity)}];
  if(v.room2?.trim())rooms.push({name:v.room2,capacity:nullableInt(v.capacity2)});
  for(const line of v.extraRooms.split("\n")){
   if(!line.trim())continue;
   const [name,capacity="",...extra]=line.split("|").map(x=>x.trim());
   if(!name||extra.length||rooms.length>=100)throw Error("Invalid room");
   rooms.push({name,capacity:bound(capacity,1000000)});
  }
  if(new Set(rooms.map(x=>x.name.trim())).size!==rooms.length)throw Error("Duplicate room");
  return rooms.map(r=>{const cap=r.capacity,roomClass=Number.isSafeInteger(cap)&&cap>0?(cap<=30?"small":cap<=45?"medium":cap<=55?"large":null):null;return roomClass?{...r,class:roomClass}:r;});
 }
 submit("shared-context",v=>act(()=>c.createSharedContext(v.name,contextRooms(v)),"محیط مشترک ثبت شد",true));
 submit("split-component",(v,f)=>act(()=>c.configureSplitComponent(c.state().selectedOffering.id,credits100(v.theory),credits100(v.practical)),"اجزای متفاوت ثبت شد",true));
 $("edit-rule-read").onclick=()=>act(async()=>{const e=form("edit-rule"),instructor=e.instructor.value,v=await c.readSharedRule(instructor);editKey=v.record?instructor:null;e.remove.replaceChildren();e.addSelected.checked=false;e.confirm.checked=false;
  if(v.record){for(const [file,course] of v.record.eligible){const s=c.state(),name=file===s.file.id?s.details.courses.find(x=>x.id===course)?.name:null;e.remove.add(new Option((name||course)+" · "+file,JSON.stringify([file,course])));}e.windows.value=v.record.availability.map(([d,a,b])=>d+" "+clock(a)+" "+clock(b)).join("\n");e.cap.value=v.record.maxOccupiedMinutes??"";}
 },"شرایط فعلی خوانده شد");
 form("edit-rule").instructor.onchange=()=>{if(form("edit-rule").instructor.value!==editKey){editKey=null;renderPlanning(c.state());}};
 submit("edit-rule",(v,f)=>act(()=>c.editContextRule(v.instructor,[...f.elements.remove.selectedOptions].map(x=>x.value),f.elements.addSelected.checked?c.state().selectedOffering.id:null,parseRuleWindows(v.windows),bound(v.cap,10080)),"اصلاح شرایط ثبت شد",true));
 submit("append-policy",(v,f)=>act(()=>c.appendPolicySlot(c.state().details.policy.revision,Number(v.source),Number(v.day),minute(v.start)),"بازه جدید ثبت شد",true));
 $("shared-rule-read").onclick=()=>act(async()=>{const id=form("shared-rule").instructor.value;sharedRuleKey=null;await c.readSharedRule(id);sharedRuleKey=id;},"شرایط مشترک خوانده شد");
 form("shared-rule").instructor.onchange=()=>{if(form("shared-rule").instructor.value!==sharedRuleKey){sharedRuleKey=null;$("shared-rule-save").disabled=true;$("shared-rule-result").textContent="";}};
 submit("shared-rule",v=>act(()=>c.createSharedRule(c.state().selectedOffering.id,v.instructor,windows(v),bound(v.cap,10080)),"شرایط مشترک ثبت شد",true));
 submit("shared-policy",(v,f)=>act(()=>c.createSharedPolicy(c.state().selectedOffering.id,v.reference,bound(v.theory,1440),bound(v.practical,1440),bound(v.gap,1440),[{day:Number(v.day),startMinute:minute(v.start)},...(v.day2!==""?[{day:Number(v.day2),startMinute:minute(v.start2)}]:[]),...(v.day3!==""?[{day:Number(v.day3),startMinute:minute(v.start3)}]:[])],bound(v.minimum,100),f.elements.knownCap.checked),"الگوی مشترک ثبت شد",true));
 $("configure-shared").onclick=()=>act(()=>c.configureSharedComponent(c.state().selectedOffering.id),"جزء مشترک ثبت شد",true);
 $("configure-component").onclick=()=>act(()=>c.configureComponent(c.state().selectedOffering.id),"جزء ثبت شد",true);
 form("room-edit").room.onchange=()=>{const f=form("room-edit"),r=c.state().details?.context?.rooms.find(x=>x.id===f.room.value);f.class.value=r?.class??"";f.capacity.value=r?.capacity??"";render();};
 submit("room-edit",v=>{const cap=nullableInt(v.capacity);if(cap!==null&&confirm("ظرفیت واقعی و طبقه همین اتاق ثبت شود؟"))act(()=>c.changeRoom(v.room,v.class,cap),"ظرفیت اتاق ثبت شد",true);});
 submit("new-context",v=>act(()=>c.createContext(v.name,contextRooms(v)),"محیط ثبت شد",true));
 const choiceCategories=[["laboratory","آزمایشگاه"],["workshop","کارگاه"],["project","پروژه"],["internship","کارآموزی"],["seminar","سمینار"],["fieldwork","میدانی"],["other","سایر"]];
 const choiceFields=["minCourses","maxCourses","minGroups","maxGroups"];
 function addChoiceRow(q={}){
  const ed=c.state().choiceEditor;if(!ed||$("choice-rows").children.length>=24)return;
  const row=document.createElement("fieldset");row.className="choice-row";const legend=document.createElement("legend");legend.textContent="شرط ترکیبی";row.append(legend);
  function field(name,label,value,options,multiple=false){const l=document.createElement("label");l.textContent=label;const el=document.createElement(options?"select":"input");el.dataset.choice=name;if(options){el.multiple=multiple;for(const [id,title] of options){const o=new Option(title,id);if(multiple)o.selected=(value||[]).includes(id);el.add(o);}if(!multiple)el.value=value??"";}else{el.value=value??"";if(name!=="label")el.inputMode="decimal";}l.append(el);row.append(l);return el;}
  const s=q.selector||{};field("label","عنوان شرط",q.label);field("total100","مجموع واحد (اختیاری)",s.total100==null?"":s.total100/100);field("theory100","واحد نظری (اختیاری)",s.theory100==null?"":s.theory100/100);field("practical100","واحد عملی (اختیاری)",s.practical100==null?"":s.practical100/100);
  field("kind","ساختار درس",s.kind,[["","همه"],["theory","نظری"],["practical","عملی"],["mixed","نظری–عملی"]]);field("category","دسته رسمی",s.category,[["","همه"],...choiceCategories]);field("members","درس‌های مشخص (اختیاری)",(s.members||[]).map(x=>JSON.stringify(x)),ed.courses.map(x=>[JSON.stringify([x.file,x.course]),x.name+(x.eligible?"":" (دیگر مجاز نیست)")]),true);
  field("unit","نوع شمارش",q.unit||"courses",[["courses","عنوان درس"],["groups","گروه"]]);field("min","حداقل",q.min);field("max","حداکثر",q.max);field("advisory","نوع شرط",q.advisory?"yes":"no",[["no","الزامی"],["yes","ترجیحی"]]);const remove=document.createElement("button");remove.type="button";remove.textContent="حذف شرط";remove.onclick=()=>{row.remove();form("choice-form").confirm.checked=false;};row.append(remove);$("choice-rows").append(row);
 }
 async function loadChoiceForm(){const f=form("choice-form"),ed=await c.readChoices(f.instructor.value);for(const k of choiceFields)f[k].value=ed.limits[k]??"";for(const k of ["advisoryCourses","advisoryGroups"])f[k].checked=ed.limits[k]===true;$("choice-rows").replaceChildren();for(const q of ed.limits.quotas)addChoiceRow(q);f.confirm.checked=false;}
 $("choice-read").onclick=()=>act(loadChoiceForm,"سبد استاد خوانده شد");
 form("choice-form").instructor.onchange=()=>{c.discardPortfolio();const f=form("choice-form");for(const k of choiceFields)f[k].value="";for(const k of ["advisoryCourses","advisoryGroups"])f[k].checked=false;$("choice-rows").replaceChildren();f.confirm.checked=false;render();};
 $("choice-add").onclick=()=>{addChoiceRow();form("choice-form").confirm.checked=false;};
 submit("choice-form",(v,f)=>act(async()=>{if(!f.confirm.checked)throw Error("Confirm choice changes");const number=x=>String(x??"").trim()===""?null:bound(String(x),100),credit=x=>String(x??"").trim()===""?null:credits100(x);
  const quotas=Array.from($("choice-rows").children,row=>{const get=k=>row.querySelector('[data-choice="'+k+'"]'),val=k=>get(k).value;return {label:val("label").trim(),selector:{total100:credit(val("total100")),theory100:credit(val("theory100")),practical100:credit(val("practical100")),kind:val("kind")||null,category:val("category")||null,members:Array.from(get("members").selectedOptions,o=>JSON.parse(o.value))},unit:val("unit"),min:number(val("min")),max:number(val("max")),advisory:val("advisory")==="yes"};});
  const limits={...Object.fromEntries(choiceFields.map(k=>[k,number(v[k])])),advisoryCourses:!!f.elements.advisoryCourses.checked&&[v.minCourses,v.maxCourses].some(x=>number(x)!==null),advisoryGroups:!!f.elements.advisoryGroups.checked&&[v.minGroups,v.maxGroups].some(x=>number(x)!==null),quotas};await c.saveChoices(v.instructor,limits);
 },"سبد تدریس ثبت شد",loadChoiceForm));
 const showCommitment=()=>{const f=form("commitment-form"),ed=c.state().commitmentEditor,old=ed?.items.find(x=>JSON.stringify([x.courseFile,x.course])===f.course.value);f.count.value=old?.active?old.groupCount:1;f.fixed.value=(old?.fixedSlots||[]).map(x=>x.group+" "+x.day+" "+clock(x.startMinute)+" "+clock(x.endMinute)).join("\n");f.confirm.checked=false;$("commitment-release").disabled=!old?.active;};
 $("commitment-read").onclick=()=>act(async()=>{const f=form("commitment-form");await c.readCommitments(f.instructor.value);render();if(f.course.options.length>1)f.course.selectedIndex=1;showCommitment();},"تعهدات استاد خوانده شد");
 form("commitment-form").instructor.onchange=()=>{c.discardPortfolio();const f=form("commitment-form");f.course.replaceChildren(new Option("ابتدا تعهدات استاد را بخوانید",""));showCommitment();render();};
 form("commitment-form").course.onchange=()=>{showCommitment();render();};
 submit("commitment-form",(v,f)=>act(()=>{const [file,course]=JSON.parse(v.course),count=bound(v.count,100);if(!count||!f.elements.confirm.checked)throw Error("Confirm positive exact count");const lines=String(v.fixed||"").replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).trim().split(/\r?\n/).filter(x=>x.trim());const fixed=lines.map(line=>{const m=/^(\d+)\s+([0-6])\s+(\d{1,2}:\d{2})\s+(\d{1,2}:\d{2})$/.exec(line.trim());if(!m)throw Error("Invalid fixed slot");return {group:Number(m[1]),day:Number(m[2]),startMinute:minute(m[3]),endMinute:minute(m[4])};});return c.saveCommitment(v.instructor,file,course,count,fixed);},"تعهد قطعی ثبت شد",true));
 $("commitment-release").onclick=()=>act(()=>{const f=form("commitment-form");if(!f.confirm.checked)throw Error("Confirm explicit release");const [file,course]=JSON.parse(f.course.value);return c.saveCommitment(f.instructor.value,file,course,0,[]);},"تعهد آزاد شد",true);
 form("teacher-rule").instructor.onchange=()=>{for(const o of form("teacher-rule").course.options)o.selected=false;ruleKey=null;$("rule-save").disabled=true;$("rule-result").textContent="";};
 $("rule-read").onclick=()=>act(async()=>{const e=form("teacher-rule"),v=await c.readRule(e.instructor.value);ruleKey=e.instructor.value;if(v.record){const a=v.record.availability;if(v.record.eligible.some(([f])=>f!==c.state().file.id)||a.length<1||a.length>2||a.length===2&&(a[0][1]!==a[1][1]||a[0][2]!==a[1][2])){ruleKey=null;throw Error("Use complete rule editor");}const ids=new Set(v.record.eligible.map(([,id])=>id));for(const id of ids)if(!Array.from(e.course.options).some(o=>o.value===id))e.course.add(new Option("درس ثبت‌شده خارج از صفحه جاری · "+id,id));for(const o of e.course.options)o.selected=ids.has(o.value);if(a.length){e.day.value=String(a[0][0]);e.start.value=clock(a[0][1]);e.end.value=clock(a[0][2]);}e.day2.value=a.length===2?String(a[1][0]):"";e.cap.value=v.record.maxOccupiedMinutes??"";}},"شرایط خوانده شد");
 submit("teacher-rule",(v,f)=>act(()=>c.saveRule(v.instructor,Array.from(f.elements.course.selectedOptions,o=>o.value),windows(v),bound(v.cap,10080)),"شرایط ثبت شد",true));
 submit("teaching-policy",(v,f)=>act(()=>c.savePolicy(v.course,v.reference,bound(v.theory,1440),bound(v.practical,1440),bound(v.gap,1440),[{day:Number(v.day),startMinute:minute(v.start)},...(v.day2!==""?[{day:Number(v.day2),startMinute:minute(v.start2)}]:[])],bound(v.minimum,100),f.elements.knownCap.checked),"الگو ثبت شد",true));
 function renderOptions(s){
  const page=s.manualPage,d=s.details,o=s.selectedOffering;
  const teachers=new Map((d?.instructors||[]).map(x=>[x.id,x]));
  for(const x of page?.items||[])teachers.set(x.instructor,{id:x.instructor,name:x.name+" · "+x.instructorFile.slice(0,8)});
  opts(form("manual-session").instructor,[...teachers.values()]);
  $("manual-options").disabled=!d?.policy||s.file.archived||s.term.archived||o?.state!=="draft"||!o.components.length;
  $("manual-next").hidden=!page?.nextOffset;
  $("manual-choice").disabled=!page?.items.length;
  values($("manual-choice"),(page?.items||[]).map((x,i)=>({id:String(i),name:[
   x.name,d.context.rooms.find(r=>r.id===x.room).name,days[x.slot.day],
   clock(x.slot.startMinute)+" – "+clock(x.slot.endMinute),x.softCohortConflicts?"هشدار تداخل ورودی":""
  ].filter(Boolean).join(" · ")})));
  const feedback=$("manual-reasons");
  feedback.textContent="";
  if(!page)return;
  const labels={"teacher-ineligible":"صلاحیت ناکافی","teacher-unavailable":"خارج از زمان حضور",
   "direct-quality-unavailable-or-below-threshold":"ارزیابی مستقیم ناکافی یا نامشخص",
   "room-capacity":"ظرفیت ناکافی اتاق","timing-policy-mismatch":"ناسازگاری زمان با سیاست",
   "base-conflict-or-workload":"تعارض با برنامه یا سقف تدریس","capacity-unknown-or-zero":"ظرفیت نامشخص یا صفر",
   "already-scheduled":"جزء قبلاً برنامه‌ریزی شده","demand-unknown":"تقاضای نامشخص",
   "existing-demand-excess":"گروه بیشتر از تقاضا","no-feasible-candidate":"گزینه مجاز پیدا نشد"};
  const reasons=Object.entries(page.diagnostic.components[0]?.rejectedAtStage||{}).map(([k,n])=>(labels[k]||"رد در بررسی")+" "+n);
  const demand=page.demand.map(x=>(o.participants.find(p=>p.file===x.file&&p.course===x.course)?.name||"درس")+
   " · باقی‌مانده "+(x.remaining??"نامشخص")+(x.mode==="students"?" نفر":" گروه")+" · مازاد "+(x.excess??"نامشخص"));
  feedback.textContent=[page.total+" گزینه با شرایط ثبت‌شده",...demand,
   page.diagnostic.reason?(labels[page.diagnostic.reason]||"نیازمند بازبینی گروه"):"",
   "اتاق با ظرفیت نامشخص "+page.unknownRoomCapacity,"استاد با سقف زمانی نامشخص "+page.unknownTimeLimit,
   "شمارش ردها در هر مرحله",...reasons].filter(Boolean).join("؛ ");
 }
 const listOptions=more=>act(()=>c.manualOptions(form("manual-session").component.value,selectedSlots(),more),"گزینه‌ها بررسی شدند");
 $("manual-options").onclick=()=>listOptions(false);
 $("manual-next").onclick=()=>listOptions(true);
 const resetOptions=()=>{if(!running){c.clearManualOptions();renderOptions(c.state());$("manual-feedback").textContent="";}};
 form("manual-session").component.onchange=resetOptions;
 $("manual-choice").onchange=()=>{
  const value=$("manual-choice").value;
  if(value==="")return;
  const item=c.state().manualPage.items[Number(value)],f=form("manual-session");
  f.instructor.value=item.instructor;f.room.value=item.room;f.day.value=String(item.slot.day);
  f.start.value=clock(item.slot.startMinute);f.end.value=clock(item.slot.endMinute);
  $("manual-feedback").textContent="";$("manual-preview").focus();
 };
 $("manual-session").oninput=()=>{$("manual-feedback").textContent="";};
 $("manual-preview").onclick=async()=>{
  if(!$("manual-session").reportValidity())return;
  const v=Object.fromEntries(new FormData($("manual-session")));
  let result;
  await act(async()=>{result=await c.previewSession(c.state().selectedOffering.id,v.component,v.instructor,v.room,v.day,v.start,v.end);},"بررسی انجام شد");
  if(result)$("manual-feedback").textContent=[
   "اشغال "+result.occupiedMinutes+" دقیقه",
   result.policyTiming?"تدریس "+result.policyTiming.teachingMinutes+" دقیقه":"زمان تدریس نامشخص",
   result.capacityUnresolved?"ظرفیت نامشخص":"ظرفیت بررسی شد",
   result.eligibilityAvailabilityChecked?"صلاحیت و حضور بررسی شد":"صلاحیت یا حضور بررسی نشده",
   result.occupiedLimitKnown?"سقف زمانی مشخص":"سقف زمانی نامشخص",
   "ثبت نهایی نیازمند بررسی دوباره است"
  ].join(" · ");
 };
 submit("manual-session",v=>act(()=>c.createSession(c.state().selectedOffering.id,v.component,v.instructor,v.room,v.day,v.start,v.end),"جلسه ثبت شد",true));
 const selectedSlots=()=>[...$("planning-slots").selectedOptions].map(x=>Number(x.value));
 submit("auto-plan",v=>act(()=>c.previewPlan(c.state().selectedOffering.id,v.autoDemand==="yes"||v.fitRooms==="yes"?12:nullableInt(v.newGroups),selectedSlots(),v.autoDemand==="yes"||v.fitRooms==="yes",v.fitRooms==="yes"),"پیشنهاد آماده است"));
 submit("batch-plan",(v,f)=>act(()=>c.previewBatch([...f.elements.targets.selectedOptions].map(x=>({offering:x.value,newGroups:nullableInt(v.newGroups)})),selectedSlots()),"پیشنهاد آماده است"));
 const invalidatePlan=()=>{if(!running){c.clearPreview();$("proposals").replaceChildren(new Option("انتخاب کنید",""));$("plan-diagnostics").textContent="";showProposal();}};
 $("planning-slots").onchange=()=>{invalidatePlan();resetOptions();};
 form("auto-plan").newGroups.oninput=invalidatePlan;for(const [id,other] of [["autoDemand","fitRooms"],["fitRooms","autoDemand"]])form("auto-plan")[id].onchange=()=>{if(form("auto-plan")[id].checked)form("auto-plan")[other].checked=false;invalidatePlan();};
 form("batch-plan").newGroups.oninput=invalidatePlan;form("batch-plan").targets.onchange=invalidatePlan;
 $("proposals").onchange=showProposal;$("apply-plan").onclick=()=>act(()=>c.applyPlan($("proposals").value),"پیشنهاد ثبت شد",true);
 form("edit-session").id.onchange=()=>{const x=sessionChoice(),e=form("edit-session");if(x){
  opts(e.instructor,c.state().details.instructors);
  if(![...e.instructor.options].some(option=>option.value===x.instructor)){
   e.instructor.add(new Option("حفظ استاد فعلی · "+x.instructor.slice(0,8),x.instructor));
  }
  e.instructor.value=x.instructor;e.room.value=x.room;e.day.value=String(x.day);e.start.value=clock(x.startMinute);e.end.value=clock(x.endMinute);}sessionButtons();};
 submit("edit-session",v=>act(()=>c.editSession(v.id,v.instructor,v.room,v.day,v.start,v.end),"جلسه ویرایش شد",true));
 for(const op of ["lock","unlock","cancel"])$("session-"+op).onclick=()=>{if(op!=="cancel"||confirm("این جلسه لغو شود؟"))act(()=>c.changeSession(form("edit-session").id.value,op),"وضعیت جلسه ثبت شد",true);};
 let archivePage=null;
 function renderLegacy(s){
  const root=s.globalRole==="root",allowed=s.session&&!s.stale&&(root||s.file);
  $("legacy-panel").hidden=!allowed;
  $("legacy-scope").textContent=allowed?
   (root?"سوابق سراسری":s.file.name)+" · فقط برای مطالعه؛ این داده‌ها وضعیت جاری را نشان نمی‌دهند.":"";
  const list=$("legacy-items");
  list.replaceChildren();
  $("legacy-count").textContent="";
  $("legacy-next").hidden=true;
  $("legacy-clear").hidden=true;
  // A new operation invalidates the displayed history, even on a failed refresh.
  const page=archivePage;
  archivePage=null;
  $("legacy-next").onclick=null;
  if(!allowed||!page)return;
  $("legacy-count").textContent=page.items.length?page.items.length+" رکورد در این صفحه":"سابقه‌ای پیدا نشد.";
  for(const row of page.items){
   const li=document.createElement("li"),box=document.createElement("details");
   const title=document.createElement("summary"),body=document.createElement("pre");
   title.textContent="رکورد "+(row.ordinal+1);
   body.dir="auto";
   body.textContent=JSON.stringify({key:row.key,body:row.body},null,2);
   box.append(title,body);li.append(box);list.append(li);
  }
  $("legacy-clear").hidden=false;
  if(page.next!==null){
   $("legacy-next").hidden=false;
   const cursor=page.next;
   $("legacy-next").onclick=()=>readLegacy(cursor);
  }
 }
 function readLegacy(cursor){
  return act(async()=>{archivePage=await c.legacyPage(cursor);},"سوابق خوانده شد");
 }
 $("legacy-first").onclick=()=>readLegacy(null);
 $("legacy-clear").onclick=()=>{renderLegacy(c.state());$("legacy-first").focus();};
 function clearHistory(){
  historyCursor=null;historyRevision=null;historyRows=[];historyPages=[];clearView($("history-list"));$("history-search").value="";$("history-role").value="";
 }
 function renderHistory(s){
  const allowed=!!s.session&&!s.stale&&!!s.workspace;$("audit-panel").hidden=!allowed;
  if(!allowed||historyRevision!==s.workspace.revision)clearHistory();
  $("history-scope").textContent=allowed?s.workspace.name+" · نسخه "+s.workspace.revision+" · تاریخچه کل فضای کاری، نه فقط پرونده انتخابی":"";
  const loaded=historyRevision!==null,rows=filterHistoryPage(historyRows,$("history-search").value,$("history-role").value);
  $("history-search").disabled=$("history-role").disabled=!loaded;
  $("history-next").hidden=!historyCursor;$("history-previous").hidden=historyPages.length<=1;
  $("history-count").textContent=loaded?"صفحه "+historyPages.length+" · "+rows.length+" از "+historyRows.length+" رویداد این صفحه":"برای مشاهده تاریخچه، صفحه اول را بخوانید.";
  const host=$("history-list");clearView(host);
  if(!loaded)return;
  if(window.VahedchiTypedViews){window.VahedchiTypedViews.history(host,rows);return;}
  if(!rows.length){const li=document.createElement("li");li.textContent="رویداد منطبق در این صفحه نیست.";host.append(li);return;}
  for(const e of rows){const li=document.createElement("li"),d=document.createElement("details"),s=document.createElement("summary"),p=document.createElement("pre");s.textContent=e.revision+" · "+e.at+" · "+roleLabel(e.role)+" · "+e.operation;p.textContent=JSON.stringify({id:e.id,term:e.term,actor:e.actor,entity:e.entity,changedFields:e.changedFields,before:e.before,after:e.after},null,2);d.append(s,p);li.append(d);host.append(li);}
 }
 function historyPage(cursor,stack){return act(async()=>{const v=await c.history(cursor);historyRevision=v.revision;historyCursor=v.cursor;historyRows=v.events;historyPages=stack;$("history-search").value="";$("history-role").value="";},"تاریخچه خوانده شد");}
 $("history").onclick=()=>historyPage(null,[null]);
 $("history-next").onclick=()=>{if(historyCursor)historyPage(historyCursor,[...historyPages,historyCursor]);};
 $("history-previous").onclick=()=>{if(historyPages.length>1){const stack=historyPages.slice(0,-1);historyPage(stack.at(-1),stack);}};
 $("history-search").oninput=$("history-role").onchange=()=>renderHistory(c.state());
 $("archive").onclick=()=>{if(confirm("پرونده بایگانی و فقط خواندنی شود؟"))act(()=>c.archiveFile(),"پرونده بایگانی شد",true);};
 // Registration checkpoint panel. Local edits and historical data are cleared on
 // every scope/revision change, including revocation and stale responses.
 const phases=[["main","انتخاب واحد اصلی"],["supplementary","انتخاب واحد تکمیلی"],["addDrop","حذف و اضافه"]];
 let regKey=null,regPlan=null,regDraft=[],regReview=null,regHistory=null,regSnapshot=null,regComparison=null,regComparisonPage=0,regFinalReview=null;
 const registrationKey=s=>s.session&&!s.stale&&s.globalRole==="member"&&s.workspace&&s.term&&s.file?JSON.stringify([s.workspace.id,s.workspace.revision,s.term.id,s.term.revision,s.file.id,s.file.revision]):null;
 const registrationDirty=()=>!!regPlan&&JSON.stringify(regDraft)!==JSON.stringify(regPlan.rounds);
 const registrationWritable=s=>!!registrationKey(s)&&!s.term.archived&&!s.file.archived;
 const restorePanel=document.createElement("fieldset"),restoreTitle=document.createElement("legend"),restoreSelect=document.createElement("select"),restorePreview=document.createElement("button"),restoreApply=document.createElement("button"),restoreText=document.createElement("p");
 restoreTitle.textContent="بازگردانی زمان جلسه در اصلاحیه";
 restoreSelect.id="restore-session";restoreSelect.setAttribute("aria-label","انتخاب جلسه برای بازگردانی زمان");
 restorePreview.id="restore-preview";restorePreview.type="button";restorePreview.textContent="بررسی زمان قبلی";
 restoreApply.id="restore-apply";restoreApply.type="button";restoreApply.textContent="ثبت زمان قبلی در پیش‌نویس";
 restoreText.id="restore-summary";restoreText.setAttribute("role","status");
 const restoreMore=document.createElement("fieldset");
 restoreMore.id="restore-additional";
 const checkedRestores=()=>[...restoreMore.querySelectorAll("input:checked")].map(e=>e.value);
 restorePanel.hidden=true;restorePanel.append(restoreTitle,restoreSelect,restoreMore,restorePreview,restoreText,restoreApply);
 $("registration-snapshot-status").after(restorePanel);
 let restoreReview=null,restoreSnapshot=null;
 const timeLabel=x=>days[x.day]+" "+clock(x.startMinute)+" تا "+clock(x.endMinute);
 function renderRestore(s){
  const active=regPlan?.activeRound,b=regSnapshot?.snapshot;
  const eligible=registrationWritable(s)&&!registrationDirty()&&active?.state==="draft"&&active.correction&&b?.audience==="education"&&regSnapshot.finalization?.seq===regSnapshot.manifest.seq&&regSnapshot.manifest.seq<=active.finalizedSeq;
  if(restoreSnapshot!==regSnapshot||restoreReview&&restoreReview.source.baselineSeq!==active?.finalizedSeq){
   restoreReview=null;restoreMore.replaceChildren();
  }
  if(eligible)restoreTitle.textContent="بازگردانی زمان جلسه از نسخهٔ "+regSnapshot.manifest.seq+" در اصلاحیهٔ نسخهٔ "+active.finalizedSeq;
  const selected=restoreSnapshot===regSnapshot?restoreSelect.value:"";
  restoreSnapshot=eligible?regSnapshot:null;
  const options=[];
  if(eligible)for(const o of b.offerings)for(const old of o.sessions){
   const x=s.details?.sessions.find(x=>x.id===old.id);
   if(x?.state!=="draft"||x.locked||!x.component||x.component!==old.component||x.offering!==o.id||timeLabel(x)===timeLabel(old)||!s.details.offerings.some(g=>g.id===o.id))continue;
   const courses=old.courses.map(p=>o.participants.find(y=>y.file===p.file&&y.course===p.course)?.name??"درس");
   options.push({id:x.id,name:courses.join(" / ")+" · "+(o.groupNumber??"")+" · "+timeLabel(x)+" ← "+timeLabel(old)});
  }
  values(restoreSelect,options,"انتخاب جلسه",selected);
  restorePanel.hidden=!eligible;
  const selectedIds=new Set(checkedRestores());
  const legend=document.createElement("legend");
  legend.textContent="جلسات دیگر برای بازگردانی هم‌زمان (حداکثر ۷ جلسه دیگر)";
  restoreMore.replaceChildren(legend);
  restoreMore.hidden=!restoreSelect.value||options.length<2;
  for(const item of options){
   if(!restoreSelect.value||item.id===selected)continue;
   const label=document.createElement("label"),box=document.createElement("input");
   box.type="checkbox";box.value=item.id;box.checked=selectedIds.has(item.id);
   label.append(box,document.createTextNode(item.name));restoreMore.append(label);
  }
  const ids=[restoreSelect.value,...checkedRestores()];
  const rows=restoreReview?.changes??(restoreReview?[restoreReview]:[]);
  if(!eligible||!restoreSelect.value||rows.length!==ids.length||rows.some((r,i)=>r.before.id!==ids[i]))restoreReview=null;
  restoreSelect.disabled=!options.length;
  restorePreview.disabled=!restoreSelect.value||ids.length>8;
  restoreApply.disabled=!restoreReview;
  restoreText.textContent=restoreReview?rows.map((r,i)=>(rows.length>1?"جلسه "+(i+1)+"، ":"")+"زمان فعلی "+timeLabel(r.before)+"، زمان نسخه "+restoreReview.source.seq+" "+timeLabel(r.after)).join("؛ ")+"؛ اصلاحیهٔ نسخهٔ "+restoreReview.source.baselineSeq+"؛ استاد و کلاس فعلی حفظ می‌شوند.":ids.length>8?"حداکثر هشت جلسه انتخاب کنید.":options.length?"فقط زمان جلسه تغییر می‌کند. نسخه نهایی محفوظ می‌ماند.":"در صفحه فعلی جلسات و گروه‌ها، جلسه جابه‌جاشده و قابل ویرایش پیدا نشد.";
 }
 restoreSelect.onchange=()=>{restoreReview=null;restoreMore.replaceChildren();renderRestore(c.state());};
 restoreMore.onchange=()=>{
  restoreReview=null;restoreApply.disabled=true;
  const count=checkedRestores().length;
  restorePreview.disabled=count>7;
  restoreText.textContent=count>7?"حداکثر هشت جلسه انتخاب کنید.":"تعداد جلسات انتخاب‌شده: "+(count+1)+"؛ پیش از ثبت زمان‌ها را بررسی کنید.";
 };
 restorePreview.onclick=()=>act(async()=>{restoreReview=null;restoreReview=await c.registrationTimePreview(regSnapshot,restoreSelect.value,checkedRestores(),regPlan.activeRound.finalizedSeq);},"زمان قبلی بررسی شد");
 restoreApply.onclick=()=>{
  if(restoreReview&&confirm(restoreText.textContent+" تغییر در پیش‌نویس ثبت شود؟"))act(async()=>{
   restoreReview=null;await c.registrationTimeConfirm(regSnapshot.manifest.seq,restoreSelect.value,checkedRestores());
  },"زمان جلسه در اصلاحیه ثبت شد",loadRegistration);
 };
 function clearRegistration(){regFinalReview=null;$("registration-finalize-status").textContent="";regPlan=null;regDraft=[];regReview=null;regHistory=null;regSnapshot=null;clearRegistrationComparison();$("registration-baseline").value="";$("registration-rounds").replaceChildren();$("registration-history-choice").replaceChildren(new Option("انتخاب کنید",""));$("registration-preview").textContent="";$("registration-snapshot-status").textContent="";clearView($("registration-snapshot-rows"));}
 function registrationButtons(s){
  renderRestore(s);
  const writable=registrationWritable(s),loaded=!!regPlan,dirty=registrationDirty(),index=regPlan?.latest?.roundIndex??-1,valid=regDraft.length>0&&regDraft.every((r,i)=>r.label.trim()&&(!i||phases.findIndex(x=>x[0]===regDraft[i-1].phase)<=phases.findIndex(x=>x[0]===r.phase)));
  $("registration-add").disabled=!writable||!loaded||regDraft.length>=1000;
  $("registration-save").disabled=!writable||!dirty||!valid;
  const active=regPlan?.activeRound,closed=active?.state==="finalized",opened=active?.state==="draft";
  $("registration-open-next").disabled=!writable||dirty||!closed||!regPlan.rounds[index+1];
  $("registration-open-correction").disabled=!writable||dirty||!closed||index<0;
  $("registration-prepare").disabled=!writable||!loaded||dirty||closed||!regPlan.rounds[index+1]||(opened&&active.roundIndex!==index+1);
  $("registration-correction").disabled=!writable||!loaded||dirty||closed||index<0||(opened&&active.roundIndex!==index);
  $("registration-confirm").disabled=!writable||dirty||!regReview;
  const latest=regHistory?.items.find(x=>x.seq===regPlan?.latest?.seq);$("registration-finalize-preview").disabled=!writable||dirty||!latest||!!latest.finalization||latest.manifest.sourceRevision+1!==s.workspace?.revision;$("registration-finalize").disabled=$("registration-finalize-preview").disabled||regFinalReview?.review.ready!==true;
  $("registration-history-first").disabled=!loaded;$("registration-history-more").disabled=!regHistory?.nextBefore;
  $("registration-history-choice").disabled=!regHistory?.items.length;
  $("registration-snapshot").disabled=!regHistory?.items.some(x=>String(x.seq)===$("registration-history-choice").value&&x.manifest.files.some(f=>f.file===s.file?.id));
  const target=Number($("registration-history-choice").value);let baseline=null;try{baseline=nullableInt($("registration-baseline").value);}catch{}$("registration-compare").disabled=$("registration-snapshot").disabled||!Number.isSafeInteger(baseline)||baseline<1||baseline>=target;
  $("registration-xlsx").disabled=$("registration-pdf").disabled=!regSnapshot;$("registration-png").disabled=!regSnapshot||regSnapshot.snapshot.audience!=="student";
  const withChanges=$("registration-include-changes");withChanges.disabled=!regSnapshot||!regComparison||regComparison.target.seq!==regSnapshot.manifest.seq||regComparison.delta.audience!==regSnapshot.snapshot.audience;if(withChanges.disabled)withChanges.checked=false;
 }
 function registrationEdited(){regFinalReview=null;$("registration-finalize-status").textContent="";regReview=null;$("registration-preview").textContent="";registrationButtons(c.state());}
 function renderRegistration(s){
  const key=registrationKey(s);if(key!==regKey||!key){clearRegistration();regKey=key;}
  $("registration-panel").hidden=!key;
  $("registration-status").textContent=regPlan?(regPlan.rounds.length+" نوبت ثبت‌شده · "+(regPlan.latest?"آخرین نسخه داخلی "+regPlan.latest.seq:"هنوز نسخه داخلی ثبت نشده است")):"برای شروع، نوبت‌ها را بازخوانی کنید.";
  const list=$("registration-rounds");list.replaceChildren();
  const active=regPlan?.activeRound;$("registration-active-round").textContent=active?.state==="finalized"?"نسخه نهایی‌شده؛ برای ویرایش ابتدا نوبت بعد یا اصلاحیه را شروع کنید.":active?.state==="draft"?"نوبت فعال برای ویرایش: "+(regPlan.rounds[active.roundIndex]?.label??"")+" · "+(active.correction?"اصلاحیه":"نوبت جدید"):"";
  const frozen=Math.max(regPlan?.latest?.roundIndex??-1,active?.roundIndex??-1),editable=registrationWritable(s);
  for(const [i,r] of regDraft.entries()){
   const li=document.createElement("li"),field=document.createElement("fieldset"),legend=document.createElement("legend");
   legend.textContent="نوبت "+(i+1)+(i<=frozen?" · ثبت‌شده و غیرقابل تغییر":"");field.append(legend);
   function control(caption,input,change){const l=document.createElement("label");l.textContent=caption;input.disabled=!editable||i<=frozen;l.append(input);field.append(l);input.addEventListener("input",()=>{change(input.value);registrationEdited();});}
   const phase=document.createElement("select");for(const [id,name] of phases)phase.add(new Option(name,id));phase.value=r.phase;control("مرحله",phase,v=>r.phase=v);
   const name=document.createElement("input");name.maxLength=120;name.value=r.label;control("نام نوبت",name,v=>r.label=v);
   const date=document.createElement("input");date.maxLength=40;date.value=r.date??"";control("تاریخ اختیاری",date,v=>r.date=v.trim()?v:null);
   for(const [caption,offset] of [["بالا", -1],["پایین",1],["حذف نوبت",0]]){
    const button=document.createElement("button");button.type="button";button.textContent=caption;const j=i+offset;
    button.disabled=!editable||i<=frozen||(offset!==0&&(j<=frozen||j<0||j>=regDraft.length));
    button.onclick=()=>{if(offset===0)regDraft.splice(i,1);else [regDraft[i],regDraft[j]]=[regDraft[j],regDraft[i]];registrationEdited();renderRegistration(c.state());};field.append(button);
   }
   li.append(field);list.append(li);
  }
  $("registration-preview").textContent=regReview?"نسخه "+regReview.manifest.seq+" · "+regReview.manifest.round.label+" · "+regReview.manifest.files.length+" پرونده، دو گزارش ثابت برای هر پرونده؛ فقط نسخه داخلی.":"";
  const choice=$("registration-history-choice"),selected=choice.value;
  values(choice,(regHistory?.items||[]).map(x=>({id:String(x.seq),name:"نسخه "+x.seq+(x.finalization?" · نهایی‌شده داخلی":" · بررسی داخلی")+" · "+x.manifest.round.label+" · ویرایش "+x.manifest.edition+(x.manifest.files.some(f=>f.file===s.file?.id)?"":" · فاقد این پرونده")})),"انتخاب نسخه",selected);
  if(regSnapshot){const b=regSnapshot.snapshot,m=regSnapshot.manifest;const rows=[];
   for(const o of b.offerings)for(const x of o.sessions){const parts=x.courses.map(p=>o.participants.find(y=>y.file===p.file&&y.course===p.course)?.name??"درس");rows.push([parts.join(" / ")+(o.groupNumber?" · "+o.groupNumber:""),days[x.day]??"—",clock(x.startMinute)+" – "+clock(x.endMinute),x.instructor,x.room]);}
   tableRows("registration-snapshot-rows",rows);$("registration-snapshot-status").textContent=b.fileLabel+" · "+m.round.label+" · نسخه "+m.seq+" · "+rows.length+" جلسه تاریخی";
  }else{clearView($("registration-snapshot-rows"));$("registration-snapshot-status").textContent="";}
  renderRegistrationComparison();registrationButtons(s);
 }
 async function loadRegistration(){const p=await c.registrationRead(),h=await c.registrationHistory();regKey=registrationKey(c.state());regFinalReview=null;$("registration-finalize-status").textContent="";regPlan=p;regDraft=structuredClone(p.rounds);regReview=null;regHistory=h;regSnapshot=null;clearRegistrationComparison();$("registration-baseline").value="";}
 $("registration-read").onclick=()=>act(loadRegistration,"نوبت‌ها و نسخه‌ها خوانده شدند");
 $("registration-add").onclick=()=>{if(!regPlan)return;const phase=regDraft.at(-1)?.phase??"main";regDraft.push({id:crypto.randomUUID(),phase,label:"نوبت "+(regDraft.filter(r=>r.phase===phase).length+1),date:null});registrationEdited();renderRegistration(c.state());};
 $("registration-save").onclick=()=>act(async()=>{await c.registrationConfigure(regDraft,regPlan.planRevision);await loadRegistration();},"ترتیب نوبت‌ها ثبت شد",true);
 const openRegistration=correction=>{const i=regPlan?.latest?.roundIndex??-1,round=regPlan?.rounds[correction?i:i+1];if(round&&confirm("ویرایش در نوبت "+round.label+" شروع شود؟ نسخه نهایی قبلی حفظ می‌شود."))act(async()=>{await c.registrationOpenRound(regPlan.planRevision,regPlan.activeRound.finalizedSeq,round.id,correction);await loadRegistration();},"نوبت فعال باز شد",true);};
 $("registration-open-next").onclick=()=>openRegistration(false);$("registration-open-correction").onclick=()=>openRegistration(true);
 const prepareRegistration=correction=>act(async()=>{const i=regPlan.latest?.roundIndex??-1,round=regPlan.rounds[correction?i:i+1];regReview=await c.registrationPrepare(regPlan.planRevision,regPlan.latest?.seq??0,round.id,correction);},"پیش‌نمایش نسخه داخلی آماده شد");
 $("registration-prepare").onclick=()=>prepareRegistration(false);$("registration-correction").onclick=()=>prepareRegistration(true);
 $("registration-confirm").onclick=()=>{if(confirm("نسخه ثابت داخلی برای همه پرونده‌های فعال ذخیره شود؟ این عملیات انتشار رسمی نیست."))act(async()=>{await c.registrationConfirm();await loadRegistration();},"نسخه داخلی ذخیره شد",true);};
 $("registration-finalize-preview").onclick=()=>act(async()=>{const x=regHistory.items.find(x=>x.seq===regPlan.latest.seq);regFinalReview=await c.registrationFinalizePreview(x.seq,x.reviewDigest);$("registration-finalize-status").textContent=regFinalReview.review.ready?"بررسی موفق؛ نهایی‌سازی داخلی مجاز است. ارسال به آموزش تأیید نشده.":"مانع نهایی‌سازی: "+regFinalReview.review.blockers.map(b=>({"schedule-review":"ناسازگاری زمان‌بندی","commitments-incomplete":"تعهدات انجام‌نشده","teaching-choices-incomplete":"محدودیت‌های تدریس","offering-incomplete":"گروه ناقص","capacity-unresolved":"ظرفیت نامشخص یا ناکافی"}[b.code]??b.code)).join("، ");},"بررسی نهایی انجام شد");
 $("registration-finalize").onclick=()=>{if(confirm("نسخه ثابت بررسی‌شده نهایی شود؟ این عملیات به معنی ارسال یا تأیید آموزش نیست."))act(async()=>{await c.registrationFinalize(regFinalReview);await loadRegistration();},"نسخه داخلی نهایی شد",true);};
 $("registration-history-first").onclick=()=>act(async()=>{regHistory=await c.registrationHistory();regSnapshot=null;clearRegistrationComparison();$("registration-baseline").value="";},"نسخه‌ها خوانده شدند");
 $("registration-history-more").onclick=()=>act(async()=>{regHistory=await c.registrationHistory(regHistory.nextBefore);regSnapshot=null;clearRegistrationComparison();$("registration-baseline").value="";},"نسخه‌های قدیمی‌تر خوانده شدند");
 function clearRegistrationComparison(){regComparison=null;regComparisonPage=0;$("registration-include-changes").checked=false;clearView($("registration-compare-rows"));$("registration-compare-status").textContent="";}
 const regFields={groupNumber:"شماره گروه",participants:"درس‌های مرتبط",physicalCapacity:"ظرفیت فیزیکی",responsibleDepartment:"گروه مسئول",notes:"توضیحات",examDate:"تاریخ امتحان",examTime:"ساعت امتحان",registrationCodeSeries:"سری کد",registrationInstruction:"دستور اجرایی",equivalents:"معادل‌ها",components:"اجزای آموزشی",offering:"گروه",component:"جزء آموزشی",day:"روز",startMinute:"شروع",endMinute:"پایان",instructor:"استاد",room:"کلاس",courses:"درس‌ها",coverageUnknown:"پوشش نامشخص",teachingSegments:"بخش‌های تدریس",teachingMinutes:"دقایق تدریس",givenName:"نام",familyName:"نام خانوادگی",major:"رشته",degree:"مقطع",track:"گرایش",programCode:"کد رشته",headName:"مدیر گروه",requested:"تقاضای گروه",requestedStudents:"تقاضای نفر",knownSeats:"سهم معلوم",unknownSeatGroups:"گروه با سهم نامعلوم",mode:"نوع تقاضا",capacity:"ظرفیت",name:"نام درس",theory100:"واحد نظری",practical100:"واحد عملی",status:"وضعیت",direction:"جهت",reportedInstructor:"استاد گزارش‌شده",sourceDepartment:"گروه مبدأ",requestedSeats:"ظرفیت درخواستی",reservedSeats:"ظرفیت رزرو"};
 function regValue(k,v){
  if(v==null)return "نامشخص";if(k==="day"&&Number.isInteger(v))return days[v]??"—";if(["startMinute","endMinute"].includes(k)&&Number.isInteger(v))return clock(v);if(["theory100","practical100"].includes(k))return String(v/100);
  if(typeof v==="boolean")return v?"بله":"خیر";
  if(Array.isArray(v)&&["participants","courses","equivalents"].includes(k))return v.map(x=>[x.name??x.course,x.seats==null?"":x.seats+" نفر",x.programCode??"",x.type??""].filter(Boolean).join(" · ")).join(" / ");
  if(typeof v==="object")return JSON.stringify(v);return String(v);
 }
 function regSide(value,fields){if(value===null)return "—";const keys=fields.length?fields:Object.keys(value);return keys.map(k=>(regFields[k]??k)+": "+regValue(k,value[k])).join(" | ");}
 function renderRegistrationComparison(){
  const rows=regComparison?.delta.changes??[],size=25;regComparisonPage=Math.min(regComparisonPage,Math.max(0,Math.ceil(rows.length/size)-1));
  const types={added:"اضافه شده",removed:"حذف شده",moved:"جابه‌جا شده",changed:"تغییر کرده"},kinds={header:"سربرگ",offering:"گروه",session:"جلسه",external:"ارائه بیرونی",demand:"نیازسنجی"};
  tableRows("registration-compare-rows",rows.slice(regComparisonPage*size,(regComparisonPage+1)*size).map(x=>{
   const value=x.after??x.before,desc=value.name??(value.courses??value.participants??[]).map(p=>p.name).filter(Boolean).join(" / ");
   return [kinds[x.kind]+(desc?" · "+desc:"")+(value.groupNumber?" · گروه "+value.groupNumber:""),types[x.type],regSide(x.before,x.changedFields),regSide(x.after,x.changedFields)];
  }));
  $("registration-compare-status").textContent=regComparison?"نسخه "+regComparison.baseline.seq+" ← "+regComparison.target.seq+(regComparison.baselineFileAbsent?" · این پرونده در نسخه مبنا وجود ندارد":"")+" · "+rows.length+" تغییر (گروه و جلسه مستقل شمارش می‌شوند)"+(rows.length?" · صفحه "+(regComparisonPage+1)+" از "+Math.ceil(rows.length/size):"؛ بدون تغییر"):"";
  $("registration-compare-prev").disabled=regComparisonPage===0;$("registration-compare-next").disabled=(regComparisonPage+1)*size>=rows.length;
 }
 $("registration-history-choice").onchange=()=>{regSnapshot=null;clearRegistrationComparison();const seq=Number($("registration-history-choice").value);$("registration-baseline").value=seq>1?String(seq-1):"";renderRegistration(c.state());};
 $("registration-audience").onchange=()=>{regSnapshot=null;clearRegistrationComparison();renderRegistration(c.state());};
 $("registration-baseline").oninput=()=>{clearRegistrationComparison();registrationButtons(c.state());renderRegistrationComparison();};
 $("registration-compare").onclick=()=>act(async()=>{regComparison=await c.registrationCompare(nullableInt($("registration-baseline").value),Number($("registration-history-choice").value),$("registration-audience").value);regComparisonPage=0;},"تغییرات نسخه‌ها خوانده شدند");
 $("registration-compare-prev").onclick=()=>{regComparisonPage--;renderRegistrationComparison();};$("registration-compare-next").onclick=()=>{regComparisonPage++;renderRegistrationComparison();};
 $("registration-snapshot").onclick=()=>act(async()=>{regSnapshot=await c.registrationSnapshot(Number($("registration-history-choice").value),$("registration-audience").value);},"نسخه تاریخی خوانده شد");
 const textField=v=>typeof v==="string"&&v.trim()?v.trim():null;
 form("report-detail").kind.onchange=()=>{clearReportFields();form("report-detail").entity.value="";renderReportEditor(c.state());};
 form("report-detail").entity.onchange=()=>{clearReportFields();renderReportEditor(c.state());};
 form("report-detail").confirmStale.onchange=()=>renderReportEditor(c.state());
 $("report-detail-read").onclick=()=>act(()=>{const e=form("report-detail"),kind=e.kind.value;clearReportFields();return c.readReportDetail(kind,kind==="header"?null:e.entity.value);},"اطلاعات آموزش خوانده شد");
 submit("report-detail",(v,f)=>act(()=>{const s=c.state(),kind=v.kind,entity=kind==="header"?null:v.entity,fields={};for(const [name] of reportKeys[kind])fields[name]=name==="capacity"?bound(v[name],1000000):name.startsWith("registration")?(kind==="offering"&&v[name+"Blank"]==="on"?"":v[name]===""?null:v[name]):textField(v[name]);if(kind==="offering")fields.equivalents=s.reportDetail.equivalents.map((x,i)=>({file:x.file,course:x.course,type:textField(v["eqType"+i]),programCode:textField(v["eqCode"+i])}));return c.saveReportDetail(kind,entity,fields,f.elements.confirmStale.checked);},"اطلاعات آموزش ثبت شد",true));
 $("report").onclick=async()=>{let v;await act(async()=>{v=studentAgenda(await c.report("student"));},"گزارش پیش‌نویس دریافت شد");if(v){
   agendaView=v;
   const courses=new Map(v.days.flatMap(d=>d.sessions.flatMap(x=>x.courses||[])).map(x=>[x.id,x]));
   values($("agenda-course"),[...courses.values()].map(x=>({id:x.id,name:x.name+" · "+x.id.slice(0,8)})),"همه درس‌ها");
   const cohorts=[...new Set(v.days.flatMap(d=>d.sessions.flatMap(x=>(x.courses||[]).map(p=>p.cohort))).filter(Boolean))];
   values($("agenda-cohort"),cohorts.map(id=>({id,name:id})),"همه ورودی‌ها");
   $("agenda-mode").value=window.matchMedia("(max-width: 768px)").matches?"list":"both";const names=[...new Set(v.days.flatMap(d=>d.sessions.map(x=>x.instructor)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fa"));$("agenda-instructor").replaceChildren(new Option("همه استادان",""),...names.map(n=>new Option(n,n)));renderAgenda();$("report-summary").textContent=v.count+" جلسه در برنامه دانشجویی (پیش‌نویس)";}}
 function clearEducationReview(){$("education-review").hidden=true;$("education-review-scope").textContent="";clearView($("education-review-rows"));}
 $("education-preview").onclick=async()=>{let v;await act(async()=>{v=educationReview(await c.report("education"));},"بازبینی گزارش آموزش دریافت شد");if(!v)return;
  $("education-review-scope").textContent=v.termLabel+" · "+v.fileLabel+" · نسخه "+v.revision+"/"+v.termRevision+"/"+v.fileRevision+" · "+(v.archived?"بایگانی؛ ":"")+"پیش‌نویس؛ این خلاصه جایگزین فایل Excel نیست.";
  const labels=["رشته","مقطع","گرایش","کد رشته","نام مدیر گروه"],rows=v.header.map((x,i)=>[labels[i],x||"ثبت نشده / قدیمی"]);
  rows.push(["گروه‌های فیزیکی",v.groups],["گروه‌های با ظرفیت فیزیکی نامشخص",v.unknownPhysicalCapacity],["جلسات",v.sessions],["مشارکت‌های آموزشی",v.participants],["مشارکت‌های با ظرفیت نامشخص",v.unknownSeats],["گروه‌های بدون شماره رسمی",v.missingGroup],["گروه‌های با تاریخ یا زمان امتحان نامشخص",v.missingExam],["جلسات با نام رسمی ناقص استاد",v.missingInstructor],["گروه‌های بدون تعریف اجزا",v.unknownComponents],["اجزای بدون جلسه",v.unassignedComponents],["گروه‌های درخواستی تخصیص‌نیافته (شناخته‌شده)",v.unmet],["درس‌های با تقاضای نامشخص",v.unknownDemand],["درخواست‌های بیرونی (بدون رزرو محلی)",v.external]);
  tableRows("education-review-rows",rows);$("education-review").hidden=false;
 };
 const download=(kind,format,historical=null,baselineSeq=null)=>act(async()=>{const result=await c.download(kind,format,historical,baselineSeq),url=URL.createObjectURL(result.blob),a=document.createElement("a");a.href=url;a.download=result.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);},"فایل دریافت شد");
 $("student-xlsx").onclick=()=>download("student","xlsx");
 $("student-pdf").onclick=()=>download("student","pdf");$("education-pdf").onclick=()=>download("education","pdf");
 for(const [id,format] of [["registration-xlsx","xlsx"],["registration-pdf","pdf"],["registration-png","weekly"]])$(id).onclick=()=>{if(regSnapshot)download(regSnapshot.snapshot.audience,format,regSnapshot,$("registration-include-changes").checked&&!$("registration-include-changes").disabled?regComparison.baseline.seq:null);};
 $("png").onclick=()=>download("student");$("mobile-png").onclick=()=>download("student","mobile");$("xlsx").onclick=()=>download("education");render();$("login-panel").inert=false;
})();
