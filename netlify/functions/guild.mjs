import { getStore } from "@netlify/blobs";
import { handle } from "../../lib/api.mjs";
export const config = { path: "/api/v1/guild" };
export default async function guild(request) {
  return handle(
    request,
    () => getStore({ name: "agent-guild-v1", consistency: "strong" }),
    process.env,
  );
}
