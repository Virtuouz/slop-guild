# Agent Guild

An interactive agent monitor for Netlify. One deployment serves a single trusted team. Any backend that can send JSON over HTTPS can publish updates. The village is fixed. No Git history, local session access, Codex installation, or AI provider key is needed.

## Try it locally

Use Node.js 22 or later. From the extracted folder, run the following commands.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:8787. In a second terminal run `npm run seed`. Choose **Runs**, enter the development read key printed by the first terminal, select **Find runs**, then **example-release**. The seed script sends three batches over 12 seconds. To see the changes again, rerun it. The local server uses temporary memory and public development credentials. Never expose it on a network.

## Deploy to Netlify

1. Put the contents of this folder at the root of a Git repository. Commit the lockfile, public folder, functions, lib, tests, examples and netlify.toml. Exclude node_modules and any secrets.
2. In Netlify, import that repository. The checked-in netlify.toml sets the command to `npm run build`, publish directory to `public`, and functions directory to `netlify/functions`. Deploy the whole project with the build pipeline. Uploading only public would omit the API.
3. Generate two independent values locally by running this command twice. Keep the values in a secret manager.

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

4. In Netlify site environment variables set **GUILD_READ_KEY** and **GUILD_WRITE_KEY**. Give them Functions access and configure them for production. Each must be at least 32 characters long. Keep both out of your repo, browser bundle and netlify.toml. Leave preview contexts without keys, or use an entirely separate site for testing. Redeploy after setting or rotating keys.
5. Set **GUILD_URL** to your HTTPS site origin and **GUILD_WRITE_KEY** in the trusted process sending events. Run `npm run seed` to verify a deployment, or integrate the client below. The example uses the local development server when GUILD_URL is omitted.
6. Open the site. Choose **Runs** and enter the read key. Select a run. Reloading or choosing **Disconnect** clears access from the active view. The public page always starts with fictional data. A read key is required to retrieve real data.

## Integrate an agent

Attach a reporter to the orchestrator's lifecycle callbacks, webhooks or structured logs. The API receives events and cannot discover agents on its own. Prefer a single trusted adapter over putting credentials in model prompts. Map the runner's session ID to runId, its thread ID to agentId and its parent thread to parentId. On task creation send name, title, role and initial status. On tool or phase changes send activity and now. On completion send status and done. Only populate next from a real plan. Use empty strings to clear obsolete summaries.

```js
import {createReporter} from './examples/client.mjs'
const report = createReporter({
  origin: process.env.GUILD_URL,
  writeKey: process.env.GUILD_WRITE_KEY,
  runId: 'release-42'
})
await report(
  {agentId:'lead', name:'Atlas', title:'Coordinate release'},
  {agentId:'qa', parentId:'lead', name:'Rook', title:'Test importer',
   activity:'test', status:'active', now:'Testing CSV input', next:'Review failures'}
)
await report({agentId:'qa', status:'done', done:'12 tests passed', now:'Report delivered', next:''})
```

The SDK uses built-in Node fetch. It reuses event IDs on transient retries. If a provider redelivers webhooks, supply a stable eventId derived from the provider event. Use a monotonic sequence per agent when producers can deliver out of order. Debounce rapid tool traffic and avoid making the agent wait on telemetry.

## HTTP contract
 
A machine-readable OpenAPI 3.1 definition is included at [public/openapi.yaml](public/openapi.yaml) and is served at /openapi.yaml after deployment. Set the server origin to your site when importing it into an API client.

All calls use the same endpoint. Send `Authorization: Bearer <key>` in the request header. The service uses server receipt time and accepts JSON only for writes.

| Method | URL | Key | Result |
| --- | --- | --- | --- |
| POST | /api/v1/guild | write | Persist 1–25 events for one run |
| GET | /api/v1/guild | read | List available run IDs |
| GET | /api/v1/guild?run=release-42 | read | Get a replay baseline and recent events |

```sh
curl --fail-with-body "$GUILD_URL/api/v1/guild" \
  -H "Authorization: Bearer $GUILD_WRITE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"runId":"release-42","events":[{"eventId":"qa-1","agentId":"qa","parentId":"lead","name":"Rook","role":"QA","title":"Test importer","sequence":1,"activity":"test","status":"active","done":"Prepared fixtures","now":"Running checks","next":"Review failures"}]}'
```

The top-level body contains runId and events. A new run is created by its first accepted event. Updates merge with the existing agent. Unknown event fields are rejected.

| Field | Meaning |
| --- | --- |
| runId, eventId, agentId | Required identifiers. Use 1–80 ASCII letters, digits, dots, underscores or hyphens, starting with a letter or digit. Event IDs must be unique within a run. |
| parentId | Same identifier format. Omit for a new lead, or pass null to detach. Parents may arrive later. Cycles are rejected. |
| sequence | Optional nonnegative safe integer. After the first numbered event, send a higher value for each subsequent event on that agent. |
| name, role, title | Display strings, maximum 48, 64 and 160 characters respectively. |
| status | active, blocked, idle, done, failed or retired. Default active. Remains until updated. retired takes the agent off the run and frees its place. A later event for the same agentId adds it again. |
| activity | coordinate, build, research, test, review, design or wait. Selects a location. Done agents return to the tavern. |
| done, now, next | Completed work, current update and next step. Each accepts up to 480 characters. |

A successful write returns runId, revision and results with a result of accepted, duplicate, stale or ignored per event. Retiring an agent the run does not hold is ignored. A duplicate is ignored while its ID is in the current window. Sequence checks still protect ordered agents after the window rolls over. A failed validation prevents the entire batch from being written. A successful read returns runId, revision, base and events. Start with the agent snapshots in base, then replace the corresponding agent on each event using event.agent. Each event includes its eventId and revision. Timestamps (agent.at) are Unix milliseconds. Send the previous ETag as If-None-Match for a 304 on an unchanged run.

Error codes include 400 for invalid fields, 401 for credentials, 404 for an unknown run, 409 for hierarchy, capacity or ordering conflicts, 413 for payloads exceeding 64 KiB, 415 for unsupported content types and 503 for unavailable storage, missing server configuration or contention. Retry transient failures with backoff and the same event IDs.

## Operations and limits

- The browser polls every five seconds while visible. It backs off after failures. Each open active tab can issue about 720 function requests per hour. Conditional responses save bandwidth, but still call the function and read storage.
- **Agents** searches by name, status, role or task. Click a character for details, or its parent link to traverse a team. The map shows one pinned agent and six more at a time. Switch groups for larger runs. The slider pauses and seeks through the last 200 updates. Playback skips idle gaps. **Latest** rejoins the feed.
- A site-wide Netlify Blobs store named agent-guild-v1 holds one document per run under runs/<runId>. A conditional write with a bounded retry loop protects concurrent updates. Each write reads and replaces that document, so batch frequent updates. This design is intended for task milestones and moderate concurrency. For sustained high-frequency streams, move to a transactional event store.
- A run can show 150 agents at once. When a new agent arrives at a full run, the done or failed agent that has been quiet longest is retired to make room. Only a run with 150 unfinished agents rejects new ones. Send status retired to take an agent off yourself. Retired agents leave the map, the list and the counts. Their earlier updates leave the timeline. Earlier events fold into one baseline snapshot per agent. Runs remain until removed from the store. There is no automatic expiration of runs and no tenant isolation. Use a new run ID per session. Remove expired runs through storage administration after writers stop.
- All read-key holders can view all runs and all write-key holders can modify any run. For mutually untrusted teams use separate deployments. Do not send secrets, hidden reasoning, raw tool output or personal data. Use concise, safe progress messages.
- The built-in demo is independent of the API. The local development store resets on restart. The production function uses the Netlify Blobs SDK. The test suite includes the SDK's local storage emulator.

## References

[Netlify Functions](https://docs.netlify.com/build/functions/api/) · [Environment variables](https://docs.netlify.com/build/functions/environment-variables/) · [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/)
