import { expect, test, type Locator, type Page } from "@playwright/test";
import path from "node:path";
import { readFileSync } from "node:fs";
import { messages } from "../../apps/web/src/i18n";
import { demo } from "../../apps/web/src/demo";

// Exercise the built workspace and synthetic records only, without a loopback listener.
test.use({serviceWorkers:"block"});
test.beforeEach(async ({page, baseURL}) => {
  const origin = new URL(baseURL!).origin, dist = path.resolve("dist");
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/") return route.fulfill({path:path.join(dist,"index.html"),contentType:"text/html"});
    if (/^\/assets\/[A-Za-z0-9_.-]+\.(js|css)$/.test(url.pathname)) return route.fulfill({path:path.join(dist,url.pathname.slice(1)),
      contentType:url.pathname.endsWith(".js") ? "text/javascript" : "text/css"});
    if (/^\/fonts\/[A-Za-z0-9_-]+\.woff2$/.test(url.pathname)) return route.fulfill({path:path.join(dist,url.pathname.slice(1)),contentType:"font/woff2"});
    return route.fulfill({status:404});
  });
});

async function tabTo(page: Page, target: Locator, key = "Tab") {
  await expect(target).toBeVisible();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press(key);
    if (await target.evaluate(node => node === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

for (const view of ["Today", "Tasks"]) {
  test(`${view}: keyboard users can cancel and save a due item without losing their place at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    const title = "Synthetic graph exercise";
    let item = { ...demo.items[0], title, source_id: null, source_url: "" };
    const writes: unknown[] = [];
    await page.route("**/api/**", route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (path === "/api/me") return route.fulfill({ json: { email: "tasks@example.test" } });
      if (path === "/api/data") return route.fulfill({ json: { ...demo, items: [item], changes: [], actions: [], sources: [] } });
      if (path === "/api/items/" + item.id && request.method() === "PUT") {
        const body = request.postDataJSON();
        writes.push(body);
        item = { ...item, title: body.title, status: body.status };
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({ status: 404 });
    });
    await page.goto("/");
    if (view === "Tasks") {
      await tabTo(page, page.getByRole("button", { name: "Open navigation" }));
      await page.keyboard.press("Enter");
      await tabTo(page, page.getByRole("navigation").getByRole("button", { name: /^Tasks & deadlines/ }), "Shift+Tab");
      await page.keyboard.press("Enter");
    }
    const row = (name: string) => page.getByRole("button").filter({ has: page.getByText(name, { exact: true }) });
    const dialog = page.getByRole("dialog", { name: "Edit item" });
    const titleField = dialog.getByRole("textbox", { name: "Title", exact: true });
    const rename = async (value: string) => {
      await tabTo(page, titleField);
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type(value);
    };
    await tabTo(page, row(title));
    await page.keyboard.press("Enter");
    await rename("Unsaved draft");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(row(title)).toBeFocused();
    expect(writes).toHaveLength(0);

    await page.keyboard.press("Enter");
    await expect(titleField).toHaveValue(title);
    const updated = "Revised graph exercise";
    await rename(updated);
    await tabTo(page, dialog.getByRole("button", { name: "Save", exact: true }));
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(row(updated)).toBeFocused();
    expect(writes).toMatchObject([{ title: updated, status: "open", kind: "assignment", course_id: item.course_id }]);
  });
}

const catalogue: Record<string,{de:string;vi:string}> = JSON.parse(readFileSync(path.resolve("apps/web/src/locales.json"),"utf8"));
for (const language of ["en","de","vi"] as const) test(`Tasks keeps every deadline by default and honors explicit archive filters and exact-course links (${language})`, async ({page}) => {
  const t = (key:string) => language === "en" ? key : catalogue[key][language];
  const courses = [{id:"current",name:"Methods",code:"Summer",color:"sage"},
    {id:"old",name:"Methods",code:"Winter",color:"blue",archived_at:"2026-11-01T12:00:00Z"}];
  const items = ["current","old",null,"old"].map((course_id,i) => ({
    ...demo.items[0], course_id,id:"test-"+i,title:["Current assignment","Old assignment","Personal assignment","Old material"][i],
    source_id:null, kind:i===3 ? "material":"assignment", status:i===3 ? "dismissed":"open", starts_at:"2030-01-02T15:00:00Z",
  }));
  const writes: string[]=[];
  await page.setViewportSize({width:320,height:720});
  await page.route("**/api/**",route => {
    const req=route.request(), uri = new URL(req.url()).pathname;
    if (req.method()!=="GET") writes.push(uri);
    return uri==="/api/me" ? route.fulfill({json:{email:"scope@example.test"}}) : uri==="/api/data" ?
      route.fulfill({json:{...demo,courses,items,changes:[],actions:[],sources:[],preferences:{...demo.preferences,language}}}) : route.fulfill({status:404});
  });
  async function navigate(key: "tasks"|"courses"|"calendar") {
    await tabTo(page,page.getByRole("button",{name:t("Open navigation"),exact:true}));
    await page.keyboard.press("Enter");
    await tabTo(page,page.getByRole("navigation").getByRole("button",{name:new RegExp("^"+messages[language][key])}),"Shift+Tab");
    await page.keyboard.press("Enter");
  }
  const scope=page.getByRole("combobox",{name:t("Course archive status"),exact:true});
  const exact=page.getByRole("combobox",{name:t("Filter course"),exact:true}), kind=page.getByRole("combobox",{name:t("Filter type"),exact:true});
  const titles=page.locator(".task-row .task-content strong");
  const expectTitles=async (expected:string[])=>await expect.poll(async ()=>(await titles.allTextContents()).sort()).toEqual(expected.sort());
  await page.goto("/"); await expect(page.getByText(t("PERSONAL WORKSPACE"),{exact:true})).toBeVisible();
  await navigate("tasks"); await expect(scope).toHaveValue("all");
  await expectTitles(["Current assignment","Old assignment","Personal assignment"]);
  await tabTo(page,scope); await page.keyboard.press("Home"); await page.keyboard.press("ArrowDown");
  await expect(scope).toHaveValue("active"); await expect(scope).toBeFocused(); await expectTitles(["Current assignment","Personal assignment"]);
  await page.keyboard.press("End"); await expect(scope).toHaveValue("archived"); await expectTitles(["Old assignment"]);
  await tabTo(page,exact); await page.keyboard.press("End"); await expect(exact).toHaveValue("old");
  await tabTo(page,scope,"Shift+Tab"); await page.keyboard.press("Home"); await expect(exact).toHaveValue("old"); // a compatible exact choice stays pinned
  await page.keyboard.press("ArrowDown"); await expect(exact).toHaveValue(""); // an incompatible exact filter is cleared
  await expectTitles(["Current assignment","Personal assignment"]);
  const input=page.getByRole("searchbox");
  await tabTo(page,input,"Shift+Tab"); await page.keyboard.type("Winter");
  const archivedSearch=page.getByRole("group",{name:t("Search course filter")}).getByRole("button",{name:t("Archived courses")});
  await tabTo(page,archivedSearch); await page.keyboard.press("Enter");
  const hit=page.getByRole("region",{name:t("Courses"),exact:true}).getByRole("button"); await tabTo(page,hit); await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused(); await expect(scope).toHaveValue("all"); await expect(exact).toHaveValue("old"); await expect(kind).toHaveValue("");
  await expectTitles(["Old assignment","Old material"]); // same-name active course never substituted
  await navigate("courses");
  const archivedList=page.getByRole("group",{name:t("Course list filter")}).getByRole("button",{name:t("Archived courses")});
  await tabTo(page,archivedList); await page.keyboard.press("Enter");
  await tabTo(page,page.getByRole("article",{name:"Methods (Winter)"}).getByRole("button",{name:t("View coursework")})); await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused(); await expect(scope).toHaveValue("all"); await expect(exact).toHaveValue("old");
  await expectTitles(["Old assignment","Old material"]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await navigate("calendar"); await expect(scope).toHaveCount(0);
  const calendarCourse = page.getByRole("combobox",{name:t("Calendar course"),exact:true});
  await expect(calendarCourse.locator("option[value=old]")).toHaveCount(1); await expect(calendarCourse.locator("option[value=current]")).toHaveCount(1);
  await navigate("tasks"); await expect(scope).toHaveValue("all"); await expect(exact).toHaveValue(""); expect(writes).toEqual([]);
});
