const {exportStudentFiles}=require("../src/export-files");
function fileTests(exportStudentFiles){
 const model={term:"ترم نمونه",status:"پیش‌نویس",start:480,end:1110,days:["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"].map((label,i)=>({label,lanes:1,classes:i?[]:[{course:"=SUM(1,2) <درس>",instructor:"استاد نمونه",group:"1",groupProvisional:true,start:"08:00",end:"10:30",theoryCredits:3,practicalCredits:0,room:"",segments:[["08:00","10:30"]],aliases:[],provisional:true,lane:0,clusterLanes:1,offset:0,duration:150,privateScore:"NEVER_EXPORT"}]}))};
 const f=exportStudentFiles(model),parts=f.workbookParts(),sheet=parts.get("xl/worksheets/sheet2.xml"),svg=f.svg(),bytes=f.xlsx(),dv=new DataView(bytes.buffer);let n=0;
 const t=(l,v)=>{if(!v)throw Error(l);n++};
 t("workbook parts",parts.size===7);
 t("RTL frozen sheet",sheet.includes('rightToLeft="1"')&&sheet.includes('state="frozen"'));
 t("literal formula-like text",sheet.includes("=SUM(1,2)")&&sheet.includes('t="inlineStr"')&&!sheet.includes("<f>"));
 t("XML escaped",sheet.includes("&lt;درس&gt;")&&svg.includes("&lt;درس&gt;"));
 t("private fields excluded",![...parts.values(),svg].some(x=>x.includes("NEVER_EXPORT")));
 t("seven days",model.days.every(d=>svg.includes(d.label)));
 t("student and status",svg.includes("استاد نمونه")&&svg.includes("پیش‌نویس"));
 t("local ZIP signature",dv.getUint32(0,true)===0x04034b50);
 const end=bytes.length-22;t("ZIP end and count",dv.getUint32(end,true)===0x06054b50&&dv.getUint16(end+10,true)===parts.size);
 const central=dv.getUint32(end+16,true);t("central directory",dv.getUint32(central,true)===0x02014b50&&central+dv.getUint32(end+12,true)===end);
 let offset=0,localCount=0;while(offset<central){if(dv.getUint32(offset,true)!==0x04034b50)throw Error("local entry");const size=dv.getUint32(offset+18,true),name=dv.getUint16(offset+26,true),extra=dv.getUint16(offset+28,true);const start=offset+30+name+extra;let crc=0xffffffff;for(let i=start;i<start+size;i++){crc^=bytes[i];for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}if(((crc^0xffffffff)>>>0)!==dv.getUint32(offset+14,true))throw Error("CRC mismatch");offset=start+size;localCount++;}
 t("all local parts and CRC",offset===central&&localCount===parts.size);
 const wide=JSON.parse(JSON.stringify(model));wide.days[0].lanes=110;
 let refused=false;try{exportStudentFiles(wide).svg()}catch(e){refused=e.message==="تصویر برنامه بیش از حد عریض است؛ خروجی اکسل یا HTML را دریافت کنید."}t("oversize SVG explains safe fallback",refused);
 t("oversize SVG still permits complete workbook",exportStudentFiles(wide).xlsx()[0]===80);
 return n;
}
console.log(fileTests(exportStudentFiles)+" export checks passed");
