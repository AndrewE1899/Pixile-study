import { validate } from "./validate.js";
import { seed } from "../public/model.js";
import { calendar, readExternal } from "./calendar.js";
const json = (v, status = 200) =>
  Response.json(v, { status, headers: { "Cache-Control": "no-store" } });
const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
export async function refreshImports(db) {
  const rows = (
    await db
      .prepare("SELECT * FROM imports WHERE refreshed < ? LIMIT 10")
      .bind(Date.now() - 1800000)
      .all()
  ).results;
  for (const r of rows) {
    try {
      const events = await readExternal(r.url);
      await db
        .prepare("UPDATE imports SET events=?,refreshed=? WHERE id=?")
        .bind(JSON.stringify(events), Date.now(), r.id)
        .run();
    } catch {
      await db
        .prepare("UPDATE imports SET refreshed=? WHERE id=?")
        .bind(Date.now(), r.id)
        .run();
    }
  }
}
export async function api(req, db, owner) {
  let path = new URL(req.url).pathname,
    method = req.method;
  let q = (sql, ...args) => db.prepare(sql).bind(...args);
  try {
    if (path.startsWith("/api/calendar/feed/") && method === "GET") {
      let row = await q(
        "SELECT w.data,f.options FROM feeds f JOIN workspace w ON w.owner=f.owner WHERE f.token=?",
        path
          .split("/")
          .pop()
          .replace(/\.ics$/, ""),
      ).first();
      return row
        ? new Response(
            calendar(JSON.parse(row.data), JSON.parse(row.options)),
            {
              headers: {
                "Content-Type": "text/calendar; charset=utf-8",
                "Cache-Control": "private,no-cache",
              },
            },
          )
        : json({ error: "Feed unavailable" }, 404);
    }
    if (!owner) return json({ error: "Sign in required" }, 401);
    if (!["GET", "HEAD"].includes(method)) {
      let origin = req.headers.get("origin");
      if (origin && origin !== new URL(req.url).origin)
        return json({ error: "Invalid origin" }, 403);
      let minute = Math.floor(Date.now() / 60000);
      let lim = await q(
        "INSERT INTO limits(owner,minute,hits) VALUES(?,?,1) ON CONFLICT(owner) DO UPDATE SET hits=CASE WHEN minute=excluded.minute THEN hits+1 ELSE 1 END,minute=excluded.minute RETURNING hits",
        owner,
        minute,
      ).first();
      if (lim.hits > 100)
        return json({ error: "Please wait a minute before retrying." }, 429);
    }
    const read = async () => {
      if (+req.headers.get("content-length") > 6000000)
        throw Error("Workspace is too large.");
      const t = await req.text();
      if (t.length > 6000000) throw Error("Workspace is too large.");
      return JSON.parse(t);
    };
    if (path === "/api/state") {
      if (method === "GET") {
        await q(
          "INSERT OR IGNORE INTO workspace VALUES(?,1,?)",
          owner,
          JSON.stringify(seed()),
        ).run();
        let r = await q("SELECT * FROM workspace WHERE owner=?", owner).first();
        return json({
          data: JSON.parse(r.data),
          revision: r.revision,
          identity: owner,
        });
      }
      if (method === "PUT") {
        let { data, revision } = await read();
        validate(data);
        if (
          !data ||
          !Number.isInteger(revision) ||
          typeof data.name !== "string" ||
          !data.settings ||
          ![
            "classes",
            "tasks",
            "projects",
            "events",
            "sessions",
            "grades",
            "plan",
          ].every((k) => Array.isArray(data[k]))
        )
          throw Error("Invalid workspace format.");
        for (const k of ["classes", "tasks", "projects", "events"])
          for (const x of data[k]) {
            if (
              typeof x.id !== "string" ||
              typeof x.title !== "string" ||
              !x.title.trim() ||
              x.title.length > 300
            )
              throw Error("Please provide a valid title.");
            if (x.date && !/^\d{4}-\d{2}-\d{2}$/.test(x.date))
              throw Error("Invalid date.");
            if (x.zone) new Intl.DateTimeFormat("en", { timeZone: x.zone });
          }
        let row = await q(
          "UPDATE workspace SET revision=revision+1,data=? WHERE owner=? AND revision=? RETURNING revision",
          JSON.stringify(data),
          owner,
          revision,
        ).first();
        return row
          ? json(row)
          : json({ error: "Workspace changed on another device." }, 409);
      }
      if (method === "DELETE") {
        await db.batch(
          ["feeds", "imports", "workspace", "limits"].map((t) =>
            q("DELETE FROM " + t + " WHERE owner=?", owner),
          ),
        );
        return json({ ok: true });
      }
    }
    if (path === "/api/feeds") {
      if (method === "GET")
        return json(
          (
            await q(
              "SELECT token,options FROM feeds WHERE owner=?",
              owner,
            ).all()
          ).results.map((r) => ({ ...r, options: JSON.parse(r.options) })),
        );
      let b = await read();
      if (method === "POST") {
        let t = token();
        await q(
          "INSERT INTO feeds VALUES(?,?,?)",
          t,
          owner,
          JSON.stringify({
            classId: b.classId || "",
            kind: b.kind || "",
            description: !!b.description,
          }),
        ).run();
        return json({ token: t });
      }
      if (method === "DELETE") {
        await q(
          "DELETE FROM feeds WHERE owner=? AND token=?",
          owner,
          b.token,
        ).run();
        return json({ ok: true });
      }
      if (method === "PATCH") {
        let t = token();
        let r = await q(
          "UPDATE feeds SET token=? WHERE owner=? AND token=? RETURNING token",
          t,
          owner,
          b.token,
        ).first();
        return r ? json(r) : json({ error: "Unknown feed" }, 404);
      }
    }
    if (path === "/api/imports") {
      if (method === "GET")
        return json(
          (
            await q(
              "SELECT id,events,refreshed FROM imports WHERE owner=?",
              owner,
            ).all()
          ).results.map((r) => ({ ...r, events: JSON.parse(r.events) })),
        );
      let b = await read();
      if (method === "POST") {
        let events = await readExternal(b.url);
        await q(
          "INSERT INTO imports VALUES(?,?,?,?,?)",
          crypto.randomUUID(),
          owner,
          b.url,
          Date.now(),
          JSON.stringify(events),
        ).run();
        return json({ ok: true });
      }
      if (method === "DELETE") {
        await q(
          "DELETE FROM imports WHERE id=? AND owner=?",
          b.id,
          owner,
        ).run();
        return json({ ok: true });
      }
    }
    return json({ error: "Resource unavailable" }, 404);
  } catch (e) {
    return json(
      {
        error: e.message?.includes("SQL")
          ? "Request could not be saved."
          : e.message || "Invalid request",
      },
      400,
    );
  }
}
