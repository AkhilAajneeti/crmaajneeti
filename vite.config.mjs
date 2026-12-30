import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import tagger from "@dhiwise/component-tagger";

// https://vitejs.dev/config/
const srcDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "src",
);

export default defineConfig(({ command }) => ({
  // Bare specifiers like `utils/theme` and `NotificationContext` come from
  // jsconfig's `baseUrl: "./src"`. `vite-tsconfig-paths` resolves those in
  // dev, but it only maps `paths` entries — a bare baseUrl lookup never
  // reaches Rollup, so `vite build` failed on the first such import in
  // App.jsx while `npm start` worked fine.
  //
  // These aliases are explicit rather than a catch-all regex: a wildcard
  // would also capture `react`, `clsx` and every other node_modules import.
  // One entry per real folder in src, plus the two root modules.
  resolve: {
    alias: {
      components: path.resolve(srcDir, "components"),
      hooks: path.resolve(srcDir, "hooks"),
      pages: path.resolve(srcDir, "pages"),
      routes: path.resolve(srcDir, "routes"),
      services: path.resolve(srcDir, "services"),
      styles: path.resolve(srcDir, "styles"),
      utils: path.resolve(srcDir, "utils"),
      NotificationContext: path.resolve(srcDir, "NotificationContext.jsx"),
    },
  },
  // `pure` lets esbuild drop these calls when it minifies, so the ~77
  // console.log/debug statements — several of which print whole payloads of
  // customer names, phones and emails — never reach a production console.
  // console.error and console.warn are deliberately NOT listed: real failures
  // should still be reportable from a user's browser.
  esbuild: {
    pure: ["console.log", "console.debug"],
  },

  // This changes the out put dir from dist to build
  // comment this out if that isn't relevant for your project
  build: {
    outDir: "build",
    chunkSizeWarningLimit: 2000,
    // NO manualChunks here.
    //
    // Splitting react/react-dom into their own chunk broke the app with
    //   Cannot read properties of undefined
    //   (reading '__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED')
    //
    // react-dom reads that property off React while its module body runs. A
    // manual split changed the chunk execution order so react-dom ran first,
    // with React still undefined — a white screen on every page.
    //
    // Code-splitting here needs route-level dynamic import(), which lets
    // Rollup work out the dependency order itself, rather than a hand-written
    // vendor map. Until that exists, one chunk is the correct trade.
  },
  // The tagger writes six data-component-* attributes (file path, line, encoded
  // class names) on every element for the visual editor. Dev server only: in a
  // build it made the page files far larger and showed our source paths.
  plugins: [tsconfigPaths(), react(), command === "serve" && tagger()],
  server: {
    port: "4028",
    host: "0.0.0.0",
    strictPort: true,
    allowedHosts: ['.amazonaws.com', '.builtwithrocket.new'],
  }
}));