import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { loadHostModules } from '../src/anchor.js'
import { installedDshVersion } from './support/dsh-compatibility.js'

const INSTALL_ANCHOR = process.env.DSH_INSTALL_DIR === undefined
  ? null
  : join(process.env.DSH_INSTALL_DIR, 'package.json')

test('a bare import of the shipped package fails from the plugin tree', async () => {
  await assert.rejects(
    () => import('@deepseek-ai/dsh-llm-deepseek'),
    error => error.code === 'ERR_MODULE_NOT_FOUND',
  )
})

test('a missing install anchor fails with a clear diagnostic', async () => {
  await assert.rejects(
    () => loadHostModules(undefined),
    /installAnchor is unavailable/u,
  )
})

test('the installation anchor loads the host transport copy', async (t) => {
  if (INSTALL_ANCHOR === null) return t.skip('DSH_INSTALL_DIR is not set')
  const host = await loadHostModules(INSTALL_ANCHOR)
  assert.equal(host.identity.adapterExtendsHostLlmAdapter, true)
  assert.equal(typeof host.deepseek.DeepSeekAdapter, 'function')
  assert.equal(typeof host.deepseek.resolveAdapterOptions, 'function')
  assert.equal(typeof host.deepseek.resolveRequestImageTarget, 'function')
  assert.equal(typeof host.llm.LlmAdapter, 'function')
  assert.equal(typeof host.llm.isAgentLoopRequest, 'function')
  assert.equal(typeof host.llm.resolveImageAttachmentAccess, 'function')
  // The same shipped layout exists inside the Desktop app.asar and in a plain
  // npm installation of the CLI; both end at the package's lib entry.
  assert.match(host.paths.deepseekEntry, /node_modules\/@deepseek-ai\/dsh-llm-deepseek\/lib\/index\.js$/u)
  // The transport ships with the runtime, so the copy resolved through the
  // install anchor must be the running DSH's own release. Which releases this
  // bundle supports is the manifest contract, checked in compatibility.test.js.
  assert.equal(host.versions['@deepseek-ai/dsh-llm-deepseek'], installedDshVersion())
})
