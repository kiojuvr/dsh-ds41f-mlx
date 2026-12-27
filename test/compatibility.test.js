/**
 * The manifest contract: which DSH releases this bundle claims, judged by the
 * running installation's own compatibility evaluator.
 *
 * A stale declaration is not cosmetic. DSH refuses a row whose `engines.dsh`
 * rejects the runtime, and the bundle then never mounts — so the range is
 * asserted in both directions: every release the bundle was built for is
 * accepted, and the next untested release line is refused.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  INSTALL_ANCHOR, installedDshVersion, loadAppBoot, pluginManifest,
} from './support/dsh-compatibility.js'

const skip = INSTALL_ANCHOR === undefined
  ? 'DSH_INSTALL_DIR is unset; the running compatibility evaluator is unavailable'
  : false

test('the running DSH accepts the declared engines.dsh', { skip }, async () => {
  const appBoot = await loadAppBoot()
  const manifest = pluginManifest()
  assert.equal(typeof manifest.engines?.dsh, 'string', 'engines.dsh is declared')

  // The launcher's preflight decision, with the runtime version defaulted to
  // the installation that would mount this bundle.
  assert.equal(
    appBoot.evaluatePluginCompatibility(manifest),
    undefined,
    `dsh ${installedDshVersion()} must accept engines.dsh ${JSON.stringify(manifest.engines.dsh)}`,
  )
  // The same decision for the version the Runtime reports.
  assert.equal(appBoot.evaluatePluginCompatibility(manifest, {}, installedDshVersion()), undefined)
})

test('every release this bundle was built for stays accepted', { skip }, async () => {
  const appBoot = await loadAppBoot()
  const manifest = pluginManifest()
  for (const version of [
    '0.2.2-rc.3', '0.2.2-rc.5', '0.2.3-alpha.4', '0.2.3',
    '0.3.0-rc.1', '0.3.0', '0.3.1',
    '0.4.0-alpha.1', '0.4.0-rc.1', '0.4.0', '0.4.1',
  ]) {
    assert.equal(
      appBoot.evaluatePluginCompatibility(manifest, {}, version),
      undefined,
      `dsh ${version} is inside the supported line`,
    )
  }
})

test('the next release line is refused, including its prereleases', { skip }, async () => {
  const appBoot = await loadAppBoot()
  const manifest = pluginManifest()
  for (const version of ['0.5.0-0', '0.5.0-alpha.1', '0.5.0-rc.1', '0.5.0', '1.0.0']) {
    const issue = appBoot.evaluatePluginCompatibility(manifest, {}, version)
    assert.notEqual(issue, undefined, `dsh ${version} must be refused until this bundle is verified on it`)
    assert.deepEqual(issue.requirements, { 'engines.dsh': manifest.engines.dsh })
    assert.equal(issue.exempted, false)
  }
})
