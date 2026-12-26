// Serves the built web app to the browser tests: `vite preview` with the config of the web package, but without compression.
// Browser and server run on one machine, where `vite preview` packed every file again for each request: 94 of 1,825 CPU seconds
// in one part of the screen checks, 52 without it (issue 3309). Lighthouse measures the transfer and keeps `vite preview`.
// Usage: node tools/workflow/gate-run/web-preview.mjs <port>
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isEntryPoint } from "../../check/shared/entry-point.mjs";

const WEB = fileURLToPath(new URL("../../../packages/web/", import.meta.url));

/** Drops the wish for a packed answer before the compression of Vite reads it. */
export const plainAnswers = {
  name: "pflanzendex-plain-answers",
  configurePreviewServer(server) {
    server.middlewares.use((request, _response, next) => {
      delete request.headers["accept-encoding"];
      next();
    });
  },
};

/** Starts the preview server. A taken port is an error (`strictPort`), so an old build is never tested. */
export async function startPreview(port, options = {}) {
  // Vite belongs to the web package, so it is resolved from there.
  const vite = createRequire(`${WEB}package.json`).resolve("vite");
  const { preview } = await import(pathToFileURL(vite).href);
  return preview({
    root: WEB,
    ...options,
    plugins: [plainAnswers],
    preview: { port, strictPort: true },
  });
}

if (isEntryPoint(import.meta.url)) {
  const port = Number(process.argv[2]);
  if (!Number.isInteger(port) || port <= 0) throw new Error("usage: web-preview.mjs <port>");
  process.chdir(WEB);
  (await startPreview(port)).printUrls();
}
