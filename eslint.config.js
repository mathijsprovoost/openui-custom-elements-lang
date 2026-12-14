import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["coverage/", "dist/", "examples/*/dist/", "temp/"]),
  js.configs.recommended,
  tseslint.configs.recommended,
]);
