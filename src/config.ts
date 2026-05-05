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

export const config = {
  apiUrl: process.env.TAU_API_URL || 'http://localhost:3000',
  get password() {
    // Read on every access so mounted secret updates are picked up
    return getPassword()
  },
}
