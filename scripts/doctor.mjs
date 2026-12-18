import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

export function parseScope(args) {
  if (args.length === 0) return "full";
  if (args.length === 2 && args[0] === "--scope" && ["core", "web", "full"].includes(args[1])) {
    return args[1];
  }
  throw new Error("Usage: --scope core|web|full (default: full)");
}

const json = async (path) => JSON.parse(await readFile(path, "utf8"));

export async function inspectReadiness(root, scope = "full") {
  const checks = [{
    id: "node",
    status: Number(process.versions.node.split(".")[0]) >= 22 ? "ready" : "blocked",
    detail: `Node ${process.versions.node}; requires >=22, CI uses 24.`,
  }];
  if (scope === "core") return checks;

  try {
    const manifest = await json(resolve(root, "web/package.json"));
    const lock = await json(resolve(root, "web/package-lock.json"));
    const declared = { ...manifest.dependencies, ...manifest.devDependencies };
    const locked = { ...lock.packages?.[""]?.dependencies, ...lock.packages?.[""]?.devDependencies };
    const names = [...new Set([...Object.keys(declared), ...Object.keys(locked)])];
    if (names.some((name) => declared[name] !== locked[name])) {
      throw new Error("web/package.json and package-lock.json disagree; reconcile the lockfile first.");
    }
    const mismatches = [];
    for (const name of names) {
      try {
        const installed = await json(resolve(root, "web/node_modules", name, "package.json"));
        if (installed.version !== lock.packages[`node_modules/${name}`]?.version) mismatches.push(name);
      } catch { mismatches.push(name); }
    }
    if (mismatches.length) throw new Error(`Missing or mismatched installed packages: ${mismatches.join(", ")}. Run npm ci --prefix web.`);
    checks.push({
      id: "web_dependencies", status: "ready",
      detail: "Manifest matches lock and installed direct package versions. Use npm ci --prefix web for a clean locked installation; this is not a package-integrity audit.",
    });
  } catch (error) {
    checks.push({ id: "web_dependencies", status: "blocked", detail: error.message });
  }

  if (checks.find((check) => check.id === "web_dependencies").status !== "ready") {
    checks.push({ id: "browser", status: "blocked", detail: "Playwright launch not attempted: web dependencies are unavailable." });
    return checks;
  }
  let browser;
  try {
    const require = createRequire(resolve(root, "web/package.json"));
    const { chromium } = require("@playwright/test");
    browser = await chromium.launch({ headless: true, timeout: 15_000 });
    checks.push({ id: "browser", status: "ready", detail: "Pinned Playwright Chromium launched headlessly; no application journey was run." });
  } catch (error) {
    checks.push({
      id: "browser", status: "blocked",
      detail: `${error.message.slice(0, 1600)}\nInstall the pinned browser with: cd web && npx playwright install chromium. CI also installs system dependencies.`,
    });
  } finally {
    if (browser) await browser.close();
  }
  return checks;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const scope = parseScope(process.argv.slice(2));
    const checks = await inspectReadiness(repositoryRoot, scope);
    for (const check of checks) console.log(`${check.status.toUpperCase()} ${check.id}: ${check.detail}`);
    console.log("Readiness only. This command installs nothing and does not call a model.");
    process.exitCode = checks.some((check) => check.status !== "ready") ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
