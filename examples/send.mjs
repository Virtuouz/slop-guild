import { createReporter } from "./client.mjs";
import { setTimeout as sleep } from "node:timers/promises";
const report = createReporter({
  origin: process.env.GUILD_URL || "http://127.0.0.1:8787",
  writeKey: process.env.GUILD_URL
    ? process.env.GUILD_WRITE_KEY
    : "local-demo-writer-0000000000000000",
  runId: process.env.GUILD_RUN || "example-release",
});
console.log(
  await report(
    {
      agentId: "lead",
      name: "Atlas",
      role: "Coordinator",
      title: "Coordinate release",
      now: "Assigning the work",
      next: "Review results",
    },
    {
      agentId: "dev",
      parentId: "lead",
      name: "Ember",
      role: "Engineer",
      title: "Build importer",
      activity: "build",
      now: "Mapping columns",
    },
    {
      agentId: "qa",
      parentId: "dev",
      name: "Rook",
      role: "Tester",
      title: "Verify import",
      activity: "test",
      status: "blocked",
      now: "Waiting on the build",
    },
  ),
);
await sleep(6000);
console.log(
  await report(
    {
      agentId: "dev",
      done: "Built the importer",
      activity: "review",
      now: "Reviewing edge cases",
    },
    {
      agentId: "qa",
      status: "active",
      now: "Running test suite",
      next: "Send report",
    },
  ),
);
await sleep(6000);
console.log(
  await report(
    {
      agentId: "qa",
      status: "done",
      done: "All samples passed",
      now: "Report sent",
      next: "",
    },
    {
      agentId: "lead",
      activity: "review",
      now: "Reviewing test results",
      next: "Prepare release",
    },
  ),
);
