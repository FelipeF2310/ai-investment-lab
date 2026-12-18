import { deadlineCommand, TASKS } from "./deadline-supervisor.mjs";

const usage = "Usage: deadline-cli.mjs init|status|checkpoint STAGE|acceptance STAGE|audit|watch|activate|cancel|resume|reconcile|complete --session ID [--task thursday-delivery-2026-12-03|thursday-canary] [--transcript-path ABSOLUTE] [--evidence PATH] [--status running|blocked|repair_pending|human_pending] [--reason TEXT] [--explicit-user-resume] [--follow]";
try {
  const [command, ...args] = process.argv.slice(2);
  if (!["init", "status", "checkpoint", "acceptance", "audit", "watch", "activate", "cancel", "resume", "reconcile", "complete"].includes(command)) throw new Error(usage);
  const options = { command, task: "thursday-delivery-2026-12-03" };
  if (["checkpoint", "acceptance"].includes(command)) options.stage = args.shift();
  let follow = false;
  const seen = new Set();
  while (args.length) {
    const flag = args.shift();
    if (seen.has(flag)) throw new Error(usage); seen.add(flag);
    if (flag === "--explicit-user-resume") { options.explicitUserResume = true; continue; }
    if (flag === "--follow") { follow = true; continue; }
    const key = { "--session": "session", "--task": "task", "--transcript-path": "transcriptPath", "--evidence": "evidence", "--status": "status", "--reason": "reason" }[flag];
    const value = args.shift();
    if (!key || !value || value.startsWith("--")) throw new Error(usage);
    options[key] = value;
  }
  if (!options.session || !Object.hasOwn(TASKS, options.task) || (follow && command !== "watch")) throw new Error(usage);
  do {
    process.stdout.write(`${JSON.stringify(await deadlineCommand(options), null, 2)}\n`);
    if (follow) await new Promise((accept) => setTimeout(accept, 50_000));
  } while (follow);
} catch (error) {
  process.stderr.write(`Deadline operation stopped: ${error.message}\n`);
  process.exitCode = 1;
}
