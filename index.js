/**
 * dsh-ds41f-mlx — a dedicated DeepSeek Harness route for a ds41f-mlx
 * Runtime, with a capability probe, a content-free attempt log and a
 * record-only vision estimator.
 *
 * The Runtime owns the machine it runs on, so the Harness that drives it is
 * normally a different host. The endpoint therefore comes from the official
 * DeepSeek connection (see `src/endpoint.js`) unless the row names one, and an
 * inherited endpoint must answer as a ds41f-mlx Runtime before the route
 * mounts.
 */
import { loadHostModules } from './src/anchor.js'
import { AttemptLog } from './src/attempt-log.js'
import { normalizeConfig } from './src/config.js'
import { ROUTE } from './src/constants.js'
import { endpointVerdict, officialConnectionBaseURL, publicOrigin } from './src/endpoint.js'
import { estimateImages } from './src/estimate.js'
import { ProbeCache } from './src/probe.js'
import { createProvider } from './src/provider.js'
import { CallRecorder } from './src/recorder.js'
import { formatStatus } from './src/status.js'

export const name = 'ds41f-mlx'
export const inject = ['llm', 'loader']

/**
 * Activate the bundle.
 * @param {object} ctx - plugin context.
 * @param {unknown} rawConfig - the bundle patch's config value.
 */
export async function apply(ctx, rawConfig) {
  const profile = ctx.profileContext
  if (profile === undefined || profile === null) {
    throw new Error('ds41f-mlx: ctx.profileContext is unavailable; this bundle must be launched by dsh inside a profile')
  }
  const host = await loadHostModules(profile.installAnchor)

  // The official connection is the profile's existing endpoint setting; reuse
  // it unless this row names its own.
  const official = officialConnectionBaseURL(ctx.loader, publicOrigin(host.deepseek))
  const warned = new Set()
  const warnOnce = (key, message) => {
    if (warned.has(key)) return
    warned.add(key)
    try {
      ctx.logger.warn(message)
    } catch {
      // Diagnostics must not fail activation.
    }
  }

  const raw = rawConfig !== null && typeof rawConfig === 'object' ? rawConfig : {}
  const rawMode = raw.route !== null && typeof raw.route === 'object'
    ? raw.route.mode ?? 'official'
    : 'official'
  const explicitBaseURL = raw.runtime !== null && typeof raw.runtime === 'object'
    ? raw.runtime.baseURL
    : undefined
  if (rawMode === 'official' && official === null && explicitBaseURL === undefined) {
    // The official route is public or not configured for ds41f yet. This
    // sidecar is inert: it must not fail, gate, or alter the official route.
    warnOnce(
      'no-runtime-endpoint',
      'ds41f-mlx: no custom official-route endpoint is configured; the sidecar is inactive and the official route is unchanged. Point the official DeepSeek connection at the Runtime and restart DSH to enable the sidecar',
    )
    return
  }

  const config = normalizeConfig(rawConfig, {
    home: profile.home,
    profileName: profile.name,
    fallbackBaseURL: official?.baseURL,
  })

  const log = new AttemptLog({
    dir: config.log.dir,
    maxBytes: config.log.maxBytes,
    maxFiles: config.log.maxFiles,
    enabled: config.log.enabled,
    logger: ctx.logger,
  })
  const probe = new ProbeCache({
    baseURL: config.runtime.baseURL,
    intervalMs: config.runtime.probeIntervalMs,
    timeoutMs: config.runtime.probeTimeoutMs,
    onRecord: record => log.append(record),
    onCatalogChange: () => {
      if (config.route.mode === 'official') return
      try {
        const result = ctx.emit('llm/models-updated', ROUTE)
        if (result !== undefined && typeof result.then === 'function') {
          result.catch(error => warnOnce('models-updated', `ds41f-mlx: llm/models-updated listener failed (${error?.message ?? error})`))
        }
      } catch (error) {
        warnOnce('models-updated', `ds41f-mlx: llm/models-updated listener failed (${error?.message ?? error})`)
      }
    },
  })

  // The status surface is registered before the route so an endpoint that
  // fails the Runtime check still has a way to explain itself.
  if (config.status.command) {
    ctx.inject(['commands'], (child) => {
      child.effect(() => child.commands.register({
        name: 'ds41f-mlx',
        description: config.route.mode === 'official'
          ? 'Show the ds41f-mlx official-route sidecar, probe and attempt-log status'
          : 'Show the ds41f-mlx local route, probe and attempt-log status',
        handler: async () => {
          try { await probe.ensureFresh('status') } catch { /* report the last snapshot */ }
          return {
            kind: 'success',
            text: formatStatus({
            endpoint: config.runtime.baseURL,
            endpointSource: config.runtime.source === 'official' ? official?.entryId ?? 'llm-deepseek' : null,
            routeMode: config.route.mode,
            routeTarget: config.route.target,
            probe: probe.current(),
            catalog: probe.catalog(),
            log: { enabled: config.log.enabled, dir: config.log.dir, ...log.stats() },
            visionMode: config.vision.mode,
          }),
          }
        },
      }))
    })
  }

  // An inherited endpoint has to prove it is a ds41f-mlx Runtime before a
  // local route can carry prompts. In official mode this is only a status
  // warning: the official route owns traffic and its own reasoning/catalog
  // behavior. An endpoint that does not answer at all keeps the sidecar, so a
  // Runtime that is simply not started yet is picked up later.
  let probed = false
  if (config.runtime.source === 'official') {
    const snapshot = await probe.refresh('activation')
    probed = true
    if (endpointVerdict(snapshot) === 'mismatch') {
      const message = config.route.mode === 'local'
        ? `ds41f-mlx: the local route is not mounted; ${config.runtime.baseURL} (baseURL of the official DeepSeek connection "${official?.entryId ?? 'llm-deepseek'}") does not answer as a ds41f-mlx Runtime. Point that connection at the Runtime, or set runtime.baseURL on this row`
        : `ds41f-mlx: ${config.runtime.baseURL} (baseURL of the official DeepSeek connection "${official?.entryId ?? 'llm-deepseek'}") does not answer with the ds41f-mlx Runtime contract; the official route remains authoritative and this sidecar will only report status`
      warnOnce('endpoint-mismatch', message)
      // Product profiles mount no console exporter for ctx.logger, so the one
      // explanation an operator needs also goes to the process console.
      try {
        console.warn(message)
      } catch {
        // Diagnostics must not fail activation.
      }
      if (config.route.mode === 'local') {
        probe.close()
        log.close()
        return
      }
    }
  }

  const local = config.route.mode === 'local'
  if (local) {
    warnOnce(
      'legacy-local-route',
      'ds41f-mlx: route.mode "local" is the legacy separate route; it bypasses the official deepseek-official 1017 thinking controls. Use the default official mode for 1017',
    )
  }
  const provider = local ? createProvider({ ctx, config, host, probe, warnOnce }) : null
  if (local) ctx.llm.registerAdapter([ROUTE], provider.adapter)

  // With the log disabled there is nothing to record and nothing to match:
  // do not register the observation listeners at all, so a long session pays
  // neither the per-step scan nor the retained-attempt cost.
  const estimateCatalog = local
    ? provider.catalogEntry(probe.catalog())
    : {
      id: probe.catalog()?.modelId ?? config.route.target,
      inputModalities: ['text', 'image'],
      contextWindow: probe.catalog()?.contextLength ?? 1_048_576,
    }
  const estimate = config.vision.mode === 'record'
    ? options => estimateImages(options.messages, {
      catalog: estimateCatalog,
      resolveTarget: host.deepseek.resolveRequestImageTarget,
      patchBudget: probe.current()?.patchBudget ?? null,
    })
    : null

  let recorder = null
  const disposers = []
  if (config.log.enabled) {
    recorder = new CallRecorder({
      route: local ? ROUTE : config.route.target,
      probe,
      log,
      defaultMaxTokens: config.provider.maxTokens,
      isAgentLoopRequest: host.llm.isAgentLoopRequest,
      estimate,
      visionRecord: config.vision.mode === 'record',
      onError: (error, where) => {
        warnOnce(`recorder:${where}`, `ds41f-mlx: attempt recorder ignored an internal failure in ${where} (${error?.code ?? error?.message ?? error})`)
      },
    })
    disposers.push(
      ctx.on('llm/stream', (options, next) => recorder.stream(options, next)),
      // `agent/request` is a waterfall: the listener's return value IS the
      // proposed request config, so `next()` must be returned, not merely
      // called. Returning undefined makes the loop read `.provider` of
      // undefined and fail the turn before any request is streamed.
      ctx.on('agent/request', (payload, next) => {
        recorder.agentRequest(payload)
        return next()
      }),
      ctx.on('session/event', (session, event) => recorder.sessionEvent(session, event)),
    )
  }
  ctx.effect(() => () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // A disposer that already ran is not a plugin failure.
      }
    }
    recorder?.dispose()
    probe.close()
    log.close()
  }, 'ds41f-mlx: flush the content-free attempt log')

  // A non-loopback endpoint is expected here, because the Runtime owns its
  // host. Warn only when the row chose it, so an inherited setting the operator
  // already made does not warn on every boot.
  if (local && config.runtime.source === 'config' && !provider.isLoopback()) {
    warnOnce(
      'non-loopback',
      `ds41f-mlx: runtime.baseURL targets a non-loopback endpoint (${config.runtime.baseURL}); no credential is sent, but prompts and images leave this machine`,
    )
  }
  try {
    const origin = config.runtime.source === 'official'
      ? ` from the official DeepSeek connection "${official?.entryId ?? 'llm-deepseek'}"`
      : ''
    ctx.logger.info?.(
      local
        ? `ds41f-mlx: route "${ROUTE}" registered for ${config.runtime.baseURL}${origin}; attempt log ${config.log.enabled ? config.log.dir : 'disabled'}`
        : `ds41f-mlx: observing official route "${config.route.target}" at ${config.runtime.baseURL}${origin}; attempt log ${config.log.enabled ? config.log.dir : 'disabled'}`,
    )
  } catch {
    // Informational only.
  }
  if (!probed) {
    void probe.refresh('activation').catch(error => {
      warnOnce('probe-activation', `ds41f-mlx: activation probe failed (${error?.code ?? error?.message ?? error})`)
    })
  }
}
