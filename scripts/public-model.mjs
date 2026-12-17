// Build-time only. The model and source files are never read from a user path.
// Each file is pinned before use, including cached files and the MIT notice.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const revision = "bf8b056651a2c21b8d2565580b8569da283cab23";
const url =
  "https://huggingface.co/minishlab/potion-base-8M/resolve/" + revision + "/";
const dir = fileURLToPath(
  new URL("../.artifacts/public-demo/", import.meta.url),
);
const out = fileURLToPath(
  new URL("../web/showcase/public/models/", import.meta.url),
);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
await mkdir(dir, { recursive: true });
async function pinned(file, sha, source = url + file) {
  let data;
  try {
    data = await readFile(join(dir, file));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const response = await fetch(source, {
      signal: AbortSignal.timeout(90_000),
    });
    if (!response.ok) throw Error("Could not download " + file);
    data = Buffer.from(await response.arrayBuffer());
    if (hash(data) === sha)
      await writeFile(join(dir, file), data, { flag: "wx" });
  }
  if (hash(data) !== sha) throw Error("Unexpected bytes in " + file);
  return data;
}
const model = await pinned(
  "model.safetensors",
  "f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2",
);
const tokenizer = JSON.parse(
  await pinned(
    "tokenizer.json",
    "e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50",
  ),
);
const license = await pinned(
  "LICENSE",
  "b0214f148eceae739f916209e78cfe15712c4b810c8bc9d44b6c2d1d1616aab6",
  "https://raw.githubusercontent.com/MinishLab/model2vec/main/LICENSE",
);
const offset = 8 + Number(model.readBigUInt64LE());
const tensor = JSON.parse(model.subarray(8, offset)).embeddings;
const [count, width] = tensor.shape;
const words = Object.keys(tokenizer.model.vocab).sort(
  (a, b) => tokenizer.model.vocab[a] - tokenizer.model.vocab[b],
);
if (
  tensor.dtype !== "F32" ||
  width !== 256 ||
  count !== words.length ||
  model.length !== offset + count * width * 4 ||
  tokenizer.model.type !== "WordPiece"
)
  throw Error("Unexpected model format");
// Binary layout: UTF-8 vocab byte length, padded vocab, per-row float scale,
// signed 8-bit rows. Quantize per token to preserve relative token weighting.
const vocab = Buffer.from(JSON.stringify(words));
const start = 4 + Math.ceil(vocab.length / 4) * 4;
const bytes = Buffer.alloc(start + count * 4 + count * width);
bytes.writeUInt32LE(vocab.length);
vocab.copy(bytes, 4);
for (let i = 0; i < count; i++) {
  const base = offset + i * width * 4;
  let largest = 0;
  for (let k = 0; k < width; k++)
    largest = Math.max(largest, Math.abs(model.readFloatLE(base + k * 4)));
  const scale = largest / 127;
  bytes.writeFloatLE(scale, start + i * 4);
  for (let k = 0; k < width; k++)
    bytes.writeInt8(
      scale ? Math.round(model.readFloatLE(base + k * 4) / scale) : 0,
      start + count * 4 + i * width + k,
    );
}
if (
  hash(bytes) !==
  "fef2111c527618a8955b781587120e3ea232a085260b6a60d7e07020e34173c5"
)
  throw Error("Model conversion changed");
await mkdir(out, { recursive: true });
await writeFile(join(out, "potion-8m-v1.bin"), bytes);
await writeFile(
  join(out, "LICENSE.txt"),
  "minishlab/potion-base-8M (" +
    revision +
    ")\n" +
    url +
    "\nToken embeddings quantized to signed 8-bit rows for this demonstration.\n\n" +
    license.toString(),
);
console.info("Browser model", bytes.length, hash(bytes));
