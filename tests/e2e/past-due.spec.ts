import path from "node:path";
import { expect, test } from "@playwright/test";
import { demo } from "../../apps/web/src/demo";
import { messages } from "../../apps/web/src/i18n";
import { readFileSync } from "node:fs";
const catalogue: Record<string,{de:string;vi:string}>=JSON.parse(readFileSync(path.resolve("apps/web/src/locales.json"),"utf8"));
test.use({serviceWorkers:"block"});
for (const language of ["en","de","vi"] as const) test("overdue filter uses loaded workspace without new requests: "+language, async ({page}) => {
  const origin="http://127.0.0.1:39127";
  const label=(key:keyof typeof catalogue) => language==="en" ? key : catalogue[key][language];
  const base={...demo.items[0], starts_at:"2030-07-12T08:00:00Z", all_day:false, source_id:null};
  const items = [
    base, // 0: timed past-due -> shown
    {...base, starts_at:"2030-07-11T00:00:00Z", all_day:true}, // 1: yesterday date-only -> shown
    {...base, starts_at:"2030-07-12T00:00:00Z", all_day:true}, // 2: today Berlin date-only -> excluded
    {...base, status:"done"}, // 3: done -> excluded
    {...base, status:"dismissed"}, // 4: dismissed -> excluded
    {...base, verification:"needs_review"}, // 5: unverified -> excluded
    {...base, kind:"lecture"}, // 6: lecture -> excluded
    {...base, starts_at:"2099-01-01T10:00:00Z"}, // 7: future -> excluded
  ].map((item,i)=>({...item,id:String(i),title:"Fixture "+i}));
  let offline=false;
  const attempts:string[]=[];
  await page.clock.setFixedTime(new Date("2030-07-12T10:00:00Z"));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if (url.origin !== origin || (offline && url.pathname.startsWith("/api/"))) {attempts.push(url.pathname); return route.abort();}
    if (url.pathname==="/api/me") return route.fulfill({json:{email:"fixture@example.test"}});
    if (url.pathname==="/api/data") return route.fulfill({json:{...demo,items,preferences:{...demo.preferences,reminders:false,language}}});
    if (url.pathname==="/api/items/0" && route.request().method()==="PUT") {
      expect(route.request().postDataJSON()).toMatchObject({status:"done"});
      items[0] = {...items[0], status:"done"};
      return route.fulfill({json:{id:"0"}});
    }
    if(url.pathname==="/") return route.fulfill({path:path.resolve("dist/index.html"),contentType:"text/html"});
    if (/^\/assets\/[A-Za-z0-9_.-]+\.(js|css)$/.test(url.pathname)) return route.fulfill({path:path.resolve("dist",url.pathname.slice(1)),contentType:url.pathname.endsWith(".js")?"text/javascript":"text/css"});
    return route.fulfill({status:404});
  });
  await page.goto(origin);
  const openOverdue=page.getByRole("button",{name:label("Review confirmed overdue assignments"),exact:true});
  await expect(openOverdue).toBeVisible();
  await openOverdue.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByRole("button",{name:label("Overdue"),exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".wide-list .task-row")).toHaveCount(2);

  const nav=page.getByRole("navigation").getByRole("button",{name:messages[language].tasks});
  await nav.click();
  const overdue=page.getByRole("button",{name:label("Overdue"),exact:true});
  await expect(overdue).toBeVisible();
  offline=true;
  const open=page.getByRole("button",{name:messages[language].open,exact:true});
  await open.click();
  await expect(overdue).toHaveAttribute("aria-pressed","false");
  await open.focus(); await page.keyboard.press("Tab"); await expect(overdue).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(overdue).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".wide-list .task-row")).toHaveCount(2);
  await expect(page.locator(".wide-list")).toContainText("Fixture 0");
  await expect(page.locator(".wide-list")).toContainText("Fixture 1");
  await page.getByLabel(label("Filter type")).selectOption("lecture");
  await expect(page.getByText(label("No confirmed overdue assignments match these filters."),{exact:true})).toBeVisible();
  expect(attempts).toEqual([]);

  await page.getByLabel(label("Filter type")).selectOption("");
  await page.setViewportSize({width:320,height:720});
  await expect(page.locator(".wide-list .task-row")).toHaveCount(2);
  expect(await page.evaluate(()=>[".filterbar",".tabs",".wide-list"].every(sel=>{
    const el=document.querySelector(sel);
    return el ? el.getBoundingClientRect().right <= innerWidth + 0.5 : false;
  }))).toBe(true);
  offline=false;
  await page.getByRole("button",{name:label("Complete")+" Fixture 0",exact:true}).click();
  await expect(page.locator(".wide-list .task-row")).toHaveCount(1);
  await expect(page.locator(".wide-list")).toContainText("Fixture 1");
});
