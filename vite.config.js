import { defineConfig } from "vite";

const buildId = process.env.GITHUB_SHA?.slice(0, 12) || Date.now().toString(36);

export default defineConfig({
  base: "/sebis-sight-reader/",
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
  },
});
