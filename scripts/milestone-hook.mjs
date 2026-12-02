import { handleHook } from "./milestone-state.mjs";

// Native Stop/Interrupt JSON only. Never execute text from the transcript.
let bytes = "";
try {
  for await (const chunk of process.stdin) {
    bytes += chunk;
    if (Buffer.byteLength(bytes) > 64 * 1024) throw new Error("Hook payload too large");
  }
  process.stdout.write(JSON.stringify(await handleHook(JSON.parse(bytes))) + "\n");
} catch { process.stdout.write("{}\n"); }
