import { existsSync, readFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
import { attachRooms } from "./rooms";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
if (!existsSync(dist + "index.html"))
  throw new Error("Run npm run build before npm start.");
const { headers } = JSON.parse(
  readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
);
const serve = sirv(dist, {
  etag: true,
  setHeaders(response, path) {
    for (const { key, value } of headers[0].headers)
      response.setHeader(key, value);
    if (path.startsWith("/assets/"))
      response.setHeader(
        "Cache-Control",
        "public, max-age=31536000, immutable",
      );
  },
});
const server = createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }
  serve(request, response);
});

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
// A computer may have a private address but reject connections to it. Only
// advertise a network invite after reaching our own server on that interface.
let lanAddress: string | undefined;
attachRooms(server, () => lanAddress);
server.listen(port, host, () => {
  const local = host === "0.0.0.0" ? "localhost" : host;
  console.log(`Burrow Brawl at http://${local}:${port}/`);
  if (host !== "0.0.0.0") return;
  const interfaces = Object.values(networkInterfaces()).flat();
  const candidates = interfaces.filter(
    (info) =>
      info?.family === "IPv4" &&
      !info.internal &&
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(info.address),
  );
  for (const info of candidates) {
    if (!info) continue;
    const probe = request(
      {
        hostname: info.address,
        port,
        path: "/",
        method: "HEAD",
        timeout: 1200,
      },
      (response) => {
        response.resume();
        if (response.statusCode !== 200) return;
        lanAddress ??= info.address;
        console.log(`Network game at http://${info.address}:${port}/`);
      },
    );
    probe.on("timeout", () => probe.destroy());
    probe.on("error", () =>
      console.log("Network invite unavailable for this interface."),
    );
    probe.end();
  }
});
