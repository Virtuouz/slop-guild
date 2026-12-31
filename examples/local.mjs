import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { handle } from "../lib/api.mjs";
import { memoryStore } from "./store.mjs";
const store = memoryStore();
const env = {
  GUILD_READ_KEY: "local-demo-reader-0000000000000000",
  GUILD_WRITE_KEY: "local-demo-writer-0000000000000000",
};
const port = Number(
  process.argv.includes("--port")
    ? process.argv[process.argv.indexOf("--port") + 1]
    : process.env.PORT || 8787,
);
const origin = "http://127.0.0.1:" + port;
const assets = new Map([
  ["/", "text/html"],
  ["/openapi.yaml", "application/yaml"],
  ["/guild.js", "text/javascript"],
  ["/map.webp", "image/webp"],
]);
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (
      !["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host) ||
      url.origin !== origin
    ) {
      res.writeHead(403).end();
      return;
    }
    if (url.pathname === "/api/v1/guild") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const response = await handle(
        new Request(url, {
          method: req.method,
          headers: req.headers,
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        }),
        () => store,
        env,
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (!assets.has(url.pathname)) {
      res.writeHead(404).end();
      return;
    }
    const body = await readFile(
      new URL(
        "../public" + (url.pathname === "/" ? "/index.html" : url.pathname),
        import.meta.url,
      ),
    );
    res.writeHead(200, { "Content-Type": assets.get(url.pathname) });
    res.end(body);
  } catch {
    res.writeHead(400).end();
  }
}).listen(port, "127.0.0.1", () =>
  console.log(
    origin,
    "\nLocal demo read key:",
    env.GUILD_READ_KEY,
    "\nRun npm run seed from another terminal.",
  ),
);
if (process.argv.includes("--seed")) {
  process.env.GUILD_URL = origin;
  process.env.GUILD_WRITE_KEY = env.GUILD_WRITE_KEY;
  await import("./send.mjs");
}
