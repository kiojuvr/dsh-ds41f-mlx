# `dsh-ds41f-mlx` のインストール

`dsh-ds41f-mlx` は、ローカルの ds41f-mlx Runtime を **公式
`deepseek-official` 経路**から観測します。

## 前提

- DSH `>=0.2.2-rc.3 <0.5.0-0`（`0.3.x` / `0.4.x` 系。`0.3.0-rc.1`、`0.3.0-rc.5`、
  `0.4.0-rc.1` で確認済み）
- 到達可能な ds41f-mlx Runtime（例: ポート 8000）
- プロファイルに公式 DeepSeek 接続（`llm-deepseek`）があること
- Runtime に Flash-1017 または Flash-1214 のチェックポイントが導入されており、
  `deepseek-flash` / `deepseek-v41-flash` / `deepseek-v4.1-flash` のいずれかの
  alias を受け付けること

## プラグインのインストール

公開パッケージ名は `@kioju/dsh-ds41f-mlx` で、DSH 上では
`dsh-ds41f-mlx` として表示されます。

```powershell
dsh plugin --profile <profile> add @kioju/dsh-ds41f-mlx
```

リポジトリから直接導入することもできます。

```powershell
dsh plugin --profile <profile> add github:kiojuvr/dsh-ds41f-mlx
```

開発時は clone してローカルパスを追加します。

```powershell
git clone https://github.com/kiojuvr/dsh-ds41f-mlx.git $env:USERPROFILE\src\dsh-ds41f-mlx
dsh plugin --profile <profile> add `
  $env:USERPROFILE\src\dsh-ds41f-mlx
```

インストール後に DSH を再起動します。

## 公式ルートの設定

エンドポイント、credential、モデルカタログ、**Flash-1017 / Flash-1214 の
思考制御**は公式ルートが所有します。プロファイル上書きで設定します。

```yaml
- id: llm-deepseek
  config:
    baseURL: http://192.168.68.55:8000
    apiKeyEnv: DS41F_LOCAL_API_KEY
    # まずは思考を止めてターンが終了することを確認する
    thinking: disabled
    reasoningEffort: off
    maxTokens: 393216

# Runtime は公式 session-log ingestion を実装しない
- id: session-log-deepseek
  config:
    enabled: false
```

本物の公開 API key ではなく、ダミー値を使ってください。

```powershell
$env:DS41F_LOCAL_API_KEY = "local-placeholder"
```

Runtime は認証を持たないため、この値はローカル Runtime へ送られます。

## 選択と確認

DSH を再起動し、公式の **DeepSeek-V4.1-Flash** を選んで `/ds41f-mlx` を実行
します。`route: official "deepseek-official"` と Runtime endpoint が表示され
ます。

```powershell
Invoke-RestMethod http://192.168.68.55:8000/health
Invoke-RestMethod http://192.168.68.55:8000/v1/models
```

`/health` が `status: ready` / `model_ready: true` であることを確認します。

## 思考制御

公式 route の `thinking` と `reasoningEffort` を使います。

- `thinking: disabled` + `reasoningEffort: off` — 思考なし。まずはこちらで
  思考が止まることを確認。
- `thinking: enabled` + `reasoningEffort: low|high|max` — 思考あり。
  `thinking.budget_tokens` は Runtime が明示的に拒否します。

Runtime は `thinking: disabled` と `off` 以外の effort の組み合わせを拒否します。

sidecar はこれらの設定を上書きしません。

## fail-open の挙動

公式接続が公開 API のまま、または custom endpoint がない場合、sidecar は診断を
1行出して不活性になります。route も request observer も登録せず、公式 route の
動作は変更されません。

## endpoint の継承

`runtime.baseURL` を省略すると、sidecar は公式 `llm-deepseek` 接続の Base URL
を probe します。プラグイン行の `runtime.baseURL` は probe/status/log 用の上書き
であり、公式 route 自体の endpoint は変更しません。公式 route の Base URL は
Settings または上記 patch で設定してください。

## セキュリティ

平文 HTTP、Runtime 認証なしです。信頼できる LAN のみで使用し、インターネットへ
公開しないでください。
