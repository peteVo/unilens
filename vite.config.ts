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
  build: {
    outDir: "../../dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("pdfjs-dist")) return "vendor-pdf";
          if (id.includes("lucide-react")) return "vendor-icons";
          if (id.includes("ical.js")) return "vendor-ical";
          if (id.includes("/zod/")) return "vendor-zod";
          if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/scheduler/")) return "vendor-react";
        },
      },
    },
  },
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
});
