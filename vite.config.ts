import { sveltekit } from "@sveltejs/kit/vite";
import { svelteTesting } from "@testing-library/svelte/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [sveltekit()],
  optimizeDeps: {
    exclude: ["@electric-sql/pglite"],
  },
  test: {
    // Two projects, as in svelte-gridlite-kit: component tests resolve Svelte's
    // browser build to mount in jsdom; unit tests run in Node on in-memory PGLite.
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.{test,spec}.{js,ts}"],
          exclude: ["src/**/*.svelte.test.ts"],
          // Each test starts an in-memory PGLite (WASM), which takes seconds
          testTimeout: 30000,
          hookTimeout: 30000,
        },
      },
      {
        extends: true,
        plugins: [svelteTesting()],
        test: {
          name: "component",
          include: ["src/**/*.svelte.test.ts"],
          environment: "jsdom",
        },
      },
    ],
  },
});
