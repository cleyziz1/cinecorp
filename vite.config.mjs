import { cloudflare } from "@cloudflare/vite-plugin";
export default ({ mode }) => ({
  plugins: mode === "localapp" ? [] : [cloudflare()],
});
