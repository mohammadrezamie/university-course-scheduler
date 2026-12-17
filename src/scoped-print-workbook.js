"use strict";
// Scoped-only single-sheet printable workbook. Reuse the safe OOXML package,
// retain review metadata below the official print area and write a bounded STORE ZIP.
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
const row=(values,n,style,height)=>'<row r="'+n+'" ht="'+height+'" customHeight="1">'+values.map((v,i)=>cell(v,n,i,style)).join("")+'</row>';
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
 const xf=(font,fill,border,align)=>'<xf numFmtId="0" fontId="'+font+'" fillId="'+fill+'" borderId="'+border+'" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="'+align+'" vertical="center" wrapText="1" readingOrder="2"/></xf>';
 return XML+'<styleSheet xmlns="'+NS+'"><fonts count="3">'+font(11,false,"FF172E42")+font(11,true,"FFFFFFFF")+font(18,true,"FF0F1F5C")+'</fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fill("FF0F1F5C")+fill("FFEAF4F4")+fill("FFFFF8E8")+'</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>'+["left","right","top","bottom"].map(edge).join("")+'<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">'+xf(0,0,0,"right")+xf(1,2,1,"center")+xf(2,0,0,"center")+xf(0,3,1,"right")+xf(0,0,1,"right")+xf(0,4,1,"right")+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}
function scopedPrintWorkbook(meta,rows,widths,name){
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
 const parts=createScheduleWorkbook(summary,[rows[0],...data],widths,name).workbookParts();
 const last=8+data.length;let body=full("واحدچی | گزارش برنامه درسی آموزش",1,2,38)+full(label(info.slice(0,1)),2,3,height([label(info.slice(0,1))],[W.reduce((a,b)=>a+b,0)]))+full(label(info.slice(1,4)),3,3,height([label(info.slice(1,4))],[W.reduce((a,b)=>a+b,0)]))+full(label(info.slice(4)),4,3,height([label(info.slice(4))],[W.reduce((a,b)=>a+b,0)]))+full("پیش‌نویس؛ نیازمند تأیید | نسخه "+(m.get("نسخه")||"—")+" | ظرفیت هر گروه فقط یک بار درج شده است؛ خانه خالی نامشخص یا تکراری است.",5,5,34)+row(header[0],6,1,44)+row(header[1],7,1,28);
 data.forEach((r,i)=>body+=row(r,i+8,4,height(r)));
 body+=full("نام و امضای مدیر گروه:  ....................................      بررسی و تأیید آموزش:  ....................................",last,3,38);
 // Keep the editable review metadata in this same worksheet, outside the official print area.
 const reviewTitle=last+2;
 body+=full("بازبینی و مشخصات تکمیلی (خارج از محدوده چاپ رسمی)",reviewTitle,1,32);
 summary.forEach(([key,value],i)=>{const label=String(key)+": "+String(value??"");body+=full(label,reviewTitle+i+1,3,height([label],[W.reduce((a,b)=>a+b,0)]));});
 const sheetLast=reviewTitle+summary.length;
 const merges=["A"+reviewTitle+":O"+reviewTitle,...summary.map((_,i)=>"A"+(reviewTitle+i+1)+":O"+(reviewTitle+i+1)),"A1:O1","A2:O2","A3:O3","A4:O4","A5:O5","H6:I6","A"+last+":O"+last,...Array.from({length:15},(_,i)=>i).filter(i=>i!==7&&i!==8).map(i=>String.fromCharCode(65+i)+"6:"+String.fromCharCode(65+i)+"7")];
 parts.set("xl/worksheets/sheet2.xml",XML+'<worksheet xmlns="'+NS+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:O'+sheetLast+'"/><sheetViews><sheetView workbookViewId="0" rightToLeft="1" showGridLines="0"><pane ySplit="7" topLeftCell="A8" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="30"/><cols>'+W.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols><sheetData>'+body+'</sheetData><mergeCells count="'+merges.length+'">'+merges.map(m=>'<mergeCell ref="'+m+'"/>').join("")+'</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.22" right="0.22" top="0.35" bottom="0.35" header="0.12" footer="0.12"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;Lصفحه &amp;P از &amp;N&amp;Rواحدچی — پیش‌نویس</oddFooter></headerFooter></worksheet>');
 parts.set("xl/styles.xml",styles());
 const quoted="'"+String(name).replace(/'/g,"''")+"'";
 // The surviving worksheet keeps its established part path; workbook indices are zero-based.
 parts.delete("xl/worksheets/sheet1.xml");
 parts.set("[Content_Types].xml",parts.get("[Content_Types].xml").replace(/<Override PartName="\/xl\/worksheets\/sheet1\.xml"[^>]*\/>/,""));
 parts.set("xl/_rels/workbook.xml.rels",parts.get("xl/_rels/workbook.xml.rels").replace(/<Relationship Id="rId1"[^>]*\/>/,""));
 parts.set("xl/workbook.xml",parts.get("xl/workbook.xml").replace(/<sheet name="مشخصات" sheetId="1" r:id="rId1"\/>/,"").replace('sheetId="2"','sheetId="1"').replace("</sheets>","</sheets><definedNames><definedName name=\"_xlnm.Print_Area\" localSheetId=\"0\">"+x(quoted+"!$A$1:$O$"+last)+"</definedName><definedName name=\"_xlnm.Print_Titles\" localSheetId=\"0\">"+x(quoted+"!$1:$7")+"</definedName></definedNames>"));
 return {workbookParts:()=>new Map(parts),xlsx:()=>zip(parts)};
}
// Enhance only the authenticated student workbook, without changing the
// portable legacy export or the student-safe row projection.
function scopedStudentWorkbook(workbook,model){
 const parts=workbook.workbookParts(),days=model.days.flatMap((d,i)=>d.classes.map(()=>i));
 let seen=0;
 const name="xl/worksheets/sheet2.xml";
 let sheet=parts.get(name).replace(/<row r="(\d+)">([\s\S]*?)<\/row>/g,(all,n,cells)=>{
  if(n==="1")return '<row r="1" ht="32" customHeight="1">'+cells+'</row>';
  if(Number(n)!==seen+2||seen>=days.length)throw Error("Invalid student workbook rows");
  const style=days[seen++]%2===0?3:4;
  return '<row r="'+n+'">'+cells.replace(/<c r="([A-M]\d+)"/g,'<c r="$1" s="'+style+'"')+'</row>';
 });
 if(seen!==days.length)throw Error("Incomplete student workbook");
 sheet=sheet.replace('<sheetViews>','<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews>')
 .replace('rightToLeft="1"','rightToLeft="1" showGridLines="0"')
 .replace('</sheetViews>','</sheetViews><sheetFormatPr defaultRowHeight="25"/>')
 .replace('</worksheet>','<printOptions horizontalCentered="1"/><pageMargins left="0.22" right="0.22" top="0.35" bottom="0.35" header="0.12" footer="0.12"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;Lصفحه &amp;P از &amp;N&amp;Rواحدچی — برنامه دانشجویان</oddFooter></headerFooter></worksheet>');
 parts.set(name,sheet);
 const metaName="xl/worksheets/sheet1.xml";
 parts.set(metaName,parts.get(metaName).replace('</sheetData>',row(["رشته / مقطع / گرایش",model.scope||""],6,3,height(["رشته / مقطع / گرایش",model.scope||""],[25,70]))+'</sheetData>').replace('A1:B5','A1:B6'));
 parts.set("xl/styles.xml",styles());
 const sheetRef=x("'کلاس‌ها'!");
 parts.set("xl/workbook.xml",parts.get("xl/workbook.xml").replace("</sheets>","</sheets><definedNames><definedName name=\"_xlnm.Print_Area\" localSheetId=\"1\">"+sheetRef+"$A$1:$M$"+(days.length+1)+"</definedName><definedName name=\"_xlnm.Print_Titles\" localSheetId=\"1\">"+sheetRef+"$1:$1</definedName></definedNames>"));
 return {...workbook,workbookParts:()=>new Map(parts),xlsx:()=>zip(parts)};
}
// Real PNG drawings in the official worksheet, not text substitutes.
// Keep the original portable workbook model; decorate only scoped attachments.
const BRAND_NAMES=["vahedchi","aidarc","azad-university","science-research-branch","takin","takinpro","takintech"];
const REL="http://schemas.openxmlformats.org/officeDocument/2006/relationships",PKG="http://schemas.openxmlformats.org/package/2006/relationships";
function brandWorkbook(original,audience,marks){
 if(!["education","student"].includes(audience))throw Error("Invalid workbook audience");
 const names=BRAND_NAMES.slice(0,audience==="education"?1:7);
 if(!Array.isArray(marks)||marks.length!==names.length)throw Error("Incomplete workbook brand");
 const parts=new Map(original),sheetName="xl/worksheets/sheet2.xml";
 let sheet=parts.get(sheetName),book=parts.get("xl/workbook.xml");
 if(typeof sheet!=="string"||typeof book!=="string"||sheet.includes("<drawing"))throw Error("Invalid workbook for branding");
 let footer=0;
 if(audience==="education"){
  // Preserve all established official row numbers; reserve the final two columns of the title for the mark.
  sheet=sheet.replace('mergeCell ref="A1:O1"','mergeCell ref="A1:M1"').replace('<row r="1" ht="38"','<row r="1" ht="58"');
 }else{
  const area=book.match(/\$A\$1:\$M\$(\d+)/);
  if(!area)throw Error("Missing student print range");
  const oldLast=Number(area[1]);if(oldLast<1||oldLast>3001)throw Error("Invalid student print range");
  footer=oldLast+3;
  // Reuse already escaped metadata cells; the printed sheet must identify its
  // own term and scope even when the recipient never opens the metadata tab.
  const meta=parts.get("xl/worksheets/sheet1.xml");
  const value=n=>{
   const match=meta.match(new RegExp('<c r="B'+n+'"[^>]*><is><t xml:space="preserve">([^<]*)</t></is></c>'));
   if(!match)throw Error("Missing student print metadata");
   return match[1];
  };
  const printMeta="نیمسال: "+value(2)+" | "+value(6)+" | "+value(3);
  const metaHeight=Math.max(32,Math.min(400,Math.ceil([...printMeta].length/120)*16+14));
  const metaRow='<row r="2" ht="'+metaHeight+'" customHeight="1"><c r="A2" s="3" t="inlineStr"><is><t xml:space="preserve">'+printMeta+'</t></is></c></row>';
  sheet=sheet.replace(/<sheetData>([\s\S]*?)<\/sheetData>/,(_,body)=>{
   const moved=body.replace(/(<row r=")(\d+)"/g,(_,p,n)=>p+(Number(n)+2)+'"').replace(/(<c r="[A-M])(\d+)"/g,(_,p,n)=>p+(Number(n)+2)+'"');
   return '<sheetData>'+row(["واحدچی | برنامه هفتگی دروس",...Array(12).fill("")],1,2,58)+metaRow+moved+row(Array(13).fill(""),footer,0,65)+'</sheetData><mergeCells count="2"><mergeCell ref="A1:K1"/><mergeCell ref="A2:M2"/></mergeCells>';
  }).replace('ySplit="1" topLeftCell="A2"','ySplit="3" topLeftCell="A4"').replace(/<autoFilter ref="A1:M\d+"\/>/,'<autoFilter ref="A3:M'+(oldLast+2)+'"/>');
  // OOXML requires autoFilter before mergeCells.
  sheet=sheet.replace(/(<mergeCells[\s\S]*?<\/mergeCells>)(<autoFilter[^>]*\/>)/,'$2$1');
  book=book.replace(/\$A\$1:\$M\$\d+/,()=>'$A$1:$M$'+footer).replace('$1:$1',()=>'$1:$3');
  parts.set("xl/workbook.xml",book);
 }
 const anchors=[],links=[];
 const marker=(tag,n)=>'<xdr:'+tag+'><xdr:col>'+n.col+'</xdr:col><xdr:colOff>38100</xdr:colOff><xdr:row>'+n.row+'</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:'+tag+'>';
 for(const [i,name] of names.entries()){
  const m=marks[i],b=m?.bytes;
  if(m?.name!==name||!Buffer.isBuffer(b)||b.length<33||b.length>512000||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.toString("ascii",12,16)!=="IHDR")throw Error("Invalid brand PNG");
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20);if(w<1||h<1||w>192||h>192)throw Error("Invalid brand dimensions");
  const file="brand-"+name+".png",id="rId"+(i+1),at=i===0?{col:audience==="education"?13:11,row:0}:{col:(i-1)*2,row:footer-1};
  const width=i===0?54:90,hh=i===0?54:52,cx=width*9525,cy=hh*9525;
  parts.set("xl/media/"+file,b);
  links.push('<Relationship Id="'+id+'" Type="'+REL+'/image" Target="../media/'+file+'"/>');
  anchors.push('<xdr:oneCellAnchor>'+marker("from",at)+'<xdr:ext cx="'+cx+'" cy="'+cy+'"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="'+(i+1)+'" name="'+name+'" descr="'+name+'"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="'+id+'"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData fPrintsWithSheet="1"/></xdr:oneCellAnchor>');
 }
 parts.set("xl/drawings/drawing1.xml",XML+'<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="'+REL+'">'+anchors.join("")+'</xdr:wsDr>');
 parts.set("xl/drawings/_rels/drawing1.xml.rels",XML+'<Relationships xmlns="'+PKG+'">'+links.join("")+'</Relationships>');
 parts.set("xl/worksheets/_rels/sheet2.xml.rels",XML+'<Relationships xmlns="'+PKG+'"><Relationship Id="rId1" Type="'+REL+'/drawing" Target="../drawings/drawing1.xml"/></Relationships>');
 parts.set(sheetName,sheet.replace('</worksheet>','<drawing xmlns:r="'+REL+'" r:id="rId1"/></worksheet>'));
 parts.set("[Content_Types].xml",parts.get("[Content_Types].xml").replace('</Types>','<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'));
 return parts;
}
module.exports={scopedPrintWorkbook,scopedStudentWorkbook,zipScopedParts:zip,brandWorkbook,BRAND_NAMES};
