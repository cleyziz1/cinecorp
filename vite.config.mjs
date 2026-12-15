import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import { cloudflare } from "@cloudflare/vite-plugin";
export default ({ mode }) => ({
  plugins:
    mode === "localapp"
      ? [
          {
            name: "cinecorp-sync-extension",
            generateBundle() {
              const files = Object.fromEntries(
                ["manifest.json", "player.js", "installed.js"].map((name) => [
                  name,
                  readFileSync(new URL("./extension/" + name, import.meta.url)),
                ]),
              );
              this.emitFile({
                type: "asset",
                fileName: "cinecorp-sync.zip",
                source: zipSync(files),
              });
            },
          },
        ]
      : [cloudflare()],
});
