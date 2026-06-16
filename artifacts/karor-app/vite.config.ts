import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";

const rawPort = process.env.PORT;

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH;

if (!basePath) {
  throw new Error(
    "BASE_PATH environment variable is required but was not provided.",
  );
}

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    runtimeErrorOverlay(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, ".."),
            }),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir:       path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir:  true,
    target:       "es2020",
    cssCodeSplit: true,
    sourcemap:    false,
    reportCompressedSize: true,

    minify: "terser",
    terserOptions: {
      compress: {
        drop_console:  true,
        drop_debugger: true,
        pure_funcs:    ["console.log", "console.info", "console.debug"],
        passes:        2,
        toplevel:      true,
        unsafe_arrows: true,
      },
      mangle:  { toplevel: true },
      format:  { comments: false },
    },

    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react/") ||
              id.includes("node_modules/react-dom/") ||
              id.includes("node_modules/scheduler/")) return "vendor-react";
          if (id.includes("node_modules/wouter"))         return "vendor-router";
          if (id.includes("node_modules/@tanstack/"))     return "vendor-query";
          if (id.includes("node_modules/framer-motion"))  return "vendor-motion";
          if (id.includes("node_modules/@radix-ui/"))     return "vendor-radix";
          if (id.includes("node_modules/lucide-react"))   return "vendor-icons";
          if (id.includes("node_modules/date-fns"))       return "vendor-dates";
          if (id.includes("node_modules/"))               return "vendor-misc";
          if (id.includes("/pages/upload")    ||
              id.includes("/pages/go-live")  ||
              id.includes("/pages/studio")   ||
              id.includes("/components/ugc/"))             return "chunk-ugc";
          if (id.includes("/pages/live")       ||
              id.includes("/lib/live-channels") ||
              id.includes("/components/live/"))            return "chunk-live";
          if (id.includes("/pages/shopping"))             return "chunk-shopping";
          if (id.includes("/pages/education"))            return "chunk-education";
          if (id.includes("/pages/trading"))              return "chunk-trading";
          if (id.includes("/pages/malik") ||
              id.includes("/hooks/useWebRTC"))            return "chunk-malik";
          if (id.includes("/pages/vip"))                 return "chunk-vip";
          if (id.includes("/pages/sports")     ||
              id.includes("/pages/sports-watch"))          return "chunk-sports";
          if (id.includes("/pages/free-tv")    ||
              id.includes("/pages/free-movies"))           return "chunk-free";
        },
        chunkFileNames: "assets/js/[name]-[hash].js",
        entryFileNames: "assets/js/[name]-[hash].js",
        assetFileNames: "assets/[ext]/[name]-[hash].[ext]",
      },
    },

    assetsInlineLimit:    4096,
    chunkSizeWarningLimit: 400,
  },
  optimizeDeps: {
    include: [
      "react", "react-dom", "wouter", "@tanstack/react-query",
      "framer-motion", "lucide-react", "clsx", "tailwind-merge", "date-fns",
    ],
    exclude: ["@workspace/api-client-react", "@workspace/api-zod"],
  },

  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: { strict: true },
    warmup: {
      clientFiles: [
        "./src/pages/home.tsx",
        "./src/pages/live.tsx",
        "./src/components/layout/Header.tsx",
      ],
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
