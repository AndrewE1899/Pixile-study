import test from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { readFileSync } from "node:fs";
import { seed } from "../public/model.js";
test("dashboard loads, navigation works, and an assignment can be created and completed", async (t) => {
  const win = new Window({
    url: "https://study.test",
    settings: {
      disableCSSFileLoading: true,
      disableJavaScriptFileLoading: true,
    },
  });
  t.after(async () => {
    await win.happyDOM.abort();
    await win.happyDOM.close();
  });
  win.document.body.innerHTML =
    '<div id="app"></div><dialog id="dialog"></dialog><div id="toast"></div>';
  let data = seed(),
    rev = 1;
  win.fetch = async (path, opts) => {
    let json;
    if (path === "/api/state" && opts.method === "PUT") {
      data = JSON.parse(opts.body).data;
      json = { revision: ++rev };
    } else if (path === "/api/state")
      json = { data, revision: rev, identity: "demo" };
    else json = [];
    return { ok: true, json: async () => json };
  };
  Object.defineProperty(win.navigator, "onLine", { value: true });
  win.structuredClone = structuredClone;
  win.scrollTo = () => {};
  let script = ["public/model.js", "public/icons.js", "public/app.js"]
    .map((path) =>
      readFileSync(path, "utf8")
        .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, "")
        .replace(/\bexport /g, ""),
    )
    .join("\n");
  win.eval(script);
  const wait = () => new Promise((ok) => setTimeout(ok, 10));
  await wait();
  const click = (key) => {
    const e = win.document.querySelector('[data-a="' + key + '"]');
    assert.ok(e, "Control available: " + key);
    e.click();
  };
  assert.ok(win.document.querySelector(".hero"));
  assert.match(win.document.querySelector(".hero").textContent, /Alex/);
  for (const page of [
    "Assignments",
    "Projects",
    "Calendar",
    "Study planner",
    "Focus mode",
    "Analytics",
    "Grades",
    "Settings",
    "Dashboard",
  ]) {
    click("go:" + page);
    assert.equal(win.document.querySelector("h1").textContent, page);
  }
  click("quick");
  click("new:tasks");
  win.document.querySelector("[name=title]").value = "Practice vectors";
  win.document
    .querySelector("#record")
    .dispatchEvent(
      new win.Event("submit", { bubbles: true, cancelable: true }),
    );
  await wait();
  let record = data.tasks.find((t) => t.title === "Practice vectors");
  assert.ok(record);
  click("go:Assignments");
  click("check:" + record.id);
  await wait();
  assert.equal(data.tasks.find((t) => t.id === record.id).status, "Completed");
  click("go:Focus mode");
  click("startFocus");
  assert.ok(win.document.querySelector("[data-timer]"));
  click("pause");
  assert.ok(
    win.document.querySelector("[data-a=pause]").textContent.includes("Resume"),
  );
  click("finishFocus");
  await wait();
  assert.equal(data.sessions.length, 1);
  await win.happyDOM.abort();
  await win.happyDOM.close();
});
