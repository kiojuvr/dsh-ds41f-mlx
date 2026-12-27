# dsh-ds41f-mlx

A DeepSeek Harness **sidecar for a local ds41f-mlx Runtime** used through the
official `deepseek-official` connection. It tells you whether that connection is
healthy and what happened to your model calls, without changing them.

The Runtime serves one checkpoint variant selected at provisioning:
DeepSeek-V4.1-Flash-1017 (the current production variant) or Flash-1214. The
official route owns its model catalog, **thinking controls**, request extensions
and credential handling. This plugin adds probe/status/logging around that route.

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

- It does **not** replace the official route, its model catalog, thinking
  settings, replay metadata, compaction or session log.
- It is **not** a Runtime and does not load the model.
- It does **not** upload logs.

The official mode is deliberately inert when the official connection still
points at the public API or names no custom endpoint: the sidecar logs one
diagnostic and returns without registering a listener or mutating a request.
The official route remains fully authoritative.

## Requirements

| Requirement | Detail |
| --- | --- |
| ds41f-mlx Runtime | Running and reachable from the Harness host (port 8000 in the reference deployment), with a Flash-1017 or Flash-1214 checkpoint and one of its aliases: `deepseek-flash`, `deepseek-v41-flash` or `deepseek-v4.1-flash`. |
| DeepSeek Harness | `>=0.2.2-rc.3 <0.5.0-0` (`engines.dsh`). |
| Official route | The `deepseek-official` connection must be configured to use the Runtime endpoint. |
| Git | On the Harness host; install from the shared GitHub repository. |

The Runtime has **no authentication**. The official route still requires its own
credential configuration; use a **placeholder API key** for a local Runtime, not
a real public DeepSeek key.

## Compatibility

DSH evaluates `engines.dsh` with semver's `includePrerelease`, so a range that
ends below a release line still admits that line's prereleases: a `<0.4.0-0`
bound admits `0.4.0-rc.1` but would have refused `0.4.0` itself. The
declaration is `>=0.2.2-rc.3 <0.5.0-0`, which admits every `0.2.2` – `0.4.x`
release and refuses the whole untested `0.5.0` line, prereleases included.

| DSH release | Status |
| --- | --- |
| `0.2.2-rc.3` – `0.2.3` | Declared; the bundle was built against this line. |
| `0.3.0-rc.1` | Verified: the bundle mounts, and its probe and attempt log run. |
| `0.3.0-rc.5` | Verified: the full suite passes against the installed release. |
| `0.3.0` | Accepted by the declaration; not run here. |
| `0.4.0-rc.1` | Verified: the full suite passes against an npm installation. |
| `0.4.0` | Accepted by the declaration; not run here. |
| `0.5.0-0` and later | Refused until verified. |

The attempt log's turn/step coordinates come from the loop's `agent/request`
waterfall. DSH 0.3.0 and 0.4.0 still dispatch it for existing listeners but mark
it deprecated; if a later release drops it, the recorder keeps writing records
and reports `turn`/`step` as `unknown` instead of failing a call.

## Install

From the npm registry — the package is `@kioju/dsh-ds41f-mlx`, and DSH lists
it as `dsh-ds41f-mlx`:

```powershell
dsh plugin --profile <profile> add @kioju/dsh-ds41f-mlx
```

From the repository:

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
    # Avoid a runaway thinking turn first; raise effort after verification.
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
`thinking.budget_tokens`. The Runtime rejects `thinking: disabled` combined
with an effort other than `off`.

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
| `runtime.baseURL` | official connection's baseURL | Runtime Messages root; the official route owns its own endpoint setting. |
| `runtime.probeIntervalMs` / `probeTimeoutMs` | `15000` / `2000` | Probe cache and deadline. |
| `log.enabled` / `dir` / `maxBytes` / `maxFiles` | `true` / `$DSH_HOME/logs/ds41f-mlx` / `8 MiB` / `5` | Content-free JSONL ring. |
| `vision.mode` | `off` | `record` logs image dimensions/patches; never acts. |
| `status.command` | `true` | Registers `/ds41f-mlx`. |

The Runtime bounds the entire JSON request at 32 MiB.
`provider.maxInlineRequestImageBytes` defaults to 12 MiB and is validated
against that limit (at most 33,554,431 bytes).

## Security

The Runtime is unauthenticated and serves plain HTTP on a trusted LAN. Use a
placeholder official credential, do not send a real public API key to the
Runtime, and do not expose the Runtime to the internet.

## Limitations

- The sidecar logs observed official-route calls but does not gate or rewrite
  them.
- Turn/step coordinates rely on `agent/request`, which DSH marks deprecated;
  without it a record carries `unknown` coordinates.
- Streaming refusals after HTTP 200 have no client status/request id; R1 covers
  non-2xx only.
- The Vision estimator is arithmetic only; no offload.
- The Plugin Manager browser rendering is a client-side check.

## Development

```sh
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --test 'test/*.test.js'
```

The suite resolves the host transport from `DSH_INSTALL_DIR`, so run it from a
DSH environment; without that variable the installation-dependent tests skip.
`test/compatibility.test.js` asks the running installation's own
`evaluatePluginCompatibility` whether this manifest is acceptable.

The official route is authoritative for the 1017 and 1214 checkpoints.
