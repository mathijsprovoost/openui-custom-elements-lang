/// <reference types="node" />
import path from "node:path";
import { defineConfig } from "vitest/config";

const SRC = path.resolve(import.meta.dirname, "src");

export default defineConfig({
  // The replay example imports the package by its name
  resolve: {
    alias: [
      { find: /^openui-custom-elements-lang\/define$/, replacement: path.join(SRC, "define.ts") },
      { find: /^openui-custom-elements-lang$/, replacement: path.join(SRC, "index.ts") },
    ],
  },
  test: {
    environment: "happy-dom",
    include: ["test/**/*.test.ts"],
  },
});
