#!/usr/bin/env node
// rsvp-serve: zero-dep SSE bridge. Reads stdin, streams tokens to browsers.
// Usage:
//   some-llm-cli ... | node rsvp-serve.mjs [port]
//   node rsvp-serve.mjs                    (idle relay; POST /push to feed)
// Endpoints: GET /stream (SSE), POST /push {text}, GET / (rsvp.html)

import http from "node:http";
import { readFileSync, fstatSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.argv[2] ?? process.env.RSVP_PORT ?? 8765);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const clients = new Set();

function broadcast(event, data) {
  for (const res of clients) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

http
  .createServer((req, res) => {
    if (req.method === "GET" && req.url === "/stream") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      res.write(": hi\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    if (req.method === "GET" && (req.url === "/" || req.url === "/rsvp.html")) {
      const html = readFileSync(join(ROOT, "rsvp.html"));
      res.writeHead(200, { "content-type": "text/html" });
      res.end(html);
      return;
    }
    if (req.method === "POST" && req.url === "/push") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        let text = body;
        if (body.startsWith("{")) {
          try { text = JSON.parse(body).text ?? ""; } catch {}
        }
        broadcast("chunk", { text });
        res.writeHead(204);
        res.end();
      });
      return;
    }
    res.writeHead(404);
    res.end();
  })
  .listen(PORT, "127.0.0.1", () => {
    console.error(`rsvp-serve on http://127.0.0.1:${PORT}  (stdin: ${process.stdin.isTTY ? "interactive POST /push mode" : "piped"})`);
  });

const isRealPipe = (() => {
  try { return fstatSync(0).isFIFO(); } catch { return false; }
})();

if (isRealPipe) {
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => broadcast("chunk", { text: String(c) }));
  process.stdin.on("end", () => {
    broadcast("done", {});
    setTimeout(() => process.exit(0), 500);
  });
  process.stdin.resume?.();
}
