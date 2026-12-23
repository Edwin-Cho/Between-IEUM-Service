// The settings of the separate test project, from <workspace>/.dbtest/test-project.env or the environment.
import { fileURLToPath } from 'node:url'

export function assertPublic(key) {
  let role
  try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role } catch { /* The newer keys are not tokens. */ }
  if (key.startsWith('sb_secret_') || (role && role !== 'anon')) throw Error('This is a secret key. Use the publishable or anon key, and replace the secret one.')
}
/** Empty values while there is no project. Throws for a secret key. */
export function testSettings() {
  try {
    process.loadEnvFile(process.env.IEUM_TEST_ENV || fileURLToPath(new URL('../../../.dbtest/test-project.env', import.meta.url)))
  } catch { /* Not made yet */ }
  const { IEUM_TEST_URL: url, IEUM_TEST_PUBLIC_KEY: key, IEUM_TEST_PASSWORD: password } = process.env
  if (key) assertPublic(key)
  return { url, key, password }
}
