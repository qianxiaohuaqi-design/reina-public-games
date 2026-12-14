import {defineConfig} from "vite";

export default defineConfig({
  base: "/ceramics/",
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/src/modes/") || id.endsWith("/core/npc-visitor-manager.js")) return "shop";
        }
      }
    }
  }
});
