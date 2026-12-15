// Mapa sintético para a suíte offline. Nunca escreve no mapa da instalação.
import { registerHooks } from "node:module";
import films from "./src/films.json" with { type: "json" };

const streams = Object.fromEntries(
  films.map(({ id }) => [id, "/api/videos/fixture_" + id + "/stream"]),
);
const target = new URL("./catalog-runtime.mjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./streams.json" && context.parentURL === target)
      return {
        shortCircuit: true,
        url:
          "data:application/json," +
          encodeURIComponent(JSON.stringify(streams)),
      };
    return next(specifier, context);
  },
});
