import { loadEnv } from './env'
import { existsSync, readFileSync } from 'fs'
loadEnv()

/**
 * Read TAU_PASSWORD from env var or mounted K8s Secret file.
 * In sandbox pods, the password is mounted at /etc/tau/password
 * and auto-updated by K8s when the secret changes.
 */
function getPassword(): string {
  if (process.env.TAU_PASSWORD) return process.env.TAU_PASSWORD
  const secretPath = '/etc/tau/password'
  if (existsSync(secretPath)) {
    return readFileSync(secretPath, 'utf-8').trim()
  }
  return ''
}

/**
 * Resolve the API URL to use for CLI commands.
 *
 * When running inside a k8s sandbox pod (TAU_SANDBOX_RUNTIME=k8s), the injected
 * TAU_API_URL may point to `host.k3d.internal` — a hostname that only resolves on
 * the k3d host machine, not inside pods. In that case, fall back to the external
 * API URL so agents can reach the platform API without manual /etc/hosts hacks.
 *
 * Priority:
 *   1. TAU_API_URL if it does NOT contain `host.k3d.internal`
 *   2. TAU_EXTERNAL_API_URL env var (explicit override)
 *   3. https://my-tau.exe.xyz (well-known external URL)
 */
function resolveApiUrl(): string {
  const url = process.env.TAU_API_URL || 'http://localhost:3000'

  if (url.includes('host.k3d.internal') && process.env.TAU_SANDBOX_RUNTIME === 'k8s') {
    const fallback = process.env.TAU_EXTERNAL_API_URL || 'https://my-tau.exe.xyz'
    process.stderr.write(
      `[tau] Warning: TAU_API_URL (${url}) uses host.k3d.internal which does not resolve ` +
      `inside Kubernetes pods. Falling back to ${fallback}. ` +
      `Set TAU_EXTERNAL_API_URL to override.\n`
    )
    return fallback
  }

  return url
}

export const config = {
  apiUrl: resolveApiUrl(),
  get password() {
    // Read on every access so mounted secret updates are picked up
    return getPassword()
  },
}

// NOTE: The same fix is also needed in the k8s-sandbox package at:
// packages/k8s-sandbox/src/services/watcher.ts
// Replace:  const apiUrl = process.env.TAU_API_URL || 'http://localhost:3000'
// With:     const apiUrl = resolveApiUrl() [import from shared config or duplicate logic]
