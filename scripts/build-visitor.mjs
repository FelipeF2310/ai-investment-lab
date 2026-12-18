import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(new URL("../web/package.json", import.meta.url));
const { build } = require("esbuild");
const Ajv = require("ajv/dist/2020.js").default;
const standalone = require("ajv/dist/standalone").default;
const target = resolve("web/showcase/.visitor");
await mkdir(target, { recursive: true });
// Compile the exact checked-in schema for the script policy on the public site.
await build({
  entryPoints: ["web/lib/domain/live-response.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: target + "/schema.cjs",
});
const { liveResultSchema } = require(target + "/schema.cjs");
const ajv = new Ajv({ strict: true, allErrors: true, code: { source: true } });
await build({
  entryPoints: ["web/lib/domain/visitor-question.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: target + "/question.cjs",
});
const { answerResultSchema } = require(target + "/question.cjs");
await build({
  entryPoints: ["web/lib/domain/pilot-analysis.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: target + "/pilot.cjs",
});
const { pilotResultSchema } = require(target + "/pilot.cjs");
await build({
  entryPoints: ["web/lib/domain/pilot-guide.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: target + "/guide.cjs",
});
const { guideResultSchema } = require(target + "/guide.cjs");
await build({
  entryPoints: ["web/lib/domain/pilot-recipe.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: target + "/recipe.cjs",
});
const { recipeSchema } = require(target + "/recipe.cjs");
ajv.addSchema(recipeSchema, "recipe");
ajv.addSchema(guideResultSchema, "guide");
ajv.addSchema(pilotResultSchema, "pilot");
ajv.addSchema(liveResultSchema, "review");
ajv.addSchema(answerResultSchema, "answer");
await writeFile(
  target + "/validator.cjs",
  standalone(ajv, {
    validateResult: "review",
    validateAnswer: "answer",
    validatePilot: "pilot",
    validateGuide: "guide",
    validateRecipe: "recipe",
  }),
);
// Only this function is packaged. Neither the app server nor any checkout,
// evaluator, credential file or storage initializer is a deployment input.
const result = await build({
  entryPoints: ["web/lib/server/visitor-endpoint.ts"],
  platform: "node",
  target: "node22",
  format: "esm",
  bundle: true,
  metafile: true,
  write: false,
  banner: {
    js: 'import {createRequire as __createRequire} from "node:module"; const require = __createRequire(import.meta.url);',
  },
  define: {
    VISITOR_INSTRUCTIONS: JSON.stringify(
      await readFile("prompts/evidence_review.md", "utf8"),
    ),
    VISITOR_CORRECTION: JSON.stringify(
      await readFile("prompts/targeted_repair.md", "utf8"),
    ),
  },
  outfile: target + "/review.mjs",
});
for (const file of Object.keys(result.metafile.inputs)) {
  if (
    !/^(web\/(lib\/(domain|server)|node_modules)\/|core\/|config\/demo-policy-v1\.json$|contracts\/|data\/demo\/(quality-regression|supported-pilot|missing-evidence)\.json$)/.test(
      file,
    )
  )
    throw Error("Unexpected function dependency: " + file);
}
await writeFile(target + "/review.mjs", result.outputFiles[0].contents);
