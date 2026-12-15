/* Student-safe XLSX export. ZIP STORE algorithm adapted from DarsChin (MIT); see docs/REFERENCE_REUSE.md. */
const escapeExportXml=v=>[...String(v??"")].filter(ch=>{const n=ch.codePointAt(0);return n===9||n===10||n===13||n>=32&&n<=0xd7ff||n>=0xe000&&n<=0xfffd||n>=0x10000&&n<=0x10ffff}).join("").slice(0,32000).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
function createScheduleWorkbook(metadataRows,rows,widths,sheetName,options={}){
 const print=options.educationPrint===true;
 if(print&&(widths.length!==15||rows.some(r=>r.length!==15)||rows.length<1))throw Error("Invalid 15-column education workbook");
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main",rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships",pkg="http://schemas.openxmlformats.org/package/2006/relationships";
 const escape=escapeExportXml;
 const str=v=>escape(String(v??"").replace(/_x([0-9a-f]{4})_/gi,"_x005F_x$1_"));
 function sheet(data,widths,education=false){
  const headerRows=education?2:1;
  if(education){
   const first=data[0].slice(),second=Array(15).fill("");
   first[7]="ظرفیت";first[8]="";second[7]="ظرفیت درس اصلی";second[8]="ظرفیت درس معادل";
   data=[first,second,...data.slice(1)];
  }
  const height=r=>Math.min(409,Math.max(18,Math.max(...r.map((v,j)=>String(v??"").split(/\r?\n/).reduce((n,line)=>n+Math.max(1,Math.ceil([...line].length/Math.max(4,widths[j]*0.85))),0)))*15+5));
  const body=data.map((r,i)=>{
   const rowStyle=education?' ht="'+(i<headerRows?32:height(r))+'" customHeight="1"':'';
   return '<row r="'+(i+1)+'"'+rowStyle+'>'+r.map((v,j)=>{
    const a=String.fromCharCode(65+j)+(i+1),style=i<headerRows?' s="1"':education?' s="2"':'';
    return typeof v==="number"&&Number.isFinite(v)?'<c r="'+a+'"'+style+'><v>'+v+'</v></c>':'<c r="'+a+'"'+style+' t="inlineStr"><is><t xml:space="preserve">'+str(v)+'</t></is></c>';
   }).join("")+'</row>';
  }).join("");
  const merges=education?'<mergeCells count="14">'+[..."ABCDEFGJKLMNO"].map(c=>'<mergeCell ref="'+c+'1:'+c+'2"/>').join("")+'<mergeCell ref="H1:I1"/></mergeCells>':'';
  const page=education?'<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;C&amp;P / &amp;N</oddFooter></headerFooter>':'';
  const filter=education?'':'<autoFilter ref="A1:'+String.fromCharCode(64+widths.length)+data.length+'"/>';
  return xml+'<worksheet xmlns="'+ns+'">'+(education?'<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>':'')+'<sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="'+headerRows+'" topLeftCell="A'+(headerRows+1)+'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols><sheetData>'+body+'</sheetData>'+filter+merges+page+'</worksheet>';
 }
 const printNames=print?'<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="1">'+escape("'"+sheetName.replace(/'/g,"''")+"'!$1:$2")+'</definedName><definedName name="_xlnm.Print_Area" localSheetId="1">'+escape("'"+sheetName.replace(/'/g,"''")+"'!$A$1:$O$"+(rows.length+1))+'</definedName></definedNames>':'';
 function workbookParts(){return new Map([
 ["[Content_Types].xml",xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
 ["_rels/.rels",xml+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
 ["xl/workbook.xml",xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets><sheet name="مشخصات" sheetId="1" r:id="rId1"/><sheet name="'+escape(sheetName)+'" sheetId="2" r:id="rId2"/></sheets>'+printNames+'</workbook>'],
 ["xl/_rels/workbook.xml.rels",xml+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'],
 ["xl/styles.xml",xml+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2458A6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+(print?3:2)+'"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center" horizontal="center"/></xf>'+(print?'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>':'')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
 ["xl/worksheets/sheet1.xml",sheet(metadataRows,[25,70])],
 ["xl/worksheets/sheet2.xml",sheet(rows,widths,print)]
 ]);}
 function utf8(s){const a=[];for(const ch of s){let c=ch.codePointAt(0);if(c>=0xd800&&c<=0xdfff)c=0xfffd;if(c<128)a.push(c);else if(c<2048)a.push(192|(c>>6),128|(c&63));else if(c<65536)a.push(224|(c>>12),128|((c>>6)&63),128|(c&63));else a.push(240|(c>>18),128|((c>>12)&63),128|((c>>6)&63),128|(c&63));}return Uint8Array.from(a);}
 function crc32(data){let crc=0xffffffff;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
 function zip(parts){
  const chunks=[],central=[];let offset=0,centralSize=0;
  if(parts.size<1||parts.size>32)throw Error("تعداد اجزای فایل نامعتبر است.");
  for(const [name,text] of parts){
   if(!/^[A-Za-z0-9_.\/\[\]-]+$/.test(name)||name.startsWith("/")||name.split("/").includes(".."))throw Error("مسیر نامعتبر");
   const filename=utf8(name),data=utf8(text),crc=crc32(data);
   if(data.length>4_000_000||offset+data.length>16_000_000)throw Error("حجم فایل بیش از حد مجاز است.");
   const local=new Uint8Array(30+filename.length),l=new DataView(local.buffer);
   l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,filename.length,true);local.set(filename,30);chunks.push(local,data);
   const entry=new Uint8Array(46+filename.length),v=new DataView(entry.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(14,33,true);v.setUint32(16,crc,true);v.setUint32(20,data.length,true);v.setUint32(24,data.length,true);v.setUint16(28,filename.length,true);v.setUint32(42,offset,true);entry.set(filename,46);central.push(entry);centralSize+=entry.length;offset+=local.length+data.length;
  }
  const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,parts.size,true);e.setUint16(10,parts.size,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);const out=new Uint8Array(offset+centralSize+22);let cursor=0;for(const chunk of [...chunks,...central,end]){out.set(chunk,cursor);cursor+=chunk.length;}return out;
 }
 return {xlsx:()=>zip(workbookParts()),workbookParts};
}
function exportStudentFiles(model){
 const escape=escapeExportXml;
 if(!Array.isArray(model?.days)||model.days.length!==7||!Number.isInteger(model.start)||!Number.isInteger(model.end)||model.end<=model.start||model.end-model.start>1440)throw Error("مدل برنامه نامعتبر است.");
 const flat=model.days.flatMap(d=>d.classes.map(c=>({d:d.label,c})));if(flat.length>3000)throw Error("تعداد کلاس‌های خروجی بیش از حد مجاز است.");
 const rows=[["روز","درس","استاد","شماره گروه","وضعیت شماره گروه","شروع","پایان","واحد نظری","واحد عملی","محل","بخش‌های تدریس","نام و ورودی جایگزین","وضعیت"],...flat.map(({d,c})=>[d,c.course,c.instructor,c.group,c.groupProvisional?"پیشنهادی":"",c.start,c.end,c.theoryCredits,c.practicalCredits,c.room,c.segments.map(s=>s.join("–")).join(" / "),c.aliases.map(a=>[a.name,a.curriculum,a.entryFrom&&"از "+a.entryFrom,a.entryThrough&&"تا "+a.entryThrough].filter(Boolean).join("، ")).join(" / "),c.provisional?"پیش‌نویس / موقت":"تأییدشده"])];
 const workbook=createScheduleWorkbook([["واحدچی","برنامه هفتگی دروس"],["ترم",model.term],["وضعیت",model.status],["تعداد کلاس",flat.length],["توضیح","فقط اطلاعات قابل انتشار دانشجویی؛ بدون امتیاز ارزیابی"]],rows,[18,36,32,14,20,13,13,13,13,24,36,54,24],"کلاس‌ها");
 function svg(){
  const scale=3.2,laneWidth=230,axis=76,margin=24,top=128,span=model.end-model.start,days=model.days,widths=days.map(d=>Math.max(1,d.lanes)*laneWidth);
  const W=2*margin+axis+widths.reduce((a,b)=>a+b,0),H=top+span*scale+48;
  if(!Number.isFinite(W)||W>24000||H>6000)throw Error("تصویر برنامه بیش از حد عریض است؛ خروجی اکسل یا HTML را دریافت کنید.");
  const fa=v=>String(v).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[+d]),fmt=n=>fa(String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0"));
  const text=(x,y,v,size=15,weight=400,fill="#183553",dir="rtl")=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" direction="'+dir+'" unicode-bidi="plaintext" font-size="'+size+'" font-weight="'+weight+'" fill="'+fill+'">'+escape(v)+'</text>';
  let s='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" xml:lang="fa"><title>'+escape("واحدچی – "+model.term)+'</title><rect width="100%" height="100%" fill="#f3f6fb"/><g font-family="Tahoma, Arial, sans-serif">'+text(W/2,36,"واحدچی | برنامه هفتگی دروس",26,700)+text(W/2,66,model.term+" · "+model.status,17,400,"#52657d");
  const right=W-margin-axis;
  for(let t=model.start;t<=model.end;t+=50){const y=top+(t-model.start)*scale;s+='<line x1="'+margin+'" y1="'+y+'" x2="'+right+'" y2="'+y+'" stroke="#dbe4f1" stroke-dasharray="4 5"/>'+text(right+axis/2,y+5,fmt(t),13,400,"#52657d","ltr");}
  let xRight=right;
  for(let i=0;i<days.length;i++){const d=days[i],dw=widths[i],x=xRight-dw;s+='<rect x="'+(x+2)+'" y="83" width="'+(dw-4)+'" height="37" rx="8" fill="#dce8f9"/>'+text(x+dw/2,107,d.label,17,700)+'<line x1="'+x+'" x2="'+x+'" y1="'+top+'" y2="'+(H-38)+'" stroke="#ccd9ea"/>';
   for(let j=0;j<d.classes.length;j++){const c=d.classes[j],lw=Math.min(2*laneWidth,dw/Math.max(1,c.clusterLanes||d.lanes)),bx=xRight-(c.lane+1)*lw+3,by=top+c.offset*scale+2,bw=lw-6,bh=c.duration*scale-4;if(![bx,by,bw,bh].every(Number.isFinite)||bw<=0||bh<=0)throw Error("چیدمان نامعتبر");
    const clip="c"+i+"_"+j,limit=Math.floor(bw/8),wrap=v=>{const a=String(v??"").split(/\s+/),lines=[];let l="";for(const word of a){if(l&&[...l+" "+word].length>limit){lines.push(l);l=word;}else l+=(l?" ":"")+word;}if(l)lines.push(l);return lines;};
    const lines=[{v:fa(c.start)+" – "+fa(c.end),size:13,weight:400,dir:"ltr"},...wrap(c.course).map(v=>({v,size:16,weight:700})),...wrap(c.instructor+(c.group?" · گروه "+fa(c.group)+(c.groupProvisional?" (پیشنهادی)":""):"")).map(v=>({v,size:14,weight:400})),...wrap(c.room).map(v=>({v,size:12,weight:400})),...wrap(c.aliases.map(a=>[a.name,a.curriculum,a.entryFrom&&"از "+a.entryFrom,a.entryThrough&&"تا "+a.entryThrough].filter(Boolean).join("، ")).join(" / ")).map(v=>({v,size:12,weight:400}))];
    if(c.segments.length>1)lines.push({v:"بخش‌ها: "+c.segments.map(a=>a.map(fa).join("–")).join(" / "),size:12,weight:400});
    if(lines.length*20+10>bh)throw Error("متن یک کلاس در تصویر جا نمی‌شود؛ خروجی اکسل یا HTML را دریافت کنید.");
    s+='<defs><clipPath id="'+clip+'"><rect x="'+bx+'" y="'+by+'" width="'+bw+'" height="'+bh+'" rx="7"/></clipPath></defs><rect x="'+bx+'" y="'+by+'" width="'+bw+'" height="'+bh+'" rx="7" fill="'+(c.provisional?"#fff1d8":"#e6f0ff")+'" stroke="'+(c.provisional?"#c5a15e":"#94b4df")+'"'+(c.provisional?' stroke-dasharray="5 3"':"")+'/><g clip-path="url(#'+clip+')">'+lines.map((l,k)=>text(bx+bw/2,by+19+k*20,l.v,l.size,l.weight,"#183553",l.dir)).join("")+'</g>';
   }xRight=x;
  }
  return s+"</g></svg>";
 }
 return {...workbook,svg};
}
if(typeof module!=="undefined"&&module.exports)module.exports={exportStudentFiles,createScheduleWorkbook};
