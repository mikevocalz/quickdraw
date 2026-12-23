import { defineConfig } from 'vitest/config'

// Without its own config this package inherits the root one, whose include
// pattern only matches .js/.jsx tests.
export default defineConfig({
  test: { include: ['test/**/*.test.ts'], setupFiles: ['./test/setup.ts'] },
})
