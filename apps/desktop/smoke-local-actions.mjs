// Optional installed-candidate smoke only. Never imported by the packaged application.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { readFile, realpath } from "node:fs/promises";
import { expect } from "@playwright/test";

const label = "Synthetic smoke calendar", uid = "smoke-local-allday-1", title = "Synthetic autumn deadline";
const calendar = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//UniLens//Smoke//EN","BEGIN:VEVENT","UID:"+uid,
  "DTSTART;VALUE=DATE:20990901","SUMMARY:"+title,"END:VEVENT","END:VCALENDAR",""].join("\r\n");
const timeout = {timeout:8_000};
export async function confirmSmokeProfile(app, profile, executable) {
  const info=await app.evaluate(({app})=>({packaged:app.isPackaged,profile:app.getPath("userData"),executable:app.getPath("exe")}));
  const matches=async(actual,expected)=>typeof actual==="string" && path.isAbsolute(actual) &&
    (path.relative(path.resolve(expected),actual)==="" || path.relative(await realpath(expected),actual)==="");
  // Resolve only the paths the harness owns/was explicitly given, never a mismatched reported profile.
  assert.ok(info.packaged===true && await matches(info.profile,profile) && await matches(info.executable,executable),
    "Expected the launched package and its fresh smoke profile");
}

// Ordinary renderer traffic goes through Electron's existing authenticated gateway. No API results are mocked.
export async function observeLocalActions(page, origin, fixture) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
  assert.ok(new URL(page.url()).origin===origin,"Expected synthetic loopback workspace");
  const translations=JSON.parse(await readFile(new URL("../web/src/locales.json",import.meta.url),"utf8"));
  const de=key=>{assert.equal(typeof translations[key]?.de,"string");return translations[key].de;};
  let permitted=null, refused=false, consumed=0, phase="";
  const guard=async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin && req.method()==="GET")return route.fallback();
    if(url.origin===origin && !url.search && permitted && req.method()===permitted[0] && url.pathname===permitted[1]){
      if(phase==="preview" || phase==="confirm"){
        let value;try{value=req.postDataJSON();}catch{/* refuse invalid payload below */}
        if(!exactCalendarBody(value)){refused=true;return route.abort();}
      }
      if(phase==="integrity" && req.postData()){refused=true;return route.abort();}
      permitted=null;consumed++;return route.fallback();
    }
    refused=true;return route.abort();
  };
  const allow=(stage,method,pathname)=>{assert.equal(permitted,null);phase=stage;permitted=[method,pathname];};
  const read=(pathname)=>page.evaluate(async pathname=>{
    const response=await fetch(pathname,{mode:"same-origin",credentials:"same-origin",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(4000)});
    if(!response.ok)throw Error("Synthetic workspace read failed");
    return response.json();
  },pathname);
  const language=async prefs=>{
    allow("language","PUT","/api/preferences");
    assert.equal(await page.evaluate(async prefs=>(await fetch("/api/preferences",{method:"PUT",mode:"same-origin",redirect:"error",
      headers:{"Content-Type":"application/json"},body:JSON.stringify(prefs),signal:AbortSignal.timeout(4000)})).status,prefs),200);
    await page.reload({waitUntil:"domcontentloaded",timeout:10_000});
    await expect(page.locator("html")).toHaveAttribute("lang",prefs.language);
  };
  const go=async(name,menuLabel)=>{
    const menu=page.getByRole("button",{name:menuLabel,exact:true});
    if(await menu.isVisible() && await menu.getAttribute("aria-expanded")==="false")await menu.click(timeout);
    await page.getByRole("navigation").getByRole("button",{name,exact:true}).click(timeout);
  };
  await page.context().route("**/*",guard);
  try{
    assert.ok((await read("/api/me")).email==="desktop-smoke@example.test","Expected the synthetic smoke account");
    const before=await read("/api/data");
    assert.ok(before.preferences.language==="en" && !before.preferences.reminders && !before.sources.length &&
      !before.items.length && !before.changes.length && before.courses.length===1 && before.courses[0].name==="Desktop PDF fixture","Expected new synthetic course");
    const list=await read("/api/library?course_id="+encodeURIComponent(before.courses[0].id));
    const bytes=await readFile(fixture), revision=list.documents[0]?.revisions?.[0];
    assert.ok(list.documents.length===1 && list.documents[0].name==="blank-page.pdf" && list.documents[0].revisions.length===1 &&
      revision?.text_indexed && /^[A-Za-z0-9_-]{1,100}$/.test(revision.id) && revision.byte_length===bytes.length &&
      revision.sha256===createHash("sha256").update(bytes).digest("hex"),"Expected the indexed synthetic PDF revision");
    await language({...before.preferences,language:"de"});
    await go("Bibliothek",de("Open navigation"));
    await page.getByRole("region",{name:de("Module documents")}).getByRole("button",{name:/blank-page\.pdf/}).click(timeout);
    const reader=page.getByRole("region",{name:de("Document reader")});
    const check=reader.getByRole("button",{name:de("Check original"),exact:true});
    await expect(check).toBeVisible();allow("integrity","POST","/api/library/revisions/"+revision.id+"/integrity");
    await check.click(timeout);
    await expect(reader.getByText(de("The original matched this revision’s saved size and fingerprint at the time of the check."),{exact:true})).toBeVisible(timeout);
    await go("Quellen",de("Open navigation"));
    await page.getByRole("main").getByRole("button",{name:"Kalender importieren",exact:true}).first().click(timeout);
    const dialog=page.getByRole("dialog",{name:de("Import a calendar")});
    await dialog.getByLabel(de("Source name"),{exact:true}).fill(label,timeout);
    await dialog.getByLabel(de("Calendar file"),{exact:true}).setInputFiles({name:"smoke-calendar.ics",mimeType:"text/calendar",buffer:Buffer.from(calendar)},timeout);
    allow("preview","POST","/api/import/preview");
    await dialog.getByRole("button",{name:de("Preview changes"),exact:true}).click(timeout);
    const counts=de("New: {0}. Updated: {1}. Unchanged: {2}.").replace("{0}","1").replace("{1}","0").replace("{2}","0");
    await expect(dialog.getByRole("status")).toContainText(counts);
    const interim=await read("/api/data");
    assert.ok(!interim.sources.length && !interim.items.length && !interim.changes.length,"Preview must not import");
    allow("confirm","POST","/api/import");
    await dialog.getByRole("button",{name:de("Confirm import"),exact:true}).click(timeout);
    await expect(dialog).toHaveCount(0);
    const after=await read("/api/data");
    assert.ok(after.sources.length===1 && after.sources[0].kind==="file" && after.sources[0].name===label &&
      after.items.length===1 && after.items[0].external_id===uid && after.items[0].source_id===after.sources[0].id &&
      after.items[0].title===title && after.items[0].all_day===true && after.items[0].starts_at==="2099-09-01T00:00:00.000Z" &&
      after.changes.length===1,"Expected exactly one confirmed synthetic calendar event");
    await language(before.preferences);
    await go("Library","Open navigation"); // resume the ordinary English smoke, including its PDF-folder step
    assert.ok(!refused && consumed===5 && permitted===null,"Unexpected or missing operation in scoped smoke");
  }finally{await page.context().unroute("**/*",guard);}
}
function exactCalendarBody(value){
  return value && Object.keys(value).length===2 && value.name===label && value.text===calendar;
}
