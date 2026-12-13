/**
 * Evaluate this bundle's declared DSH support with the installation's own
 * decision code.
 *
 * DSH reads `engines.dsh` through semver with `includePrerelease`, so a range
 * that ends below a release line still admits that line's prereleases: a
 * `>=0.2.2-rc.3 <0.3.0` declaration admits `0.3.0-rc.1` but not `0.3.0`. These
 * helpers call `@deepseek-ai/dsh-app-boot`'s `evaluatePluginCompatibility` —
 * the function the launcher runs before it mounts a profile row — instead of
 * restating that rule, so the manifest is checked by the code that enforces it.
 *
 * Everything here needs a real DSH installation; without `DSH_INSTALL_DIR`
 * the callers skip.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The running installation's CLI manifest; `undefined` outside a DSH host. */
export const INSTALL_ANCHOR = typeof process.env.DSH_INSTALL_DIR === 'string' && process.env.DSH_INSTALL_DIR.length > 0
  ? join(process.env.DSH_INSTALL_DIR, 'package.json')
  : undefined

/** This bundle's own manifest. */
export const MANIFEST_PATH = join(import.meta.dirname, '..', '..', 'package.json')

/** Parse this bundle's `package.json`. */
export function pluginManifest() {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
}

/** The running DSH version, read from the CLI manifest the launcher names. */
export function installedDshVersion() {
  return JSON.parse(readFileSync(INSTALL_ANCHOR, 'utf8')).version
}

/**
 * Import the running installation's app-boot entry, which exports the
 * compatibility evaluator and the runtime version.
 * @returns {Promise<object|null>} the module, or null without an installation.
 */
export async function loadAppBoot() {
  if (INSTALL_ANCHOR === undefined) return null
  const requireFromAnchor = createRequire(INSTALL_ANCHOR)
  const packageDir = dirname(requireFromAnchor.resolve('@deepseek-ai/dsh-app-boot/package.json'))
  return import(pathToFileURL(join(packageDir, 'lib', 'index.js')).href)
}
