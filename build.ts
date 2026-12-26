import path from "node:path";
import { rm } from "node:fs/promises";
import { DATA_FILE } from "./shared.ts";
import { STATIC_FILES } from "./static-files.ts";

const root = import.meta.dir;
const dist = path.join(root, "dist");

await rm(dist, { recursive: true, force: true });

for (const file of [...STATIC_FILES, DATA_FILE]) {
  const destination = path.join(dist, file);
  await Bun.write(destination, Bun.file(path.join(root, file)));
}

console.log(`Copied ${STATIC_FILES.length + 1} files to dist/`);
