// Unit tests live only under tests/; browser specs under e2e/ are run by Playwright. WE-M1.4-P.1 adds the browser
// and playground layers, whose unit tests live beside them under browser/tests and playground/tests. WE-M1.4-P.4.2b-R3
// adds the development-only IME proof of concept, whose unit tests live under ime-poc/tests.
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['tests/**/*.test.ts', 'browser/tests/**/*.test.ts', 'playground/tests/**/*.test.ts',
            'ime-poc/tests/**/*.test.ts'],

        // O03 (WE-M1.4.6): an uncapped run spawns one fork per test file (99 on this suite). The heaviest worker
        // peaks above 384 MB - tests/r1-traversal-allocation.test.ts dies at a 384 MB V8 heap and passes at 512 MB -
        // so when the host's free memory falls below the aggregate peak a fork dies with
        // "Worker exited unexpectedly with exit code 134", which vitest reports as one failed test file with no
        // assertion failure, and which file that is varies with scheduling. The cap keeps the pool's peak within
        // roughly 4 GB. No assertion, allowance, fixture or timeout is changed.
        maxWorkers: 8,
    },
});
