import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker.js" with { type: "cf-worker" };
export default defineConfig(({ mode }) => ({
  worker: {
    name: "cinecorp",
    compatibilityDate: "2026-12-01",
    entrypoint,
    workersDev: true,
    previewUrls: false,
    exports: {
      Account: exports.durableObject({ storage: "sqlite" }),
      Room: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      MEDIA:
        mode === "production"
          ? bindings.worker({ worker: "cine-pomp" })
          : undefined,
      LIMIT: bindings.rateLimit({
        namespace: "72418",
        simple: { limit: 12, period: 60 },
      }),
    },
  },
}));
