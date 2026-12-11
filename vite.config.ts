import { defineConfig, type HttpServer } from "vite";
import { tsImport } from "tsx/esm/api";
import { readFileSync } from "node:fs";
const hostConfig = JSON.parse(
  readFileSync(new URL("./vercel.json", import.meta.url), "utf8"),
);

async function enableRooms({ httpServer }: { httpServer: HttpServer | null }) {
  if (!httpServer) return;
  const { attachRooms }: typeof import("./server/rooms.ts") = await tsImport(
    "./server/rooms.ts",
    import.meta.url,
  );
  attachRooms(httpServer);
}

export default defineConfig({
  plugins: [
    {
      name: "burrow-rooms",
      configureServer: enableRooms,
      configurePreviewServer: enableRooms,
    },
  ],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
    headers: Object.fromEntries(
      hostConfig.headers[0].headers.map((h: { key: string; value: string }) => [
        h.key,
        h.value,
      ]),
    ),
  },
  build: { sourcemap: false, target: "es2022" },
});
