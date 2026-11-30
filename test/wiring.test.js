/**
 * Activation wiring: every listener this bundle registers must honour the
 * dispatch contract of the event it listens on.
 *
 * `agent/request` is a cordis waterfall. Its listeners receive `next` and the
 * outermost listener's return value becomes the proposed request config, so a
 * listener that calls `next()` without returning it hands the agent loop
 * `undefined` — the loop then reads `.provider` of undefined and fails the turn
 * before anything is streamed. This file mounts `apply()` and drives that
 * listener the way `agent.ts prepareRequest()` does.
 *
 * The bundle resolves the shipped transport through the launcher's install
 * anchor, so this test needs a real DSH installation and skips without one.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROUTE = 'ds41f-mlx'
const MODEL = 'deepseek-v4.1-flash'

const installAnchor = typeof process.env.DSH_INSTALL_DIR === 'string' && process.env.DSH_INSTALL_DIR.length > 0
  ? join(process.env.DSH_INSTALL_DIR, 'package.json')
  : undefined
const skip = installAnchor === undefined
  ? 'DSH_INSTALL_DIR is unset; the bundle cannot resolve the shipped transport'
  : false

/** A cordis-shaped context that records what the bundle registers. */
function makeContext() {
  const listeners = new Map()
  const routes = []
  const effect = fn => {
    const dispose = fn()
    return dispose
  }
  const ctx = {
    profileContext: { installAnchor, home: tmpdir(), name: 'desktop' },
    logger: { info() {}, warn() {}, debug() {} },
    // An explicit endpoint keeps activation off the network: the row owns its
    // baseURL, so the inherited-endpoint proof is skipped.
    loader: { entries: () => [] },
    llm: { registerAdapter: (registered, adapter) => { routes.push({ registered, adapter }) } },
    emit: () => undefined,
    get: () => undefined,
    on: (name, listener) => {
      listeners.set(name, listener)
      return () => listeners.delete(name)
    },
    effect,
    inject: (_dependencies, callback) => {
      callback({ effect, commands: { register: () => () => {} } })
    },
  }
  return { ctx, listeners, routes }
}

const config = {
  runtime: { baseURL: 'http://127.0.0.1:1' },
  provider: { displayName: 'ds41f-mlx (local)', maxTokens: 131_072 },
  log: { enabled: true, dir: join(tmpdir(), 'ds41f-mlx-wiring-test') },
}
const localConfig = { ...config, route: { mode: 'local', target: 'ds41f-mlx' } }

/** The payload `agent.ts prepareRequest()` dispatches. */
function request() {
  return {
    agent: {
      session: { id: 'wiring-check' },
      model: { current: () => ({ provider: ROUTE, model: MODEL }) },
      options: { provider: ROUTE, model: MODEL },
    },
    turn: 1,
    step: 1,
  }
}

test('apply() defaults to an official-route sidecar and mounts no local adapter', { skip }, async () => {
  const { ctx, routes } = makeContext()
  const { apply } = await import(pathToFileURL(join(import.meta.dirname, '..', 'index.js')).href)
  await apply(ctx, config)
  assert.deepEqual(routes, [])
})

test('the explicit local legacy mode still mounts its route', { skip }, async () => {
  const { ctx, routes } = makeContext()
  const { apply } = await import(pathToFileURL(join(import.meta.dirname, '..', 'index.js')).href)
  await apply(ctx, localConfig)
  assert.deepEqual(routes.map(entry => entry.registered), [[ROUTE]])
})

test('agent/request returns the proposed request config', { skip }, async () => {
  const { ctx, listeners } = makeContext()
  const { apply } = await import(pathToFileURL(join(import.meta.dirname, '..', 'index.js')).href)
  await apply(ctx, localConfig)

  const listener = listeners.get('agent/request')
  assert.equal(typeof listener, 'function', 'agent/request listener is registered')

  // A waterfall listener's return value is the chain's value; a bare `next()`
  // call would resolve to undefined here.
  const seedConfig = Object.freeze({ provider: ROUTE, model: MODEL, maxTokens: 4096 })
  const proposedConfig = await listener(request(), () => Promise.resolve(seedConfig))
  assert.equal(proposedConfig, seedConfig, 'agent/request must return next(), not call it')

  // agent.ts reads `.provider` off the waterfall value without a guard.
  assert.equal(proposedConfig.provider, ROUTE)
})

test('llm/stream passes unrelated routes straight through', { skip }, async () => {
  const { ctx, listeners } = makeContext()
  const { apply } = await import(pathToFileURL(join(import.meta.dirname, '..', 'index.js')).href)
  await apply(ctx, localConfig)

  const listener = listeners.get('llm/stream')
  assert.equal(typeof listener, 'function', 'llm/stream listener is registered')
  const marker = (async function* empty() {})()
  const returned = listener({ provider: 'another-route' }, () => marker)
  assert.equal(returned, marker, 'llm/stream must hand back the downstream iterable unchanged')
})

test('official mode is inert, not failing, when the official route has no custom endpoint', { skip }, async () => {
  const { ctx, routes, listeners } = makeContext()
  const { apply } = await import(pathToFileURL(join(import.meta.dirname, '..', 'index.js')).href)
  await apply(ctx, { log: { enabled: true, dir: join(tmpdir(), 'ds41f-mlx-wiring-test') } })
  assert.deepEqual(routes, [])
  assert.equal(listeners.size, 0, 'an inactive sidecar registers no request observers')
})
