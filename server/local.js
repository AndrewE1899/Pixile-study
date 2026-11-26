import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, extname } from "node:path";
import { api, refreshImports } from "./api.js";
mkdirSync(".data", { recursive: true });
const sqlite = new DatabaseSync(".data/study.sqlite");
sqlite.exec(readFileSync("drizzle/0000_workspace.sql", "utf8"));
sqlite.exec(
  "CREATE TABLE IF NOT EXISTS dev_sessions(hash TEXT PRIMARY KEY,owner TEXT,expires INTEGER)",
);
const db = {
  prepare(sql) {
    return {
      bind(...args) {
        let st = sqlite.prepare(sql);
        return {
          first: () => st.get(...args),
          all: () => ({ results: st.all(...args) }),
          run: () => st.run(...args),
        };
      },
    };
  },
  batch(statements) {
    sqlite.exec("BEGIN");
    try {
      for (const x of statements) x.run();
      sqlite.exec("COMMIT");
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
};
setInterval(() => refreshImports(db).catch(() => {}), 600000).unref();
const port =
  Number(
    process.env.PORT || process.argv[process.argv.indexOf("--port") + 1],
  ) || 3000;
http
  .createServer(async (req, res) => {
    try {
      let origin = "http://" + req.headers.host,
        url = new URL(req.url, origin);
      let headers = {
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      };
      if (url.pathname.startsWith("/api/")) {
        let cookie = req.headers.cookie?.match(
            /(?:^|; )pixile_dev=([a-f0-9]{64})/,
          )?.[1],
          digest = (x) => createHash("sha256").update(x).digest("hex"),
          owner =
            cookie &&
            sqlite
              .prepare(
                "SELECT owner FROM dev_sessions WHERE hash=? AND expires>?",
              )
              .get(digest(cookie), Date.now())?.owner;
        if (!owner && url.pathname === "/api/state" && req.method === "GET") {
          cookie = randomBytes(32).toString("hex");
          owner = crypto.randomUUID();
          sqlite
            .prepare("INSERT INTO dev_sessions VALUES(?,?,?)")
            .run(digest(cookie), owner, Date.now() + 2592000000);
          headers["Set-Cookie"] =
            "pixile_dev=" +
            cookie +
            "; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000";
        }
        let chunks = [],
          len = 0;
        for await (const c of req) {
          len += c.length;
          if (len > 6000000) {
            res.writeHead(413);
            res.end();
            return;
          }
          chunks.push(c);
        }
        let request = new Request(url, {
          method: req.method,
          headers: req.headers,
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        });
        let r = await api(request, db, owner);
        if (req.method === "DELETE" && url.pathname === "/api/state" && r.ok) {
          sqlite.prepare("DELETE FROM dev_sessions WHERE owner=?").run(owner);
          headers["Set-Cookie"] =
            "pixile_dev=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict";
        }
        res.writeHead(r.status, {
          ...headers,
          ...Object.fromEntries(r.headers),
        });
        res.end(Buffer.from(await r.arrayBuffer()));
        return;
      }
      let root = resolve("public"),
        file = resolve(
          root,
          "." +
            decodeURIComponent(
              url.pathname === "/" ? "/index.html" : url.pathname,
            ),
        );
      if (!file.startsWith(root + "/")) throw Error();
      let b = readFileSync(file);
      res.writeHead(200, {
        ...headers,
        "Content-Type":
          {
            ".js": "text/javascript",
            ".css": "text/css",
            ".html": "text/html",
            ".png": "image/png",
            ".svg": "image/svg+xml",
            ".webmanifest": "application/manifest+json",
          }[extname(file)] || "application/octet-stream",
      });
      res.end(b);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  })
  .listen(port, "0.0.0.0");
