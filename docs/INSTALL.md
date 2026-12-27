# Install `dsh-ds41f-mlx`

`dsh-ds41f-mlx` observes a local ds41f-mlx Runtime through the **official
`deepseek-official` route**.

## Prerequisites

- DSH `>=0.2.2-rc.3 <0.5.0-0` (the `0.3.x` and `0.4.x` lines; verified on
  `0.3.0-rc.1`, `0.3.0-rc.5` and `0.4.0-rc.1`).
- ds41f-mlx Runtime reachable at port 8000 (reference).
- An official DeepSeek connection (`llm-deepseek`) configured in the profile.
- The Runtime has a Flash-1017 or Flash-1214 checkpoint installed, and accepts
  one of its aliases: `deepseek-flash`, `deepseek-v41-flash` or
  `deepseek-v4.1-flash`.

## Install the plugin

The published package is `@kioju/dsh-ds41f-mlx`; DSH shows it as
`dsh-ds41f-mlx`.

```powershell
dsh plugin --profile <profile> add @kioju/dsh-ds41f-mlx
```

The repository is installable directly as well:

```powershell
dsh plugin --profile <profile> add github:kiojuvr/dsh-ds41f-mlx
```

For development, clone and add the local package:

```powershell
git clone https://github.com/kiojuvr/dsh-ds41f-mlx.git $env:USERPROFILE\src\dsh-ds41f-mlx
dsh plugin --profile <profile> add `
  $env:USERPROFILE\src\dsh-ds41f-mlx
```

Restart DSH after installing.

## Configure the official route

The official route owns the endpoint, credential, model catalog and the
**thinking controls** for the Flash-1017 / Flash-1214 checkpoint. Set it in the
profile patch:

```yaml
- id: llm-deepseek
  config:
    baseURL: http://192.168.68.55:8000
    apiKeyEnv: DS41F_LOCAL_API_KEY
    # Start with thinking off to verify the turn terminates.
    thinking: disabled
    reasoningEffort: off
    maxTokens: 393216

# The Runtime does not implement official session-log ingestion.
- id: session-log-deepseek
  config:
    enabled: false
```

Use a placeholder credential, not a real public DeepSeek key:

```powershell
$env:DS41F_LOCAL_API_KEY = "local-placeholder"
```

The Runtime has no authentication. The placeholder satisfies the official
client-side credential contract and is sent to the local Runtime.

## Select and verify

Restart DSH, choose the official **DeepSeek-V4.1-Flash** model, and run
`/ds41f-mlx`. The status should name `route: official "deepseek-official"` and
the Runtime endpoint.

```powershell
Invoke-RestMethod http://192.168.68.55:8000/health
Invoke-RestMethod http://192.168.68.55:8000/v1/models
```

`/health` must be `status: ready`, `model_ready: true`.

## Thinking control

Use the official route's `thinking` and `reasoningEffort` settings:

- `thinking: disabled` + `reasoningEffort: off` — deterministic/no thinking;
  start here to confirm thinking stops.
- `thinking: enabled` + `reasoningEffort: low|high|max` — thinking enabled.
  Runtime explicitly rejects `thinking.budget_tokens`.

The Runtime rejects `thinking: disabled` combined with an effort other than
`off`.

The sidecar never overrides these settings.

## Fail-open behavior

When the official connection still names the public API (or no custom endpoint),
the sidecar logs one diagnostic and is inert. It registers no route and no
request observer; the official route is unchanged.

## Endpoint inheritance

If `runtime.baseURL` is omitted, the sidecar probes the base URL of the official
`llm-deepseek` connection. `runtime.baseURL` on the plugin row overrides that for
probe/status/log only; it does not move the official route. Set the official
route's own Base URL in Settings or the patch above.

## Security

Plain HTTP, no Runtime authentication. Use a trusted LAN, a placeholder official
credential, and never expose the Runtime to the internet.
