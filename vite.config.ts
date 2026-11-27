/**
 * Vite config: builds and serves the UI (everything under src/).
 *
 * Tauri runs `npm run dev` and loads http://localhost:1420 into the app window
 * (see src-tauri/tauri.conf.json), so the port here must match that file.
 * Vitest reads the `test` section of this same file.
 */
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

/** Must equal `devUrl` in src-tauri/tauri.conf.json. */
const DEV_PORT = 1420;

export default defineConfig({
  plugins: [react()],
  // Keep Rust compiler output visible in the same terminal instead of clearing it.
  clearScreen: false,
  server: {
    port: DEV_PORT,
    // Fail loudly instead of silently picking another port that Tauri would not find.
    strictPort: true,
    // Rust files are rebuilt by Tauri, not Vite, so don't watch them.
    watch: { ignored: ["**/src-tauri/**"] },
  },
  test: {
    // Our UI tests cover plain logic files, so they run in Node without a browser.
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
