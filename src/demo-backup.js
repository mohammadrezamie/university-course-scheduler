/* Versioned synthetic backup envelope. Checksum detects accidental corruption, not authenticity. */
function createDemoBackupCodec({stableJson,restore}){
 const limit=12_000_000;
 function checksum(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(16).padStart(8,"0")}
 function encode(api){
  const payload=api.exportState(),json=stableJson(payload);if(json.length>limit)throw Error("حجم پشتیبان بیش از حد مجاز است.");
  return JSON.stringify({format:"vahedchin-synthetic",schemaVersion:Object.hasOwn(payload,"pendingEducation")?4:Object.hasOwn(payload,"educationHeaders")?3:Object.hasOwn(payload,"education")?2:1,checksum:checksum(json),payload});
 }
 function decode(raw){
  if(typeof raw!=="string"||raw.length>limit+1000)throw Error("حجم فایل پشتیبان نامعتبر است.");
  let b;try{b=JSON.parse(raw)}catch{throw Error("فایل پشتیبان JSON معتبر نیست.")}
  if(b?.format!=="vahedchin-synthetic")throw Error("فقط پشتیبان نسخه آزمایشی واحدچی پذیرفته می‌شود.");
  if(![1,2,3,4].includes(b.schemaVersion))throw Error("نسخه پشتیبان پشتیبانی نمی‌شود؛ فایل اصلی را نگه دارید.");
  if(!b.payload||checksum(stableJson(b.payload))!==b.checksum)throw Error("فایل پشتیبان ناقص یا تغییر یافته است.");
  if((b.schemaVersion===4)!==Object.hasOwn(b.payload,"pendingEducation")||(b.schemaVersion!==4&&((b.schemaVersion===3)!==Object.hasOwn(b.payload,"educationHeaders")||(b.schemaVersion!==3&&(b.schemaVersion===2)!==Object.hasOwn(b.payload,"education")))))throw Error("نسخه جزئیات پشتیبان نامعتبر است.");
  // Restore constructs an independent candidate. Never replace the current API on failure.
  return restore(b.payload);
 }
 return {encode,decode};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createDemoBackupCodec};
