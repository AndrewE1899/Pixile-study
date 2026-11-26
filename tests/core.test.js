import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { api } from "../server/api.js";
import { calendar, importEvents, readExternal } from "../server/calendar.js";
import { seed, planFor } from "../public/model.js";
import { validate } from "../server/validate.js";
function harness() {
  const conn = new DatabaseSync(":memory:");
  conn.exec(readFileSync("drizzle/0000_workspace.sql", "utf8"));
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          const s = conn.prepare(sql);
          return {
            first: () => s.get(...args),
            run: () => s.run(...args),
            all: () => ({ results: s.all(...args) }),
          };
        },
      };
    },
    batch: (ss) => ss.map((s) => s.run()),
  };
  return (owner, path = "state", method = "GET", body) =>
    api(
      new Request("https://study.test/api/" + path, {
        method,
        body: body ? JSON.stringify(body) : undefined,
      }),
      db,
      owner,
    );
}
test("workspace writes persist, stale changes conflict and account data stays isolated", async () => {
  let call = harness(),
    r = await (await call("a")).json();
  r.data.name = "Morgan";
  assert.equal((await call("a", "state", "PUT", r)).status, 200);
  assert.equal((await call("a", "state", "PUT", r)).status, 409);
  assert.equal((await (await call("a")).json()).data.name, "Morgan");
  assert.equal((await (await call("b")).json()).data.name, "Alex");
  assert.equal((await call(null)).status, 401);
});
test("live feed follows edits, preserves UID, supports filters, regeneration, revocation and owner checks", async () => {
  let call = harness(),
    r = await (await call("a")).json();
  const { token } = await (
      await call("a", "feeds", "POST", { classId: "c0", kind: "Assignment" })
    ).json(),
    path = "calendar/feed/" + token + ".ics";
  let raw = await (await call(null, path)).text();
  assert.match(raw, /Cell structure worksheet/);
  assert.doesNotMatch(raw, /Quadratic/);
  r.data.tasks[0].title = "Updated title";
  r.data.tasks[0].date = "2027-01-13";
  await call("a", "state", "PUT", r);
  raw = await (await call(null, path)).text();
  assert.match(raw, /UID:a0@pixile.study/);
  assert.match(raw, /Updated title/);
  assert.match(raw, /20270113/);
  await call("b", "feeds", "DELETE", { token });
  assert.equal((await call(null, path)).status, 200);
  const rotated = await (await call("a", "feeds", "PATCH", { token })).json();
  assert.equal((await call(null, path)).status, 404);
  await call("a", "feeds", "DELETE", rotated);
  assert.equal(
    (await call(null, "calendar/feed/" + rotated.token + ".ics")).status,
    404,
  );
});
test("calendar handles UTC offsets, escapes text and folds long UTF-8 lines", () => {
  const s = seed();
  Object.assign(s.tasks[0], {
    time: "10:00",
    zone: "America/Chicago",
    date: "2026-07-01",
    description: "secret",
    title: "Biology, " + "学".repeat(80),
  });
  let feed = calendar(s);
  assert.match(feed, /DTSTART:20260701T150000Z/);
  assert.doesNotMatch(feed, /secret/);
  assert.ok(feed.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  assert.equal(
    importEvents(
      feed.replace("END:VCALENDAR", feed.slice(feed.indexOf("BEGIN:VEVENT"))),
    ).length,
    importEvents(feed).length,
  );
});
test("external feed source restrictions", async () => {
  await assert.rejects(() =>
    readExternal("http://calendar.google.com/example"),
  );
  await assert.rejects(() => readExternal("https://example.org/calendar.ics"));
});
test("planner respects budget, completion and task dependencies", () => {
  let s = seed();
  s.settings.available = 45;
  s.projects[0].steps.push({
    title: "Blocked task",
    depends: "Incomplete step",
    done: false,
  });
  let p = planFor(s);
  assert.equal(
    p.reduce((n, x) => n + x.minutes, 0),
    45,
  );
  assert.ok(
    !p.some((x) => x.title === "Blocked task" || x.status === "Completed"),
  );
});
test("reject malformed attachments and duplicate identifiers", () => {
  let s = seed();
  validate(s);
  s.tasks[0].file = { name: "bad.png", data: btoa("plain text") };
  assert.throws(() => validate(s));
  delete s.tasks[0].file;
  s.tasks.push(s.tasks[0]);
  assert.throws(() => validate(s));
});
test("deleting account data also revokes every feed", async () => {
  let call = harness();
  await call("a");
  let { token } = await (await call("a", "feeds", "POST", {})).json();
  await call("a", "state", "DELETE");
  assert.equal(
    (await call(null, "calendar/feed/" + token + ".ics")).status,
    404,
  );
});
