const {buildTheorySlots}=require("../src/slot-rules");
function slotTests(fn){let n=0;const t=(name,b)=>{if(!b)throw Error(name);n++};
 const three=fn({credits:3,end:"18:30",breakStart:"12:10",breakEnd:"12:40"});
 t("three exact",JSON.stringify(three.slots.map(s=>[s.start,s.end]))===JSON.stringify([["08:00","10:30"],["10:30","13:30"],["13:30","16:00"],["16:00","18:30"]]));
 t("three split",three.slots[1].segments.length===2&&!three.provisional);
 const two=fn({credits:2,draftEnd:"18:30"});t("two unknown not error",two.provisional&&two.slots.length===6&&two.missing.length===2);
 t("two fixed start",two.slots[1].start==="09:40"&&two.slots[2].start==="11:20");
 t("one grid",fn({credits:1,draftEnd:"18:30"}).slots[1].start==="08:50");
 t("no invented horizon",fn({credits:1}).slots.length===0);
 t("partial break blank",fn({credits:2,draftEnd:"18:30",breakStart:"12:10"}).provisional);
 t("explicit no break",!fn({credits:1,end:"18:00",noBreak:true}).provisional);
 t("separate end",fn({credits:2,end:"15:00",noBreak:true}).slots.at(-1).end==="14:40");
 return n;}
console.log(slotTests(buildTheorySlots)+" slot rule tests passed");
