import { existsSync, readFileSync } from 'fs'
import { resolve, dirname, join } from 'path'

/**
 * Walk up from current file directory looking for a .env file and load it.
 * Only sets variables that aren't already set in the environment.
 */
export function loadEnv(): void {
  let dir = resolve(__dirname)
  const root = dirname(dir) === dir ? dir : '/' // filesystem root

  while (true) {
    const envPath = join(dir, '.env')
    if (existsSync(envPath)) {
      const content = readFileSync(envPath, 'utf-8')
      for (const line of content.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const eqIdx = trimmed.indexOf('=')
        if (eqIdx === -1) continue
        const key = trimmed.slice(0, eqIdx).trim()
        let value = trimmed.slice(eqIdx + 1).trim()
        // Strip surrounding quotes
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1)
        }
        // Don't override existing env vars
        if (process.env[key] === undefined) {
          process.env[key] = value
        }
      }
      return
    }
    const parent = dirname(dir)
    if (parent === dir || dir === root) return
    dir = parent
  }
}
