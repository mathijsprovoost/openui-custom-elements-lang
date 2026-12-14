/// <reference types="node" />
import path from "node:path";
import { defineConfig } from "vite";

const ROOT = import.meta.dirname;
const SRC = path.resolve(ROOT, "../../src");

export default defineConfig({
  // The portfolio's CSS uses @custom-media (its own build runs postcss-preset-env)
  css: {
    lightningcss: { drafts: { customMedia: true } },
    transformer: "lightningcss",
  },
  // The package from its source, under the names an app imports it by
  resolve: {
    alias: [
      { find: /^openui-custom-elements-lang\/define$/, replacement: path.join(SRC, "define.ts") },
      { find: /^openui-custom-elements-lang$/, replacement: path.join(SRC, "index.ts") },
    ],
  },
  root: ROOT,
});
