import { open, ORG } from "./r9_journey.mjs";
const s = await open("admin", 9730);
try {
  await s.goto("http://127.0.0.1:8768/lab/r7/app.html#/overview", 3000);
  console.log("URL:", await s.url());
  console.log("OVERVIEW:", (await s.text()).slice(0, 900).replace(/\n+/g, " | "));
  await s.goto("http://127.0.0.1:8768/lab/r7/app.html#/settings", 2500);
  console.log("SETTINGS:", (await s.text()).slice(0, 900).replace(/\n+/g, " | "));
  console.log("INPUTS:", JSON.stringify(await s.evaluate("[...document.querySelectorAll('input,select')].map(i=>({id:i.id,name:i.name,visible:!!i.offsetWidth}))")));
  console.log("ME:", JSON.stringify(await s.evaluate("fetch('/v1/me',{credentials:'same-origin'}).then(r=>r.json())")));
} finally { s.close(); }
