const { chromium }=require("playwright");
const assert=require("node:assert/strict"),path=require("node:path"),{pathToFileURL}=require("node:url");
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,"../examples/pilot-demo.html")).href);
 await page.getByRole("heading",{name:"بانک دروس",exact:true}).waitFor();
 const nav=page.locator("#nav");
 await nav.getByRole("button",{name:"ارزیابی",exact:true}).click();
 await page.getByRole("button",{name:"بازخوانی و ثبت ارزیابی"}).click();
 await page.getByRole("heading",{name:"خلاصه ارزیابی‌ها"}).waitFor();
 await page.locator("#panel table").first().getByRole("button",{name:"ویرایش"}).first().click();
 await page.getByLabel("میانگین",{exact:true}).fill("95");
 await page.getByRole("button",{name:"ذخیره اصلاح"}).click();
 await page.getByText("ارزیابی ذخیره شد.",{exact:true}).waitFor();
 await nav.getByRole("button",{name:"چیدن برنامه"}).click();
 await page.getByLabel("درس",{exact:true}).selectOption("C01");
 await page.getByLabel("استاد",{exact:true}).selectOption("I01");
 await page.getByLabel("روز",{exact:true}).selectOption("Monday");
 await page.getByLabel("بازه",{exact:true}).selectOption("S4");
 await page.getByRole("button",{name:"ثبت کلاس",exact:true}).click();
 await page.locator("#message").getByText(/تخصیص ثبت شد/).waitFor();
 await nav.getByRole("button",{name:"خروجی دانشجویی"}).click();
 await page.getByRole("button",{name:"ساخت پیش‌نمایش"}).click();
 await page.frameLocator("iframe").getByText("استاد فرضی الف",{exact:false}).first().waitFor();
 assert.equal(await page.frameLocator("iframe").locator(".day").count(),7);
 assert.deepEqual(errors,[]);
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
 console.log("Browser smoke passed: assessment edit, manual assignment, seven-day preview and mobile viewport.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
