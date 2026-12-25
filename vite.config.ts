import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    proxy: {
      "/__dev-scraper/digikala-api": {
        target: "https://api.digikala.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/__dev-scraper\/digikala-api/, ""),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Referer: "https://www.digikala.com/",
        },
      },
      "/__dev-scraper/digikala-cdn": {
        target: "https://dkstatics-public.digikala.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/__dev-scraper\/digikala-cdn/, ""),
      },
    },
  },
  plugins: [
    react(),
    mode === 'development' &&
    componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        const normalizedId = warning.id?.replace(/\\/g, "/");
        if (
          warning.code === "INVALID_ANNOTATION" &&
          normalizedId?.includes("node_modules/zod")
        ) {
          return;
        }
        warn(warning);
      },
      output: {
        // Isolate heavy vendor code into dedicated cacheable chunks so page bundles stay lean
        // and non-analytics pages pay 0 bytes for charts/maps/motion.
        manualChunks(id) {
          const normalized = id.replace(/\\/g, "/");
          if (!normalized.includes("node_modules/")) return;

          if (
            normalized.includes("node_modules/recharts/") ||
            normalized.includes("node_modules/d3-") ||
            normalized.includes("node_modules/victory-vendor/")
          ) {
            return "vendor-charts";
          }
          if (normalized.includes("node_modules/leaflet/")) {
            return "vendor-maps";
          }
          if (normalized.includes("node_modules/framer-motion/")) {
            return "vendor-motion";
          }
          if (
            normalized.includes("node_modules/react/") ||
            normalized.includes("node_modules/react-dom/") ||
            normalized.includes("node_modules/react-router-dom/") ||
            normalized.includes("node_modules/react-router/") ||
            normalized.includes("node_modules/scheduler/")
          ) {
            return "vendor-react";
          }
          if (normalized.includes("node_modules/@radix-ui/")) {
            return "vendor-radix";
          }
          if (
            normalized.includes("node_modules/@tanstack/react-query/") ||
            normalized.includes("node_modules/@tanstack/query-core/") ||
            normalized.includes("node_modules/axios/")
          ) {
            return "vendor-query";
          }
          if (
            normalized.includes("node_modules/react-hook-form/") ||
            normalized.includes("node_modules/@hookform/resolvers/") ||
            normalized.includes("node_modules/zod/")
          ) {
            return "vendor-forms";
          }
          if (normalized.includes("node_modules/lucide-react/")) {
            return "vendor-icons";
          }
        },
      },
    },
  },
}));
