import type { Packet, SourceRef } from "./index";
import { rankKeywords, tokens } from "./lexical";

const modelHash =
  "fef2111c527618a8955b781587120e3ea232a085260b6a60d7e07020e34173c5";
// Bound the decoded response to the size of the pinned v1 binary.
const modelBytes = 7_956_036;
const width = 256;
type Match = { reference: SourceRef; title: string; text: string };
type Encoder = (text: string) => Float32Array;
export type ModelProgress = { received: number; total?: number };
type ProgressListener = (progress: ModelProgress) => void;
type ModelIssue = "offline" | "timeout" | "integrity" | "download";
class ModelIntegrityError extends Error {}

// A replacement query can join the same bounded download. Only the verified
// encoder is cached after completion. A query never enters this cache.
let cached: Promise<Encoder> | undefined;
let progress: ModelProgress | undefined;
const listeners = new Set<ProgressListener>();
function report(next: ModelProgress) {
  progress = next;
  for (const listener of listeners) listener(next);
}

// Local inference over the pinned, quantized English Model2Vec vocabulary.
// A failed or altered download never supplies vectors. No question, draft or
// packet text is sent to a server.
export async function loadEncoder(bytes: ArrayBuffer): Promise<Encoder> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== modelHash)
    throw new ModelIntegrityError("Embedding model identity changed.");
  const length = new DataView(bytes).getUint32(0, true);
  const start = 4 + Math.ceil(length / 4) * 4;
  const words: string[] = JSON.parse(
    new TextDecoder().decode(new Uint8Array(bytes, 4, length)),
  );
  const vocabulary = new Map(words.map((word, id) => [word, id]));
  const scales = new Float32Array(bytes, start, words.length);
  const rows = new Int8Array(bytes, start + words.length * 4);
  return (text) => {
    const vector = new Float32Array(width);
    const pieces =
      text
        .normalize("NFD")
        .toLowerCase()
        .replace(/\p{M}/gu, "")
        .match(/[\p{L}\p{N}]+|[^\s\p{C}]/gu) ?? [];
    for (const word of pieces) {
      if (word.length > 100) continue;
      // Greedy longest-match WordPiece. Discard unknown words as a whole.
      const ids: number[] = [];
      let i = 0;
      while (i < word.length) {
        let end = word.length;
        let id: number | undefined;
        while (end > i) {
          id = vocabulary.get((i ? "##" : "") + word.slice(i, end));
          if (id !== undefined) break;
          end--;
        }
        if (id === undefined) {
          ids.length = 0;
          break;
        }
        ids.push(id);
        i = end;
      }
      for (const id of ids)
        for (let k = 0; k < width; k++)
          vector[k] += scales[id] * rows[id * width + k];
    }
    const norm = Math.hypot(...vector);
    if (norm) for (let k = 0; k < width; k++) vector[k] /= norm;
    return vector;
  };
}
async function fetchEncoder(retry: boolean) {
  const response = await fetch("/models/potion-8m-v1.bin", {
    signal: AbortSignal.timeout(15000),
    credentials: "omit",
    cache: retry ? "reload" : "default",
  });
  if (!response.ok || !response.body) throw new Error("Model unavailable");
  // Content-Length can describe compressed bytes. The stream contains decoded
  // bytes, so report a fraction only when those units are comparable.
  const length = Number(response.headers.get("content-length"));
  const encoding = response.headers.get("content-encoding");
  const total =
    (!encoding || encoding === "identity") &&
    Number.isSafeInteger(length) &&
    length > 0
      ? length
      : undefined;
  const reader = response.body.getReader();
  const bytes = new Uint8Array(modelBytes);
  let received = 0;
  report({ received, total });
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (received + chunk.value.byteLength > bytes.length) {
      void reader.cancel().catch(() => {});
      throw new ModelIntegrityError("Model exceeds expected size.");
    }
    bytes.set(chunk.value, received);
    received += chunk.value.byteLength;
    report({ received, total: total && received <= total ? total : undefined });
  }
  if (received !== bytes.length)
    throw new ModelIntegrityError("Model size changed.");
  return loadEncoder(bytes.buffer);
}
export function rankPublicSources(
  { sources, metrics }: Pick<Packet, "sources" | "metrics">,
  query: string,
  encode?: Encoder,
): Match[] {
  const terms = [...new Set(tokens(query))];
  if (!terms.length || query.length > 200 || terms.length > 64) return [];
  const entries = sources.flatMap((s) =>
    s.spans.map((span) => ({
      reference: { source_id: s.id, span_id: span.id },
      title: s.title,
      passage_id: s.id + "/" + span.id,
      text: span.text,
    })),
  );
  // Help subgroup questions retrieve observations alongside proposal language.
  // Only the keyword index uses measurement metadata. Always encode and
  // display the original source span, never a label or an assessment.
  const indexed = entries.map(({ passage_id, text }) => {
    const row = metrics.find((metric) =>
      metric.source_refs.some(
        (ref) => ref.source_id + "/" + ref.span_id === passage_id,
      ),
    );
    const incomplete =
      row &&
      (row.unresolved > 0 ||
        !row.human_minutes ||
        Object.values(row.human_minutes).includes(null));
    const measures = row
      ? " " + row.slice + " quality outcomes performance"
      : "";
    const workload = /staff work|human minutes/i.test(text)
      ? " labor effort"
      : "";
    const gaps =
      incomplete || /remain unresolved|not captured/i.test(text)
        ? " missing unknown incomplete"
        : "";
    return { passage_id, text: text + measures + gaps + workload };
  });
  let lexical = rankKeywords(indexed, terms);
  // Without embeddings, financial questions may share no literal words with
  // the assumptions. Surface the related cost and capacity passages only.
  // These are still original source spans, never evidence of realized returns.
  if (
    !encode &&
    !lexical.some(({ score }) => score > 0) &&
    terms.some((term) =>
      ["revenue", "profit", "earnings", "savings", "roi"].includes(term),
    )
  ) {
    lexical = rankKeywords(
      indexed.filter(({ passage_id }) =>
        passage_id.startsWith("cost-assumptions/"),
      ),
      ["cost", "capacity", "cash"],
    );
  }
  const scores = new Map(lexical.map((row) => [row.passage_id, row.score]));
  const question = encode?.(query);
  const matches = entries
    .map((entry) => {
      const keyword = scores.get(entry.passage_id) ?? 0;
      const semantic =
        encode && question
          ? encode(entry.text).reduce((n, x, k) => n + x * question[k], 0)
          : 0;
      // Scores order excerpts only. They are never interpreted as model
      // confidence or support for a conclusion.
      return {
        entry,
        keyword,
        semantic,
        score: semantic + (0.35 * keyword) / (lexical[0]?.score || 1),
      };
    })
    .filter((x) => x.keyword > 0 || x.semantic >= 0.35)
    .sort(
      (a, b) =>
        b.score - a.score || (a.entry.passage_id < b.entry.passage_id ? -1 : 1),
    );
  return matches.slice(0, 5).map(({ entry: { reference, title, text } }) => ({
    reference,
    title,
    text,
  }));
}
export async function searchPublicEvidence(
  packet: Packet,
  query: string,
  signal: AbortSignal,
  onProgress?: ProgressListener,
  retry = false,
): Promise<{
  mode: "hybrid" | "keyword";
  results: Match[];
  issue?: ModelIssue;
}> {
  signal.throwIfAborted();
  let encode: Encoder | undefined;
  let issue: ModelIssue | undefined;
  const unsubscribe = () => {
    if (onProgress) listeners.delete(onProgress);
  };
  try {
    if (!cached && navigator.onLine === false) throw new Error("Offline");
    if (onProgress) {
      listeners.add(onProgress);
      signal.addEventListener("abort", unsubscribe, { once: true });
      if (progress) onProgress(progress);
    }
    cached ??= fetchEncoder(retry)
      .finally(() => {
        progress = undefined;
      })
      .catch((error) => {
        cached = undefined;
        throw error;
      });
    encode = await cached;
  } catch (error) {
    issue =
      error instanceof ModelIntegrityError
        ? "integrity"
        : navigator.onLine === false
          ? "offline"
          : error instanceof DOMException && error.name === "TimeoutError"
            ? "timeout"
            : "download";
  } finally {
    unsubscribe();
    signal.removeEventListener("abort", unsubscribe);
  }
  signal.throwIfAborted();
  return {
    mode: encode ? "hybrid" : "keyword",
    issue,
    results: rankPublicSources(packet, query, encode),
  };
}
