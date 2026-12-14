/* Optional per-credit rules; incomplete rules are explicitly provisional. */
function buildTheorySlots({credits,start="08:00",end=null,breakStart=null,breakEnd=null,noBreak=false,draftEnd=null,minutesPerCredit=50}){
 const minute=t=>{if(typeof t!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))throw Error("ساعت نامعتبر");return +t.slice(0,2)*60 + +t.slice(3)};
 const fmt=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
 const blank=x=>x==null||x==="";if(!Number.isSafeInteger(credits)||credits<1||!Number.isSafeInteger(minutesPerCredit)||minutesPerCredit<1)throw Error("واحد نامعتبر");
 const first=minute(start),last=blank(end)?(blank(draftEnd)?null:minute(draftEnd)):minute(end);
 const completeBreak=!blank(breakStart)&&!blank(breakEnd);
 if(noBreak&&(!blank(breakStart)||!blank(breakEnd)))throw Error("وقفه و بدون وقفه هم‌زمان");
 const a=completeBreak?minute(breakStart):null,b=completeBreak?minute(breakEnd):null;
 if(completeBreak&&(a<first||b<=a))throw Error("وقفه نامعتبر");
 if(last!==null&&last<=first)throw Error("پایان روز نامعتبر");
 const missing=[...(blank(end)?["پایان مجاز"]:[]),...(!noBreak&&!completeBreak?["وقفه نماز و ناهار"]:[])];
 if(last===null)return {slots:[],missing,provisional:true};
 const slots=[];let cursor=first;
 while(cursor<last){
   if(completeBreak&&cursor>=a&&cursor<b)cursor=b;
   const begin=cursor;let remaining=credits*minutesPerCredit,segments=[];
   if(completeBreak&&cursor<a&&cursor+remaining>a){segments.push([fmt(cursor),fmt(a)]);remaining-=a-cursor;cursor=b;}
   if(cursor+remaining>last)break;
   segments.push([fmt(cursor),fmt(cursor+remaining)]);cursor+=remaining;
   slots.push({id:"T"+credits+"_"+fmt(begin).replace(":",""),theoryCredits:credits,practicalCredits:0,start:fmt(begin),end:fmt(cursor),segments,provisional:missing.length>0,missingRules:missing});
 }
 return {slots,missing,provisional:missing.length>0};
}
if(typeof module!=="undefined"&&module.exports)module.exports={buildTheorySlots};
