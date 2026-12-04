import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";

const root = resolve("dist");
const prefix = "/permisftiraios/";
const types = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".webmanifest": "application/manifest+json",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".pdf": "application/pdf",
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/") {
      response.writeHead(302, { Location: prefix }).end();
      return;
    }
    if (!url.pathname.startsWith(prefix)) throw new Error("Outside preview");
    const filename = resolve(root, decodeURIComponent(url.pathname.slice(prefix.length)) || "index.html");
    if (!filename.startsWith(root + sep)) throw new Error("Invalid preview path");
    const properties = await stat(filename);
    if (!properties.isFile()) throw new Error("Missing file");
    response.writeHead(200, {
      "Content-Type": types[extname(filename)] ?? "application/octet-stream",
      "Content-Length": properties.size,
      "Cache-Control": "no-store",
    });
    if (request.method === "HEAD") response.end();
    else createReadStream(filename).pipe(response);
  } catch {
    response.writeHead(404).end("Not found");
  }
});
const port = Number(process.env.PERMIS_TEST_PORT || 4173);
server.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port + prefix));
