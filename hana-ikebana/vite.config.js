import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    // On Windows a video download can lock its path while Chromium finalizes the file.
    watch: { ignored: ['**/artifacts/**', '**/设计/**', '**/拾花.html'] },
  },
})
