import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
// Call from your agent runtime or webhook handler. A retry reuses the same event IDs.
export function createReporter({ origin, writeKey, runId }) {
  const target = new URL("/api/v1/guild", origin);
  if (!writeKey) throw Error("Missing write key");
  if (target.protocol !== "https:" && target.hostname !== "127.0.0.1")
    throw Error("Use HTTPS outside loopback");
  return async function report(...updates) {
    const events = updates.map((e) => ({
      ...e,
      eventId: e.eventId ?? randomUUID(),
    }));
    const body = JSON.stringify({ runId, events });
    for (let attempt = 0; attempt < 5; attempt++) {
      let response;
      try {
        response = await fetch(target, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + writeKey,
          },
          body,
          signal: AbortSignal.timeout(12000),
        });
      } catch (err) {
        if (attempt === 4) throw err;
      }
      if (response?.ok) return response.json();
      if (response && response.status < 500 && response.status !== 429)
        throw Error(await response.text());
      if (attempt === 4)
        throw Error("Update not confirmed. Check run before resending.");
      await sleep(
        Math.max(
          500 * 2 ** attempt,
          Number(response?.headers.get("retry-after") || 0) * 1000,
        ) +
          Math.random() * 250,
      );
    }
  };
}
