import { milestoneCommand } from "./milestone-state.mjs";

const usage = "Usage: node scripts/milestone-cli.mjs init|status|cancel|resume|complete --session ID; record STAGE pending|running|completed|failed|blocked --session ID [--evidence PATH] [--blocker CODE]";
try {
  const [command, ...args] = process.argv.slice(2);
  if (!["init", "status", "record", "cancel", "resume", "complete"].includes(command)) throw new Error(usage);
  const options = { command };
  if (command === "record") { options.stage = args.shift(); options.status = args.shift(); }
  while (args.length) {
    const flag = args.shift();
    const key = { "--session": "session", "--evidence": "evidence", "--blocker": "blocker" }[flag];
    const value = args.shift();
    if (!key || !value || value.startsWith("--") || options[key]) throw new Error(usage);
    options[key] = value;
  }
  if (!options.session) throw new Error(usage);
  process.stdout.write(JSON.stringify(await milestoneCommand(options), null, 2) + "\n");
} catch (error) {
  process.stderr.write(`Milestone operation stopped: ${error.message}\n`);
  process.exitCode = 1;
}
