import { timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const send = (body, status = 200, extra = {}) =>
  Response.json(body, { status, headers: { ...headers, ...extra } });
const id = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
const fields = {
  name: 48,
  role: 64,
  title: 160,
  done: 480,
  now: 480,
  next: 480,
};
const keys = new Set([
  "eventId",
  "agentId",
  "parentId",
  "status",
  "activity",
  "sequence",
  ...Object.keys(fields),
]);
const statuses = ["active", "blocked", "idle", "done", "failed", "retired"];
const limit = 150;
const activities = [
  "coordinate",
  "build",
  "research",
  "test",
  "review",
  "design",
  "wait",
];
class Invalid extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function check(ok, message, status) {
  if (!ok) throw new Invalid(message, status);
}
function validID(v) {
  return typeof v === "string" && id.test(v);
}
function validate(e) {
  check(
    e && typeof e === "object" && !Array.isArray(e),
    "Expected an event object",
  );
  check(
    Object.keys(e).every((k) => keys.has(k)),
    "Unknown event property",
  );
  check(validID(e.eventId) && validID(e.agentId), "Invalid eventId or agentId");
  check(e.parentId == null || validID(e.parentId), "Invalid parentId");
  check(e.parentId !== e.agentId, "Agent cannot be its own parent");
  check(
    e.sequence === undefined ||
      (Number.isSafeInteger(e.sequence) && e.sequence >= 0),
    "Invalid sequence",
  );
  check(
    e.status === undefined || statuses.includes(e.status),
    "Invalid status",
  );
  check(
    e.activity === undefined || activities.includes(e.activity),
    "Invalid activity",
  );
  for (const [k, len] of Object.entries(fields))
    if (k in e)
      check(
        typeof e[k] === "string" &&
          e[k].length <= len &&
          (!["name", "title"].includes(k) || e[k].trim()),
        "Invalid " + k + " (max " + len + ")",
      );
  return e;
}
// Record an event and fold the oldest one into the replay baseline.
// A retired snapshot removes its agent from the baseline instead.
function record(state, eventId, agent) {
  state.revision++;
  state.events.push({ eventId, revision: state.revision, agent });
  if (state.events.length > 200) {
    let old = state.events.shift().agent;
    let i = state.base.findIndex((a) => a.agentId === old.agentId);
    if (old.status === "retired") {
      if (i >= 0) state.base.splice(i, 1);
    } else if (i < 0) state.base.push(old);
    else state.base[i] = old;
  }
}
// Take an agent off the run. Its place becomes free and readers drop it.
function retire(state, prev, eventId, patch = {}) {
  state.agents.splice(state.agents.indexOf(prev), 1);
  record(state, eventId, { ...prev, ...patch, status: "retired", at: Date.now() });
}
function append(state, e) {
  if (state.events.some((v) => v.eventId === e.eventId)) return "duplicate";
  let prev = state.agents.find((a) => a.agentId === e.agentId);
  if (e.status === "retired" && !prev) return "ignored";
  if (prev?.sequence !== undefined) {
    check(e.sequence !== undefined, "Missing sequence for ordered agent", 409);
    if (e.sequence <= prev.sequence) return "stale";
  }
  const { eventId, ...patch } = e;
  if (e.status === "retired") {
    retire(state, prev, eventId, patch);
    return "accepted";
  }
  if (!prev && state.agents.length >= limit) {
    // Make room by retiring the finished agent that has been quiet longest.
    let oldest = state.agents
      .filter((a) => a.status === "done" || a.status === "failed")
      .sort((a, b) => a.at - b.at)[0];
    check(
      oldest,
      "This run is full of unfinished agents. Retire some or start another run.",
      409,
    );
    retire(state, oldest, "auto-retire-" + (state.revision + 1));
  }
  const at = Date.now();
  let agent = {
    name: e.agentId,
    role: "Agent",
    status: "active",
    activity: "coordinate",
    title: "Awaiting task",
    done: "",
    now: "",
    next: "",
    parentId: null,
    ...prev,
    ...patch,
    at,
  };
  let seen = new Set([agent.agentId]),
    p = agent.parentId;
  while (p) {
    check(!seen.has(p), "Parent cycle", 409);
    seen.add(p);
    p = state.agents.find((a) => a.agentId === p)?.parentId;
  }
  if (prev) state.agents[state.agents.indexOf(prev)] = agent;
  else state.agents.push(agent);
  record(state, eventId, agent);
  return "accepted";
}
async function write(store, key, runId, events) {
  for (let n = 0; n < 8; n++) {
    const row = await store.getWithMetadata(key, { type: "json" });
    const state = row?.data ?? {
      runId,
      revision: 0,
      agents: [],
      events: [],
      base: [],
    };
    const results = events.map((e) => ({
      eventId: e.eventId,
      result: append(state, e),
    }));
    if (!results.some((r) => r.result === "accepted"))
      return send({ runId, revision: state.revision, results });
    const outcome = await store.setJSON(
      key,
      state,
      row ? { onlyIfMatch: row.etag } : { onlyIfNew: true },
    );
    if (outcome.modified)
      return send({ runId, revision: state.revision, results });
    await delay(Math.random() * Math.min(500, 20 * 2 ** n));
  }
  return send(
    { error: "Concurrent updates. Retry with the same event IDs." },
    503,
    { "Retry-After": "1" },
  );
}
export async function handle(request, storage, env) {
  try {
    const { method } = request;
    if (!["GET", "POST"].includes(method))
      return send({ error: "Method not allowed" }, 405, { Allow: "GET, POST" });
    const { GUILD_READ_KEY: r, GUILD_WRITE_KEY: w } = env;
    check(
      [r, w].every(
        (k) => typeof k === "string" && k.length >= 32 && k.trim() === k,
      ) && r !== w,
      "Configure two distinct Guild keys of at least 32 characters.",
      503,
    );
    let provided = Buffer.from(request.headers.get("authorization") || ""),
      expected = Buffer.from("Bearer " + (method === "GET" ? r : w));
    check(
      provided.length === expected.length &&
        timingSafeEqual(provided, expected),
      "Invalid credential",
      401,
    );
    const url = new URL(request.url),
      run = url.searchParams.get("run");
    if (method === "GET") {
      const store = storage();
      if (run === null) {
        const { blobs } = await store.list();
        return send({
          runs: blobs
            .filter((b) => b.key.startsWith("runs/"))
            .map((b) => b.key.slice(5))
            .filter(validID)
            .sort(),
        });
      }
      check(validID(run), "Invalid run");
      const row = await store.getWithMetadata("runs/" + run, { type: "json" });
      check(row, "Run not found", 404);
      const { runId, revision, base, events } = row.data;
      const tag = '"' + revision + '"';
      if (request.headers.get("if-none-match") === tag)
        return new Response(null, {
          status: 304,
          headers: { ...headers, etag: tag },
        });
      return send({ runId, revision, base, events }, 200, { etag: tag });
    }
    check(
      request.headers.get("content-type")?.split(";")[0].trim() ===
        "application/json",
      "Use application/json",
      415,
    );
    const bytes = await request.arrayBuffer();
    check(bytes.byteLength <= 65536, "Maximum request size is 64 KiB", 413);
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new Invalid("Invalid JSON");
    }
    check(validID(body?.runId), "Invalid runId");
    check(
      Array.isArray(body.events) &&
        body.events.length >= 1 &&
        body.events.length <= 25,
      "Provide 1–25 events",
    );
    return await write(
      storage(),
      "runs/" + body.runId,
      body.runId,
      body.events.map(validate),
    );
  } catch (e) {
    if (e instanceof Invalid) return send({ error: e.message }, e.status);
    return send(
      { error: "Storage unavailable. Retry with the same event IDs." },
      503,
      { "Retry-After": "3" },
    );
  }
}
