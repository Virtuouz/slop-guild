import test from "node:test";
import assert from "node:assert/strict";
import { handle } from "../lib/api.mjs";
import { memoryStore } from "../examples/store.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BlobsServer } from "@netlify/blobs/server";
import { getStore } from "@netlify/blobs";
import { config } from "../netlify/functions/guild.mjs";
const env = { GUILD_READ_KEY: "r".repeat(32), GUILD_WRITE_KEY: "w".repeat(32) };
const path = "https://example.invalid" + config.path;
const first = {
  eventId: "1",
  agentId: "main",
  name: "Atlas",
  title: "Build",
  now: "Starting",
};
function client(store = memoryStore()) {
  const api = (
    events,
    {
      runId = "release",
      key = events ? env.GUILD_WRITE_KEY : env.GUILD_READ_KEY,
      tag = "",
      settings = env,
    } = {},
  ) =>
    handle(
      new Request(path + (events || !runId ? "" : "?run=" + runId), {
        method: events ? "POST" : "GET",
        headers: {
          authorization: "Bearer " + key,
          "content-type": "application/json",
          "if-none-match": tag,
        },
        body: events ? JSON.stringify({ runId, events }) : undefined,
      }),
      () => store,
      settings,
    );
  return api;
}
test("default deny and separate reader/writer privileges", async () => {
  const api = client();
  assert.equal((await api(null, { settings: {} })).status, 503);
  assert.equal((await api(null, { key: env.GUILD_WRITE_KEY })).status, 401);
  assert.equal((await api([first], { key: env.GUILD_READ_KEY })).status, 401);
  assert.equal((await api(null, { key: "" })).status, 401);
  assert.equal((await api(null)).status, 404);
});
test("reject invalid batches, unknown fields, oversize and hierarchy cycles", async () => {
  const api = client();
  for (let ev of [
    { ...first, status: "unknown" },
    { ...first, activity: "constructor" },
    { ...first, agentId: "../a" },
    { ...first, unknown: true },
    { ...first, title: "a".repeat(161) },
  ])
    assert.equal((await api([ev])).status, 400);
  assert.equal((await api([first], { runId: "bad/id" })).status, 400);
  assert.equal((await api([{ ...first, now: "a".repeat(66000) }])).status, 413);
  assert.equal(
    (
      await api([
        { ...first, parentId: "sub" },
        { agentId: "sub", parentId: "main", eventId: "2" },
      ])
    ).status,
    409,
  );
  assert.equal((await api(null)).status, 404);
});
test("merge partial updates, dedupe and keep replay immutable", async () => {
  const api = client();
  const patch = { agentId: "main", eventId: "2", now: "Next" };
  let res = await (await api([first, patch, patch])).json();
  assert.deepEqual(
    res.results.map((r) => r.result),
    ["accepted", "accepted", "duplicate"],
  );
  const read = await api(null),
    data = await read.json();
  assert.equal(data.events[0].agent.now, "Starting");
  assert.equal(data.events[1].agent.name, "Atlas");
  assert.equal(
    (await api(null, { tag: read.headers.get("etag") })).status,
    304,
  );
  assert.equal((await api(null, { runId: "other" })).status, 404);
});
test("optional monotonic sequence prevents old events reverting state", async () => {
  const api = client();
  let result = await (
    await api([
      { ...first, sequence: 8 },
      { ...first, eventId: "old", sequence: 7 },
    ])
  ).json();
  assert.equal(result.results[1].result, "stale");
  assert.equal((await api([{ ...first, eventId: "oops" }])).status, 409);
});
test("simultaneous agents retry conditional updates", async () => {
  const api = client();
  const writes = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      api([{ ...first, agentId: "a" + i, eventId: "e" + i }]),
    ),
  );
  assert.ok(writes.every((r) => r.ok));
  assert.equal((await (await api(null)).json()).events.length, 12);
});
test("replay retains baseline for inactive agents", async () => {
  const api = client();
  await api([first]);
  for (let j = 0; j < 9; j++)
    await api(
      Array.from({ length: 25 }, (_, i) => ({
        agentId: "child",
        parentId: "main",
        eventId: "e" + (i + j * 25),
      })),
    );
  const d = await (await api(null)).json();
  assert.equal(d.events.length, 200);
  assert.equal(d.base[0].agentId, "main");
  assert.equal(d.revision, 226);
});
test("retired agents leave the run and free their place", async () => {
  const api = client();
  await api([first, { agentId: "child", parentId: "main", eventId: "c1" }]);
  let res = await (
    await api([
      { agentId: "child", eventId: "c2", status: "retired", done: "Stopped" },
      { agentId: "ghost", eventId: "g1", status: "retired" },
    ])
  ).json();
  assert.deepEqual(
    res.results.map((r) => r.result),
    ["accepted", "ignored"],
  );
  let d = await (await api(null)).json();
  assert.equal(d.events.at(-1).agent.status, "retired");
  assert.equal(d.events.at(-1).agent.done, "Stopped");
  // The same id may report again and comes back as a new agent.
  res = await (await api([{ agentId: "child", eventId: "c3" }])).json();
  assert.equal(res.results[0].result, "accepted");
  // Once its events have left the window the baseline forgets a retired agent.
  await api([{ agentId: "child", eventId: "c4", status: "retired" }]);
  for (let j = 0; j < 9; j++)
    await api(
      Array.from({ length: 25 }, (_, i) => ({
        agentId: "main",
        eventId: "m" + (i + j * 25),
      })),
    );
  d = await (await api(null)).json();
  assert.deepEqual(
    d.base.map((a) => a.agentId),
    ["main"],
  );
  assert.ok(d.events.every((e) => e.agent.agentId === "main"));
});
test("a full run retires its longest finished agent for a newcomer", async () => {
  const api = client();
  const batch = (from, n, extra = {}) =>
    api(
      Array.from({ length: n }, (_, i) => ({
        agentId: "a" + (from + i),
        eventId: "e" + (from + i) + (extra.status || ""),
        ...extra,
      })),
    );
  for (let j = 0; j < 6; j++) assert.ok((await batch(j * 25, 25)).ok);
  // 150 unfinished agents: nobody can be retired for the newcomer.
  let res = await api([{ agentId: "late", eventId: "late1" }]);
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /unfinished/);
  // Updates to agents already on the run are still accepted.
  assert.ok((await api([{ agentId: "a7", eventId: "u7", now: "Still here" }])).ok);
  await api([{ agentId: "a3", eventId: "d3", status: "done" }]);
  await new Promise((r) => setTimeout(r, 5));
  await api([{ agentId: "a9", eventId: "d9", status: "failed" }]);
  res = await api([{ agentId: "late", eventId: "late2" }]);
  assert.equal(res.status, 200);
  const d = await (await api(null)).json();
  const rows = new Map(d.base.map((a) => [a.agentId, a]));
  for (const e of d.events)
    if (e.agent.status === "retired") rows.delete(e.agent.agentId);
    else rows.set(e.agent.agentId, e.agent);
  assert.equal(rows.size, 150);
  assert.ok(!rows.has("a3") && rows.has("a9") && rows.has("late"));
});
test("Netlify Blobs local SDK integration", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "guild-test-"));
  const server = new BlobsServer({ directory, token: "test-only" });
  const { port } = await server.start();
  t.after(async () => {
    await server.stop();
    await rm(directory, { recursive: true, force: true });
  });
  delete process.env.NETLIFY_BLOBS_CONTEXT;
  delete globalThis.netlifyBlobsContext;
  const store = getStore({
    name: "guild-test",
    apiURL: "http://127.0.0.1:" + port,
    token: "test-only",
    siteID: "test",
    consistency: "strong",
    fetch: (url, init) => {
      assert.ok(["127.0.0.1", "localhost"].includes(new URL(url).hostname));
      return fetch(url, init);
    },
  });
  const api = client(store);
  assert.equal((await api([first])).status, 200);
  assert.equal(
    (await api([{ agentId: "sub", parentId: "main", eventId: "2" }])).status,
    200,
  );
  assert.equal((await (await api(null)).json()).events.length, 2);
  assert.deepEqual((await (await api(null, { runId: "" })).json()).runs, [
    "release",
  ]);
  assert.equal(
    (await store.setJSON("runs/release", {}, { onlyIfNew: true })).modified,
    false,
  );
});
