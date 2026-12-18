"use strict";
// Scoped-only printable workbook. Reuse the established safe workbook's package/metadata;
// replace its printable sheet, styles and defined names, then write a bounded STORE ZIP.
const {createScheduleWorkbook}=require("./export-files");
const XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',NS="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const x=v=>[...String(v??"")].filter(c=>{const n=c.codePointAt(0);return n===9||n===10||n===13||n>=32&&n<=0xd7ff||n>=0xe000&&n<=0xfffd||n>=0x10000&&n<=0x10ffff}).join("").replace(/_x([0-9a-f]{4})_/gi,"_x005F_x$1_").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function zip(parts,{maxEntryBytes=4_000_000,maxTotalBytes=16_000_000,maxEntries=32}={}){
 if(!(parts instanceof Map)||parts.size<1||parts.size>maxEntries)throw Error("Invalid ZIP entries");
 const local=[],central=[];let offset=0,size=0;
 for(const [name,value] of parts){
  if(!/^[A-Za-z0-9_./\[\]-]+$/.test(name)||name.startsWith("/")||name.split("/").includes(".."))throw Error("Invalid workbook part");
  const file=Buffer.from(name),data=Buffer.isBuffer(value)?value:Buffer.from(value);if(file.length>255||data.length>maxEntryBytes||offset+30+file.length+data.length>maxTotalBytes)throw Error("ZIP exceeds size bound");
  let crc=0xffffffff;for(const b of data)crc=crcTable[(crc^b)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
  const h=Buffer.alloc(30+file.length);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(file.length,26);file.copy(h,30);local.push(h,data);
  const c=Buffer.alloc(46+file.length);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(file.length,28);c.writeUInt32LE(offset,42);file.copy(c,46);central.push(c);size+=c.length;offset+=h.length+data.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(parts.size,8);end.writeUInt16LE(parts.size,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,...central,end]);
}
const W=[5,24,21,21,9,10,11,8,8,12,12,12,10,11,20];
const cell=(v,r,c,style)=>{const a=String.fromCharCode(65+c)+r;if(String(v??"").length>32000)throw Error("Cell exceeds editable text limit");return typeof v==="number"&&Number.isFinite(v)?'<c r="'+a+'" s="'+style+'"><v>'+v+'</v></c>':'<c r="'+a+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+x(v)+'</t></is></c>';};
// Keep numbers in chronological order inside RTL sheets without editing cell text.
// Zero-based columns: education exam date/time and class time, student start/end and segments.
const educationTimes=[11,12,14],studentTimes=[5,6,10];
const row=(values,n,style,height,timeColumns=[])=>'<row r="'+n+'" ht="'+height+'" customHeight="1">'+values.map((v,i)=>cell(v,n,i,timeColumns.includes(i)?(style===3?6:7):style)).join("")+'</row>';
const full=(v,n,style,height)=>row([v,...Array(14).fill("")],n,style,height);
function height(values,widths=W){
 let lines=1;for(let i=0;i<values.length;i++){const perLine=Math.max(3,Math.floor(widths[i]*.80));const n=String(values[i]??"").split(/\r?\n/).reduce((a,b)=>a+Math.max(1,Math.ceil([...b].length/perLine)),0);lines=Math.max(lines,n);}
 const h=lines*15+10;if(h>400)throw Error("Text requires an alternate detailed report; no clipped print row");return Math.max(30,h);
}
// Keep each continuation adjacent and independently identifiable across page breaks.
// Count Unicode grapheme boundaries so Persian marks stay with their base letters.
const segmenter=new Intl.Segmenter("fa",{granularity:"grapheme"});
function printableChunks(value,width){
 if(typeof value!=="string"||!value)return [value];
 const perLine=Math.max(3,Math.floor(width*.80)),out=[];
 let chunk="",lines=1,column=0;
 for(const {segment} of segmenter.segment(value)){
  const newline=/[\r\n]/.test(segment),size=[...segment].length;
  if(newline||column+size>perLine){
   if(lines===26){out.push(chunk);chunk="";lines=newline?2:1;}else lines++;
   column=0;
  }
  chunk+=segment;
  if(!newline)column+=size;
 }
 if(chunk)out.push(chunk);
 return out;
}
function styles(){
 const font=(size,bold,color)=>'<font>'+(bold?'<b/>':'')+'<sz val="'+size+'"/><color rgb="'+color+'"/><name val="Tahoma"/></font>';
 const fill=c=>'<fill><patternFill patternType="solid"><fgColor rgb="'+c+'"/><bgColor indexed="64"/></patternFill></fill>';
 const edge=n=>'<'+n+' style="thin"><color rgb="FFD0D8DE"/></'+n+'>';
 const xf=(font,fill,border,align,order=2)=>'<xf numFmtId="0" fontId="'+font+'" fillId="'+fill+'" borderId="'+border+'" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="'+align+'" vertical="center" wrapText="1" readingOrder="'+order+'"/></xf>';
 return XML+'<styleSheet xmlns="'+NS+'"><fonts count="3">'+font(11,false,"FF172E42")+font(11,true,"FFFFFFFF")+font(18,true,"FF0F1F5C")+'</fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fill("FF0F1F5C")+fill("FFEAF4F4")+fill("FFFFF8E8")+'</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>'+["left","right","top","bottom"].map(edge).join("")+'<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8">'+xf(0,0,0,"right")+xf(1,2,1,"center")+xf(2,0,0,"center")+xf(0,3,1,"right")+xf(0,0,1,"right")+xf(0,4,1,"right")+xf(0,3,1,"center",1)+xf(0,0,1,"center",1)+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}
// Expose exactly one worksheet, retaining its original physical part name.
function singleSheet(parts){
 const book=parts.get("xl/workbook.xml"),rels=parts.get("xl/_rels/workbook.xml.rels"),types=parts.get("[Content_Types].xml");
 if(!book.includes('<sheet name="مشخصات" sheetId="1" r:id="rId1"/>')||!parts.has("xl/worksheets/sheet1.xml"))throw Error("Unexpected workbook package");
 parts.delete("xl/worksheets/sheet1.xml");
 parts.set("xl/workbook.xml",book.replace('<sheet name="مشخصات" sheetId="1" r:id="rId1"/>',"").replace('sheetId="2"','sheetId="1"'));
 parts.set("xl/_rels/workbook.xml.rels",rels.replace(/<Relationship Id="rId1"[^>]*\/>/,""));
 parts.set("[Content_Types].xml",types.replace(/<Override PartName="\/xl\/worksheets\/sheet1\.xml"[^>]*\/>/,""));
 return parts;
}
// Append changes outside active rows, in the same printable worksheet.
function appendChanges(changes,start,cols,merged){
 const merges=[];let body="",n=start;
 if(!changes)return {body,merges,last:n};
 const width=cols.reduce((a,b)=>a+b,0),lastCol=String.fromCharCode(64+cols.length);
 const line=(v,style)=>{for(const chunk of printableChunks(v,width)){if(++n>3005)throw Error("Change appendix exceeds printable row limit");body+=merged(chunk,n,style,height([chunk],[width]));merges.push("A"+n+":"+lastCol+n);}};
 line("تغییرات نسبت به نسخه "+changes.baselineSeq+" — موارد حذف شده جزء برنامه فعال نیستند.",1);
 if(!changes.notices.length)line("بدون تغییر",3);
 for(const notice of changes.notices)line(notice.text,notice.type==="removed"?5:3);
 return {body,merges,last:n};
}
function scopedPrintWorkbook(meta,rows,widths,name,changes){
 if(!Array.isArray(rows)||rows.length<1||rows.length>3001||rows.some(r=>r.length!==15))throw Error("Invalid education rows");
 const m=new Map(meta);
 const info=[["نیمسال",m.get("نیمسال")],["رشته",m.get("رشته")],["مقطع",m.get("مقطع")],["گرایش",m.get("گرایش")],["کد رشته / گروه",m.get("کد رشته / گروه")],["مدیر گروه",m.get("مدیر گروه")]];
 const label=(a)=>a.map(([k,v])=>k+": "+(v||"—")).join("    |    ");
 const header=[rows[0].slice(),Array(15).fill("")];header[0][7]="ظرفیت";header[0][8]="";header[1][7]="درس اصلی";header[1][8]="درس معادل";
 const data=[];let previous=null;
 for(const source of rows.slice(1)){
  const r=source.slice();
  if(r[0]===previous)r[7]="";
  previous=r[0];
  const columns=r.map((value,i)=>printableChunks(value,W[i]));
  const count=Math.max(...columns.map(c=>c.length));
  if(data.length+count>3000)throw Error("Printable report exceeds row limit");
  for(let index=0;index<count;index++){
   const line=columns.map(c=>c[index]??"");
   if(index)line[0]="ادامه "+r[0];
   data.push(line);
  }
 }
 const summary=meta.map(([key,value])=>[key,key==="ردیف‌های اکسل"?data.length:value]);
 const parts=singleSheet(createScheduleWorkbook(summary,[rows[0],...data],widths,name).workbookParts());
 let body=full("واحدچی | گزارش برنامه درسی آموزش",1,2,38)+full(label(info.slice(0,1)),2,3,height([label(info.slice(0,1))],[W.reduce((a,b)=>a+b,0)]))+full(label(info.slice(1,4)),3,3,height([label(info.slice(1,4))],[W.reduce((a,b)=>a+b,0)]))+full(label(info.slice(4)),4,3,height([label(info.slice(4))],[W.reduce((a,b)=>a+b,0)]))+full("پیش‌نویس؛ نیازمند تأیید | نسخه "+(m.get("نسخه")||"—")+" | ظرفیت هر گروه فقط یک بار درج شده است؛ خانه خالی نامشخص یا تکراری است.",5,5,34)+row(header[0],6,1,44)+row(header[1],7,1,44);
 data.forEach((r,i)=>body+=row(r,i+8,4,height(r),educationTimes));
 const appendix=appendChanges(changes,7+data.length,W,full),last=appendix.last+1;body+=appendix.body;
 body+=full("نام و امضای مدیر گروه:  ....................................      بررسی و تأیید آموزش:  ....................................",last,3,38);
 // Preserve administrative review below the official print area on the same sheet.
 const reviewStart=last+2;body+=full("کنترل تکمیل اطلاعات و مشخصات گزارش",reviewStart,1,28);
 const review=summary.map(([key,value])=>key+": "+(value??"—"));
 review.forEach((value,i)=>{body+=full(value,reviewStart+1+i,3,height([value],[W.reduce((a,b)=>a+b,0)]));});
 const reviewLast=reviewStart+review.length;
 const merges=[...appendix.merges,...Array.from({length:review.length+1},(_,i)=>"A"+(reviewStart+i)+":O"+(reviewStart+i)),"A1:O1","A2:O2","A3:O3","A4:O4","A5:O5","H6:I6","A"+last+":O"+last,...Array.from({length:15},(_,i)=>i).filter(i=>i!==7&&i!==8).map(i=>String.fromCharCode(65+i)+"6:"+String.fromCharCode(65+i)+"7")];
 parts.set("xl/worksheets/sheet2.xml",XML+'<worksheet xmlns="'+NS+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:O'+reviewLast+'"/><sheetViews><sheetView workbookViewId="0" rightToLeft="1" showGridLines="0"><pane ySplit="7" topLeftCell="A8" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="30"/><cols>'+W.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols><sheetData>'+body+'</sheetData><mergeCells count="'+merges.length+'">'+merges.map(m=>'<mergeCell ref="'+m+'"/>').join("")+'</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.22" right="0.22" top="0.35" bottom="0.35" header="0.12" footer="0.12"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;Lصفحه &amp;P از &amp;N&amp;Rواحدچی — پیش‌نویس</oddFooter></headerFooter></worksheet>');
 parts.set("xl/styles.xml",styles());
 const quoted="'"+String(name).replace(/'/g,"''")+"'";
 parts.set("xl/workbook.xml",parts.get("xl/workbook.xml").replace("</sheets>","</sheets><definedNames><definedName name=\"_xlnm.Print_Area\" localSheetId=\"0\">"+x(quoted+"!$A$1:$O$"+last)+"</definedName><definedName name=\"_xlnm.Print_Titles\" localSheetId=\"0\">"+x(quoted+"!$1:$7")+"</definedName></definedNames>"));
 return {workbookParts:()=>new Map(parts),xlsx:()=>zip(parts)};
}
// Student workbook is a readable, editable, day-grouped table.
function scopedStudentWorkbook(meta,rows,widths,name,changes){
 if(!Array.isArray(rows)||rows.length<1||rows.length>3001||rows.some(r=>r.length!==13))throw Error("Invalid student rows");
 const cols=[12,25,22,10,12,10,10,9,9,14,24,28,15],m=new Map(meta);
 const merged=(v,n,style,h)=>row([v,...Array(12).fill("")],n,style,h);
 const scopeLabel="رشته / مقطع / گرایش: "+(m.get("رشته / مقطع / گرایش")||"نامشخص");
 let body=merged("واحدچی | برنامه هفتگی دروس",1,2,38)+merged("ترم: "+(m.get("ترم")||"—"),2,3,height([m.get("ترم")],[cols.reduce((a,b)=>a+b,0)]))+merged(scopeLabel,3,3,height([scopeLabel],[cols.reduce((a,b)=>a+b,0)]))+merged("وضعیت: "+(m.get("وضعیت")||"—")+" | تعداد کلاس: "+(m.get("تعداد کلاس")??0),4,5,30)+row(rows[0],5,1,42);
 let number=5,day="",band=0;
 for(const source of rows.slice(1)){
  if(source[0]!==day){day=source[0];band=1-band;}
  const chunks=source.map((value,i)=>printableChunks(value,cols[i]));
  const count=Math.max(1,...chunks.map(c=>c.length));
  if(number+count>3005)throw Error("Student printable row limit");
  for(let i=0;i<count;i++){const line=chunks.map(c=>c[i]??"");if(i){line[0]=day;line[12]="ادامه ردیف "+(number-i+1)+(line[12]?" | "+line[12]:"");}body+=row(line,++number,band?3:4,height(line,cols),studentTimes);}
 }
 const last=number,appendix=appendChanges(changes,last,cols,merged),footer=appendix.last+1;body+=appendix.body+merged("",footer,0,52);
 const parts=singleSheet(createScheduleWorkbook(meta,rows,widths,name).workbookParts()),quoted="'"+String(name).replace(/'/g,"''")+"'";
 parts.set("xl/styles.xml",styles());
 parts.set("xl/worksheets/sheet2.xml",XML+'<worksheet xmlns="'+NS+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:M'+footer+'"/><sheetViews><sheetView workbookViewId="0" rightToLeft="1" showGridLines="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="30"/><cols>'+cols.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols><sheetData>'+body+'</sheetData><autoFilter ref="A5:M'+last+'"/><mergeCells count="'+(5+appendix.merges.length)+'">'+appendix.merges.map(m=>'<mergeCell ref="'+m+'"/>').join("")+'<mergeCell ref="A1:M1"/><mergeCell ref="A2:M2"/><mergeCell ref="A3:M3"/><mergeCell ref="A4:M4"/><mergeCell ref="A'+footer+':M'+footer+'"/></mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.22" right="0.22" top="0.35" bottom="0.35" header="0.12" footer="0.12"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;Lصفحه &amp;P از &amp;N&amp;Rواحدچی — پیش‌نویس</oddFooter></headerFooter></worksheet>');
 parts.set("xl/workbook.xml",parts.get("xl/workbook.xml").replace("</sheets>",'</sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'+x(quoted+"!$A$1:$M$"+footer)+'</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'+x(quoted+"!$1:$5")+'</definedName></definedNames>'));
 return {workbookParts:()=>new Map(parts),xlsx:()=>zip(parts)};
}
// Static local marks are rasterized in the isolated renderer, then embedded as
// ordinary PNG DrawingML parts for Excel/LibreOffice interoperability.
function brandWorkbook(source,audience,marks){
 const student=audience==="student";
 if(!student&&audience!=="education"||!Array.isArray(marks)||marks.length!==(student?7:1))throw Error("Invalid workbook branding");
 const parts=new Map(source),sheetPath="xl/worksheets/sheet2.xml",sheet=parts.get(sheetPath);
 if(typeof sheet!=="string"||sheet.includes("<drawing")||parts.has("xl/worksheets/_rels/sheet2.xml.rels"))throw Error("Invalid worksheet");
 const footer=student?Number(sheet.match(/dimension ref="A1:M(\d+)"/)?.[1])-1:0;
 if(student&&(!Number.isSafeInteger(footer)||footer<5||footer>3005))throw Error("Invalid student footer");
 const names=["واحدچی","aidarc","azad-university","science-research-branch","takin","takinpro","takintech"];
 const R="http://schemas.openxmlformats.org/officeDocument/2006/relationships",P="http://schemas.openxmlformats.org/package/2006/relationships",D="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",A="http://schemas.openxmlformats.org/drawingml/2006/main";
 const anchors=[],links=[];
 for(const [i,png] of marks.entries()){
  if(!Buffer.isBuffer(png)||png.length<33||png.length>512000||!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||png.readUInt32BE(16)<1||png.readUInt32BE(16)>192||png.readUInt32BE(20)<1||png.readUInt32BE(20)>192)throw Error("Invalid workbook mark");
  const id=i+1,c=i===0?(student?0:1):(i-1)*2,row=i===0?0:footer,cx=(i===0?44:66)*9525,cy=(i===0?44:44)*9525;
  parts.set("xl/media/mark-"+id+".png",png);
  links.push('<Relationship Id="rId'+id+'" Type="'+R+'/image" Target="../media/mark-'+id+'.png"/>');
  anchors.push('<xdr:oneCellAnchor><xdr:from><xdr:col>'+c+'</xdr:col><xdr:colOff>38100</xdr:colOff><xdr:row>'+row+'</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:ext cx="'+cx+'" cy="'+cy+'"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="'+id+'" name="'+x(names[i])+'"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId'+id+'"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>');
 }
 parts.set(sheetPath,sheet.replace("<worksheet xmlns=", '<worksheet xmlns:r="'+R+'" xmlns=').replace("</worksheet>",'<drawing r:id="rId1"/></worksheet>'));
 parts.set("xl/worksheets/_rels/sheet2.xml.rels",XML+'<Relationships xmlns="'+P+'"><Relationship Id="rId1" Type="'+R+'/drawing" Target="../drawings/drawing1.xml"/></Relationships>');
 parts.set("xl/drawings/drawing1.xml",XML+'<xdr:wsDr xmlns:xdr="'+D+'" xmlns:a="'+A+'" xmlns:r="'+R+'">'+anchors.join("")+'</xdr:wsDr>');
 parts.set("xl/drawings/_rels/drawing1.xml.rels",XML+'<Relationships xmlns="'+P+'">'+links.join("")+'</Relationships>');
 parts.set("[Content_Types].xml",parts.get("[Content_Types].xml").replace("</Types>",'<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'));
 return parts;
}
module.exports={scopedPrintWorkbook,scopedStudentWorkbook,brandWorkbook,zipScopedParts:zip};
