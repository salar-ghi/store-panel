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
      output: {
        // Isolate heavy charting & map vendor code into dedicated lazy chunks
        // so non-analytics pages (Products, Orders, Banners, Categories) pay 0 bytes for them.
        manualChunks(id) {
          if (id.includes("node_modules/recharts") || id.includes("node_modules/d3-") || id.includes("node_modules/victory-vendor")) {
            return "vendor-charts";
          }
          if (id.includes("node_modules/leaflet")) {
            return "vendor-maps";
          }
          if (id.includes("node_modules/framer-motion")) {
            return "vendor-motion";
          }
        },
      },
    },
  },
}));
