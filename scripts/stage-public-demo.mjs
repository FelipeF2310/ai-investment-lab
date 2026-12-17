// Never point the hosting CLI at the working tree. Start with an empty
// temporary directory and accept only files from the static export.
import {
  mkdtemp,
  mkdir,
  copyFile,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import { createHash } from "node:crypto";

const root = fileURLToPath(new URL("../web/showcase/out/", import.meta.url));
const visitor = process.argv[2] === "--visitor";
if (process.argv.length !== (visitor ? 3 : 2))
  throw Error("Use --visitor only with the visitor build");
const entry = await readFile(join(root, "index.html"), "utf8");
if (entry.includes("liveBinding") !== visitor)
  throw Error("Mismatched static/visitor build. Rebuild the requested mode.");
const directory = join(
  await mkdtemp(join(tmpdir(), "lab-release-")),
  "ai-investment-lab-felipe",
);
const allowed = [
  /^(?:index|_not-found)\.(?:html|txt)$/,
  /^404\.html$/,
  /^(?:_not-found\/)?__next\.[\w.-]+\.txt$/,
  /^_next\/static\/[\w-]+\/[\w-]+\.(js|css)$/,
  /^models\/(?:LICENSE\.txt|potion-8m-v1\.bin)$/,
];
const required = new Set([
  "404.html",
  "index.html",
  "models/LICENSE.txt",
  "models/potion-8m-v1.bin",
]);
for (const file of await readdir(root, {
  recursive: true,
  withFileTypes: true,
})) {
  if (file.isDirectory()) continue;
  const path = join(file.parentPath, file.name);
  const name = relative(root, path).split("\\").join("/");
  if (!file.isFile() || !allowed.some((regex) => regex.test(name)))
    throw Error("Unexpected public file: " + name);
  const bytes = await readFile(path);
  if (name.endsWith(".bin")) {
    if (
      createHash("sha256").update(bytes).digest("hex") !==
      "fef2111c527618a8955b781587120e3ea232a085260b6a60d7e07020e34173c5"
    )
      throw Error("Unexpected public model");
  } else if (
    /\/Users\/|\.artifacts\/|fixtures\/document-corpus|OPENAI_API_KEY|api\.openai\.com|sk-proj-|BEGIN PRIVATE KEY/.test(
      bytes.toString(),
    )
  )
    throw Error("Unexpected content in " + name);
  required.delete(name);
  const destination = join(directory, name);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(path, destination);
}
if (required.size) throw Error("Incomplete export");
await copyFile(join(root, "../vercel.json"), join(directory, "vercel.json"));
if (visitor) {
  // Ship only the isolated server entry. It reads configuration at invocation.
  const bundle = await readFile(join(root, "../.visitor/review.mjs"));
  if (
    /\/Users\/|fixtures\/document-corpus|\.artifacts\/|data\/example-reviews|sk-proj-|BEGIN (?:RSA |EC )?PRIVATE KEY-----(?:\\[rn]|\s)*[a-zA-Z0-9+/]{16}|evaluation\/expected/.test(
      bundle.toString(),
    )
  )
    throw Error("Unexpected content in visitor function");
  await mkdir(join(directory, "api"));
  await writeFile(join(directory, "api/review.js"), bundle);
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      engines: { node: "24.x" },
    }),
  );
  const hosting = JSON.parse(
    await readFile(join(directory, "vercel.json"), "utf8"),
  );
  hosting.functions = { "api/review.js": { maxDuration: 40 } };
  await writeFile(join(directory, "vercel.json"), JSON.stringify(hosting));
}
console.log(directory);
