"use strict";
function accountPage(token,admin=false){
 return `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>واحدچین | حساب کاربری</title>
 <style>body{font-family:Tahoma,Arial,sans-serif;background:#edf6f7;color:#173044;margin:0;padding:24px}main{max-width:640px;margin:5vh auto;background:white;border-radius:16px;padding:24px;box-shadow:0 6px 24px #17304415}label{display:block;margin:12px 0}input,button,select{font:inherit;padding:10px;border:1px solid #b8cbd3;border-radius:8px}input{width:90%;direction:ltr}button{background:#087d79;color:white;cursor:pointer;margin:4px}pre{white-space:pre-wrap;overflow-wrap:anywhere;direction:ltr}#message{color:#80520d}</style>
 <main><h1>واحدچین · ${admin?"مدیریت اعضا":"ورود"}</h1><p>نسخه محلی آزمایشی؛ فقط داده ساختگی.</p>
 ${admin?'<a href="/">بازگشت به برنامه</a><p>رمز تولیدشده فقط یک‌بار نمایش داده می‌شود. آن را خصوصی تحویل دهید.</p><form id="form"><label>نام کاربری<input id="name" required autocomplete="off"></label><label>عملیات<select id="op"><option value="create">ایجاد عضو</option><option value="reset">تغییر رمز</option><option value="disable">غیرفعال کردن</option><option value="enable">فعال کردن</option></select></label><button>انجام عملیات</button></form><pre id="secret"></pre><h2>اعضا</h2><ul id="members"></ul>':'<form id="form"><label>نام کاربری<input id="name" required autocomplete="username"></label><label>رمز اختصاصی<input id="secret" type="password" required autocomplete="current-password"></label><button>ورود</button></form>'}
 <p id="message" role="status"></p></main>
 <script>
 const q=id=>document.getElementById(id);
 async function rpc(method,args){const r=await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json","X-Vahedchin-Local":${JSON.stringify(token)}},body:JSON.stringify({method,args})});const d=await r.json();if(!r.ok)throw Error(d.error);return d.result;}
 const admin=${admin};
 async function list(){const users=await rpc("accountManage",["list"]);q("members").replaceChildren(...users.map(u=>{const li=document.createElement("li");li.textContent=u.username+" · "+(u.role==="root"?"مدیر اصلی":"عضو")+" · "+(u.active?"فعال":"غیرفعال");return li;}));}
 q("form").onsubmit=async e=>{e.preventDefault();q("message").textContent="";const b=q("form").querySelector("button");b.disabled=true;try{if(admin){q("secret").textContent="";const result=await rpc("accountManage",[q("op").value,q("name").value]);if(result.secret)q("secret").textContent=result.secret;await list();q("message").textContent="انجام شد.";}else{await rpc("accountLogin",[q("name").value,q("secret").value]);location.replace("/");}}catch(e){q("message").textContent=e.message;}finally{b.disabled=false;}};
 if(admin)list().catch(e=>q("message").textContent=e.message);
 </script></html>`;
}
module.exports={accountPage};
