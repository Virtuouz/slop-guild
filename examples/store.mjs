// Minimal atomic store for ephemeral development and deterministic contention tests.
export function memoryStore() {
  const rows = new Map();
  return {
    async list({ prefix = "" } = {}) {
      return {
        blobs: Array.from(rows.keys())
          .filter((k) => k.startsWith(prefix))
          .map((key) => ({ key })),
      };
    },
    async getWithMetadata(key) {
      return structuredClone(rows.get(key) ?? null);
    },
    async setJSON(key, data, options) {
      const previous = rows.get(key);
      if (
        options.onlyIfNew ? !!previous : previous?.etag !== options.onlyIfMatch
      )
        return { modified: false };
      const etag = String(data.revision);
      rows.set(key, { data: structuredClone(data), etag });
      return { modified: true, etag };
    },
  };
}
