import path from "node:path";
import { rm } from "node:fs/promises";
import { renderPage } from "./render.ts";
import { DATA_FILE, parseDataFile } from "./shared.ts";
import { STATIC_FILES } from "./static-files.ts";

const root = import.meta.dir;
const dist = path.join(root, "dist");

await rm(dist, { recursive: true, force: true });

const payload = parseDataFile(await Bun.file(path.join(root, DATA_FILE)).text());

for (const file of [...STATIC_FILES, DATA_FILE, "_headers"]) {
  const destination = path.join(dist, file);
  if (file === "index.html") {
    const template = await Bun.file(path.join(root, file)).text();
    await Bun.write(destination, renderPage(template, payload));
  } else {
    await Bun.write(destination, Bun.file(path.join(root, file)));
  }
}

console.log(`Built ${STATIC_FILES.length + 2} files in dist/`);
