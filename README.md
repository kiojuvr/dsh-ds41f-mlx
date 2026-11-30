# dsh-ds41f-mlx

A DeepSeek Harness **sidecar for a ds41f-mlx Runtime observed through the
official `deepseek-official` route**.

The point of ds41f-mlx is to run DeepSeek-V4.1-Flash-1017 through the official
DeepSeek route, whose model catalog, **thinking controls**, request extensions and
credential handling are part of that route. This plugin therefore does **not**
register a second provider route by default. It observes the official route and
adds probe/status/logging around it.

English | [日本語インストール手順](docs/INSTALL.ja.md)

## What it gives you

- Runtime readiness and model/context discovery from `/health` and `/v1/models`.
- `/ds41f-mlx` status for the official route's endpoint, readiness, model,
  frozen Vision patch budget, content-free log counters and the latest refusal.
- A local, content-free attempt log for model calls observed on the official
  route.
- An optional record-only Vision estimator. It never offloads, retries or
  blocks.

## What it does not do

- It does **not** add the `ds41f-mlx` model route in the default mode.
- It does **not** replace the official route, its model catalog, thinking
  settings, replay metadata, compaction or session log.
- It is **not** a Runtime and does not load the model.
- It does **not** upload logs.

> **Why no separate route?** A second adapter has its own catalog, max-token
> defaults and route settings. It cannot inherit the official route's 1017
> thinking control and model handling. For 1017, use the official route.

The official mode is deliberately inert when the official connection still
points at the public API or names no custom endpoint: the sidecar logs one
diagnostic and returns without registering a route, listener or request
mutation. The official route remains fully authoritative.

## Requirements

| Requirement | Detail |
| --- | --- |
| ds41f-mlx Runtime | Running and reachable from the Harness host (port 8000 in the reference deployment), with the Runtime's alias `deepseek-flash` or `deepseek-v4.1-flash`. |
| DeepSeek Harness | `>=0.2.2-rc.3 <0.3.0` (`engines.dsh`). |
| Official route | The `deepseek-official` connection must be configured to use the Runtime endpoint. |
| Git | On the Harness host; install from the shared GitHub repository. |

The Runtime has **no authentication**. The official route still requires its own
credential configuration; use a **placeholder API key** for a local Runtime, not
a real public DeepSeek key.

## Install

```powershell
dsh plugin --profile <profile> add github:kiojuvr/dsh-ds41f-mlx
```

For development, clone the repository and add its local path; see
[INSTALL.md](docs/INSTALL.md) / [INSTALL.ja.md](docs/INSTALL.ja.md).

### Official route settings

Use **Settings → Models → DeepSeek (deepseek-official)**, or the profile patch:

```yaml
- id: llm-deepseek
  config:
    baseURL: http://192.168.68.55:8000
    apiKeyEnv: DS41F_LOCAL_API_KEY
    # Avoid a runaway 1017 thinking turn first; raise effort after verification.
    thinking: disabled
    reasoningEffort: off
    maxTokens: 393216

# The Runtime accepts dsh_plugin_packages but not the official session-log
# ingestion field.
- id: session-log-deepseek
  config:
    enabled: false
```

Set a placeholder environment value (not a real key):

```powershell
$env:DS41F_LOCAL_API_KEY = "local-placeholder"
```

Restart DSH and select the official **DeepSeek-V4.1-Flash** entry
(model id `deepseek-flash`). Do **not** select a `ds41f-mlx (local)` route; it is
not registered in the default official mode.

`thinking` and `reasoningEffort` belong to the official route. If thinking is
required, use the official route's `thinking: enabled` and a supported
`reasoningEffort` (`low`, `high`, `max`, or `off`); Runtime does not accept
`thinking.budget_tokens`.

## Verify

```powershell
Invoke-RestMethod http://192.168.68.55:8000/health
Invoke-RestMethod http://192.168.68.55:8000/v1/models
```

In DSH run `/ds41f-mlx`. It should show:

```text
ds41f-mlx official-route companion
  route: official "deepseek-official"
  endpoint: http://192.168.68.55:8000
  endpoint source: official DeepSeek connection "llm-deepseek"
  readiness: ready (...)
  model: deepseek-v4.1-flash
  ...
```

## Endpoint resolution

| Order | Source | Result |
| --- | --- | --- |
| 1 | `runtime.baseURL` on this plugin row | Used as given. |
| 2 | Base URL of the official DeepSeek connection | Reused unless it is the public API. |
| 3 | Neither | Activation fails with an actionable message. |

## Configuration

| Key | Default | Meaning |
| --- | --- | --- |
| `route.mode` | `official` | Observe the official route. `local` is the legacy separate-provider mode and is not recommended for 1017. |
| `route.target` | `deepseek-official` | Provider id observed in official mode. |
| `runtime.baseURL` | official connection's baseURL | Runtime Messages root; the official route owns its own endpoint setting. |
| `runtime.probeIntervalMs` / `probeTimeoutMs` | `15000` / `2000` | Probe cache and deadline. |
| `log.enabled` / `dir` / `maxBytes` / `maxFiles` | `true` / `$DSH_HOME/logs/ds41f-mlx` / `8 MiB` / `5` | Content-free JSONL ring. |
| `vision.mode` | `off` | `record` logs image dimensions/patches; never acts. |
| `status.command` | `true` | Registers `/ds41f-mlx`. |
| `provider.*` | legacy defaults | Consulted only by `route.mode: local`. |

## Legacy local mode

`route.mode: local` keeps the old separate `ds41f-mlx` provider for diagnostic
or no-credential setups. It does **not** inherit the official route's 1017
thinking controls and must not be used as the primary 1017 path.

## Security

The Runtime is unauthenticated and serves plain HTTP on a trusted LAN. Use a
placeholder official credential, do not send a real public API key to the
Runtime, and do not expose the Runtime to the internet.

## Limitations

- The sidecar logs observed official-route calls but does not gate or rewrite
  them.
- Streaming refusals after HTTP 200 have no client status/request id; R1 covers
  non-2xx only.
- The Vision estimator is arithmetic only; no offload.
- The Plugin Manager browser rendering is a client-side check.

## Development

```sh
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --test test/*.test.js
```

The local legacy mode retains the P3/P5 evidence in the repository history; the
official route is authoritative for 1017.
