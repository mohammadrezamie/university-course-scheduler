import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import type { Agenda, AgendaFilter, Capacity, Day, Overview, Proposal, Session, ViewBridge } from "./contracts";
import "./theme.css";
const weekdays=["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"] as const;
const fa=(n:number)=>n.toLocaleString("fa-IR");
const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const label=(d:number)=>weekdays[d]??"نامشخص";
function OverviewCards({model}:{model:Overview|null}){
 if(!model)return null;
 const cards=[["درس",model.courses],["استاد",model.instructors],["گروه فیزیکی",model.groups],["جلسه فعال محیط",model.contextSessions]] as const;
 return <>{cards.map(([name,value])=><div key={name} className="bg-vc-canvas border-vc-line rounded-xl p-4"><span className="text-vc-muted">{name}</span><strong className="text-vc-ink tabular-nums">{fa(value)}</strong></div>)}</>;
}
function visibleDays(model:Agenda,filter:AgendaFilter):Day[]{
 return model.days.filter(d=>filter.day==="all"||String(d.day)===filter.day).map(d=>({...d,sessions:d.sessions.filter(s=>!filter.instructor||s.instructor===filter.instructor)}));
}
function ticks(model:Agenda){const out:number[]=[];for(let n=Math.ceil(model.start/60)*60;n<model.end;n+=60)out.push(n);return out;}
function Timeline({model,filter}:{model:Agenda;filter:AgendaFilter}){
 const height=(model.end-model.start)*1.1,times=ticks(model);
 return <><div className="agenda-axis"><div className="agenda-day-title">ساعت</div><div className="agenda-track" style={{height}}>{times.map(n=><span key={n} className={n===model.start?"axis-start":undefined} style={{top:(n-model.start)*1.1}}>{clock(n)}</span>)}</div></div>{visibleDays(model,filter).map(d=><div key={d.day} className="agenda-col"><h4 className="agenda-day-title">{label(d.day)}</h4><div className="agenda-track" style={{height}}>{times.map(n=><div key={n} className="agenda-line" style={{top:(n-model.start)*1.1}}/>)}{d.sessions.map(x=><div key={x.id} className={"agenda-event"+(x.external?" external":"")} style={{top:(x.startMinute-model.start)*1.1,height:(x.endMinute-x.startMinute)*1.1,insetInlineStart:(100*x.lane/x.lanes)+"%",width:(100/x.lanes)+"%"}}><span dir="ltr">{clock(x.startMinute)}–{clock(x.endMinute)}</span><strong dir="auto">{x.title}</strong></div>)}</div></div>)}</>;
}
function SessionDetails({x}:{x:Session}){
 return <li className="rounded-lg border-vc-line"><strong>{x.title}</strong><span><bdi dir="ltr">{clock(x.startMinute)} – {clock(x.endMinute)}</bdi>{" · "+(x.instructor||"استاد نامشخص")+" · "+(x.room||"اتاق نامشخص")+" · گروه "+(x.group||"نامشخص")+(x.provisional?" (موقت)":"")+(x.external?" · زمان گزارش‌شده بیرونی، بدون رزرو محلی":"")+(x.coverageUnknown?" · پوشش نامشخص":"")}</span></li>;
}
function AgendaList({model,filter}:{model:Agenda;filter:AgendaFilter}){
 return <>{visibleDays(model,filter).map(d=><section key={d.day} className="border-0 p-0 mb-4"><h4>{label(d.day)} · {fa(d.sessions.length)} جلسه</h4><ul className="agenda-items">{d.sessions.length?d.sessions.map(x=><SessionDetails key={x.id} x={x}/>):<li>جلسه‌ای ثبت نشده است.</li>}</ul></section>)}</>;
}
function ProposalReview({model}:{model:Proposal}){
 return <><p>جلسات پیشنهادی: {fa(model.rows.length)} · اهداف بدون تخصیص: {model.unassigned===null?"نامشخص":fa(model.unassigned)}</p><ul className="proposal-rows">{model.rows.map(([course,teacher,room,day,time],i)=><li key={i}><strong dir="auto">{course}</strong><span>{day} · <bdi dir="ltr">{time}</bdi> · {teacher} · {room}</span></li>)}</ul></>;
}
function CapacityReview({model:m}:{model:Capacity}){
 const val=(x:number|null)=>x===null?"نامشخص":fa(x);
 const coverage={pending:"در انتظار بررسی",common:"پوشش مشترک ثبت‌شده","additional-required":"پوشش تکمیلی لازم"} as const;
 return <><p className="text-vc-ink">ظرفیت فیزیکی: {val(m.capacity)} · سهم مشخص: {val(m.known)} · سهم نامشخص: {fa(m.unknown)} مورد · باقی‌مانده: {val(m.unallocated)} · جلسات فعال: {fa(m.sessions)}</p><ul className="capacity-participants">{m.participants.map(x=><li key={x.key}><strong dir="auto">{x.name}</strong><span><bdi>{x.code}</bdi> · <bdi>{x.program}</bdi> / <bdi>{x.cohort}</bdi> · {fa(x.theory100/100)} نظری / {fa(x.practical100/100)} عملی · سهم {val(x.seats)} · {coverage[x.coverage]}</span></li>)}</ul></>;
}
// Each host has one rendering owner. Clear synchronously before scope/revision transitions.
const roots=new WeakMap<HTMLElement,Root>();
function root(host:HTMLElement){let r=roots.get(host);if(!r){r=createRoot(host);roots.set(host,r);}return r;}
function clear(host:HTMLElement){const r=roots.get(host);if(r){flushSync(()=>r.unmount());roots.delete(host);}host.replaceChildren();delete host.dataset.renderer;}
const bridge:ViewBridge=Object.freeze({
 capacity(host:HTMLElement,model:Capacity){flushSync(()=>root(host).render(<CapacityReview model={model}/>));host.dataset.renderer="react";},
 proposal(host:HTMLElement,model:Proposal){flushSync(()=>root(host).render(<ProposalReview model={model}/>));host.dataset.renderer="react";},
 overview(host:HTMLElement,model:Overview|null){if(!model){clear(host);return;}flushSync(()=>root(host).render(<OverviewCards model={model}/>));host.dataset.renderer="react";},
 agenda(grid:HTMLElement,list:HTMLElement,model:Agenda,filter:AgendaFilter){flushSync(()=>{root(grid).render(<Timeline model={model} filter={filter}/>);root(list).render(<AgendaList model={model} filter={filter}/>);});grid.dataset.renderer="react";list.dataset.renderer="react";},
 table(host:HTMLElement,rows:readonly (readonly (string|number)[])[]){if(!rows.length){clear(host);return;}flushSync(()=>root(host).render(<>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</>));host.dataset.renderer="react";},
 names(host:HTMLElement,rows:readonly Readonly<{id:string;name:string}>[]){if(!rows.length){clear(host);return;}flushSync(()=>root(host).render(<>{rows.map(row=><li key={row.id}>{row.name}</li>)}</>));host.dataset.renderer="react";},
 clear
});
window.VahedchiTypedViews=bridge;
