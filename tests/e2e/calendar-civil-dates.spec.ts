import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { app } from "../../apps/api/index";
import { openD1Database } from "../../apps/desktop/d1-adapter.mjs";

for (const [zone, timedStart] of [["America/Los_Angeles","2030-08-31T16:30"],["Asia/Tokyo","2030-09-01T08:30"]]) {
  test.describe(zone, () => {
    test.use({timezoneId:zone, serviceWorkers:"block"});
    test("an imported DATE stays on its literal day in Today, Calendar, Tasks and the editor", async ({page,context}) => {
      const origin="http://127.0.0.1:39118", dist=path.resolve("dist");
      const db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
      const env={DB:db as unknown as D1Database,APP_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString("hex"),
        FEED_SECRET:randomBytes(32).toString("hex"),ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
      const dateTitle="September module deadline", timedTitle="Timed lecture";
      const source=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//UniLens//Test//EN",
        "BEGIN:VEVENT","UID:date-only","DTSTART;VALUE=DATE:20300901","DTEND;VALUE=DATE:20300902","SUMMARY:"+dateTitle,"END:VEVENT",
        "BEGIN:VEVENT","UID:timed","DTSTART:20300831T233021Z","DTEND:20300901T003019Z","SUMMARY:"+timedTitle,"END:VEVENT","END:VCALENDAR",""].join("\r\n");
      try {
        const register=await app.request(origin+"/api/auth/register",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
          body:JSON.stringify({email:"date@example.test",password:"synthetic-password-only"})},env);
        expect(register.ok).toBe(true);
        const cookie=register.headers.get("set-cookie")!.split(";")[0];
        const imported=await app.request(origin+"/api/import",{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json"},
          body:JSON.stringify({name:"Term dates",text:source})},env);
        expect(imported.status).toBe(200);
        await context.addCookies([{name:"session",value:cookie.slice(8),url:origin,httpOnly:true,sameSite:"Strict"}]);
        await context.route("**/*",async route=>{
          const req=route.request(),u=new URL(req.url());
          if(u.origin!==origin) return route.abort();
          if(u.pathname==="/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
          if(/^\/assets\/[\w.-]+\.(js|css)$/.test(u.pathname)) return route.fulfill({path:path.join(dist,u.pathname.slice(1)),
            contentType:u.pathname.endsWith(".js")?"text/javascript":"text/css"});
          if(u.pathname.startsWith("/api/")){
            const res=await app.request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()??undefined},env);
            return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
          }
          return route.fulfill({status:404});
        });
        // Already Sep 1 in the Berlin workspace, still Aug 31 on the Pacific device.
        await page.clock.setFixedTime(new Date("2030-08-31T22:15:00Z"));
        await page.goto(origin);
        const nav=page.getByRole("navigation"), dialog=page.getByRole("dialog",{name:"Edit item"});
        const row=page.locator(".task-content").filter({hasText:dateTitle});
        await expect(row).toContainText("1 Sept 2030"); await expect(row).toContainText("Due today");
        await expect(page.locator(".schedule-row").filter({hasText:timedTitle})).toContainText("01:30");
        await nav.getByRole("button",{name:"Calendar",exact:true}).click();
        await page.getByRole("button",{name:"day",exact:true}).click();
        const cell=page.locator(".calendar-cell"); await expect(cell).toHaveCount(1);
        await expect(cell.locator("time")).toContainText("1");
        await expect(cell.getByRole("button",{name:new RegExp(dateTitle)})).toContainText("All day");
        await expect(cell.getByRole("button",{name:new RegExp(timedTitle)})).toContainText("01:30");
        await nav.getByRole("button",{name:/^Tasks & deadlines/}).click();
        await expect(row).toContainText("1 Sept 2030"); await row.click();
        const start=dialog.locator("input[name=starts_at]"), end=dialog.locator("input[name=ends_at]");
        await expect(start).toHaveValue("2030-09-01"); await expect(end).toHaveValue("2030-09-02");
        await expect(start).toHaveAttribute("type","date"); await expect(end).toHaveAttribute("type","date");
        const save=async()=>{await dialog.getByRole("button",{name:"Save",exact:true}).click(); await expect(dialog).toHaveCount(0);};
        const bounds=async(title:string)=>db.prepare("SELECT starts_at,ends_at,all_day FROM items WHERE title=?").bind(title).first();
        const revised=dateTitle+" (revised)";
        await dialog.getByLabel("Title",{exact:true}).fill(revised); await save();
        expect(await bounds(revised)).toEqual({starts_at:"2030-09-01T00:00:00.000Z",ends_at:"2030-09-02T00:00:00.000Z",all_day:1});
        await nav.getByRole("button",{name:"Calendar",exact:true}).click();
        await cell.getByRole("button",{name:new RegExp(timedTitle)}).click();
        await expect(start).toHaveAttribute("type","datetime-local"); await expect(start).toHaveValue(timedStart);
        await save();
        expect(await bounds(timedTitle)).toEqual({starts_at:"2030-08-31T23:30:21.000Z",ends_at:"2030-09-01T00:30:19.000Z",all_day:0});
        await cell.getByRole("button",{name:revised}).click();
        await start.fill("2030-09-02"); await end.fill("2030-09-03"); await save();
        expect(await bounds(revised)).toEqual({starts_at:"2030-09-02T00:00:00.000Z",ends_at:"2030-09-03T00:00:00.000Z",all_day:1});
        await expect(cell.getByRole("button",{name:revised})).toHaveCount(0);
        await page.getByRole("button",{name:"Next period"}).click();
        await expect(cell.getByRole("button",{name:revised})).toBeVisible();
      } finally {await context.unrouteAll({behavior:"wait"});db.close();}
    });
  });
}
