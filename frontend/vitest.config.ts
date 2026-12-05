import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: true,
    // A full run builds a jsdom environment per test file, which is around 60%
    // of its wall time, and runs one fork per core on top of that. Test
    // callbacks that mount a React tree and wait for MSW-backed fetches then
    // overrun the 5s default, so unrelated files failed differently on every
    // run while each passed on its own (issue #328). The defaults are tuned for
    // a test that does no work; these do plenty. Waiting longer costs nothing
    // on a passing run and only delays the report of a real failure.
    testTimeout: 30000,
    hookTimeout: 30000,
    // Vitest prints a hint in the run output suggesting pool: "vmThreads" or
    // isolate: false to cut that environment cost. Both were measured here and
    // neither works for this suite:
    //   pool: "vmThreads" leaves WritableStream undefined in the vm context, so
    //     MSW fails to load and 129 of 133 files error before any test runs.
    //   isolate: false shares one jsdom across files, so an earlier file's tree
    //     is still mounted and queries hit "found multiple elements" (over 200
    //     test failures).
  },
});
