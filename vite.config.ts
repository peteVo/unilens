import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { localStatus } from "./scripts/local-server";
import { createMappedOriginalHandler } from "./scripts/mapped-original";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "gobbler-local-status",
      configureServer(server) {
        server.middlewares.use("/local-status", localStatus);
        const mappedOriginal = createMappedOriginalHandler();
        server.middlewares.use((req, res, next) => {
          if (!mappedOriginal(req, res)) next();
        });
      },
    },
  ],
  root: "apps/web",
  publicDir: "public",
  optimizeDeps: { include: ["pdfjs-dist"] },
  build: { outDir: "../../dist", emptyOutDir: true },
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
});
