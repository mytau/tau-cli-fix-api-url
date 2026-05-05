/**
 * CLI test setup. Preload this before CLI tests so output and client mocks
 * are registered before any command modules are imported.
 */
import { mock } from 'bun:test'

mock.module('./output', () => ({
  output: mock(() => {}),
  outputTable: mock(() => {}),
  outputError: mock(() => {}),
  isJsonMode: mock(() => false),
  isQuietMode: mock(() => false),
  setOutputOptions: mock(() => {}),
}))

mock.module('./client', () => ({
  apiGet: mock(() => Promise.resolve({})),
  apiPost: mock(() => Promise.resolve({})),
  apiPatch: mock(() => Promise.resolve({})),
  apiDelete: mock(() => Promise.resolve({})),
}))
