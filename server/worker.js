import { api, refreshImports } from "./api.js";
import {auth,studyOwner} from "./auth.js";
export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if(path.startsWith("/auth/"))return auth(request,env);
    if (path.startsWith("/api/")) {
      if (
        path === "/api/imports" &&
        request.method === "GET" &&
        request.headers.has("oai-authenticated-user-id")
      )
        ctx.waitUntil(refreshImports(env.DB));
      return api(
        request,
        env.DB,
        await studyOwner(request,env),
      );
    }
    const asset = PIXILE_ASSETS[path === "/" ? "/index.html" : path];
    if (!asset) return new Response("Not found", { status: 404 });
    return new Response(
      Uint8Array.from(atob(asset[1]), (c) => c.charCodeAt(0)),
      {
        headers: {
          "Content-Type": asset[0],
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Content-Security-Policy":
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'",
        },
      },
    );
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(refreshImports(env.DB));
  },
};
