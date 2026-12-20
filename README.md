# Skills

GitHub Issue 駆動開発を中心とした Claude Code スキル集です。

## スキル一覧

### Issue 駆動開発ワークフロー

| スキル | コマンド | 説明 |
|-------|---------|------|
| dev | `/dev <issue> [auto\|normal] [S\|M\|L\|XL\|fixed:<model>[/<effort>]\|full]` | triage → research → design（UI 変更時）→ plan → review-plan → capture (before) → implement → pr-text → test → review → slim（大規模差分時）→ create-pr（Draft PR 作成選択時）→ quiz → notify-discord を一気通貫で実行。難易度 tier に応じてステップのモデル・スキップを切り替える |
| triage | `/triage <issue> <initial\|confirm\|promote>` | issue の難易度 tier（S / M / L / XL）を判定。判定は Gemini Decisions API（`gemini-decision-1`）、不通時は実行中の LLM が同じ基準で代行。`/dev` から内部呼び出し |
| research | `/research <issue> [mode] [tier]` | 受け入れ条件・影響範囲・実装方法の候補を整理する（選択は plan に委ねる） |
| design | `/design <issue> [mode]` | ユーザー体験・画面構成の変更を伴う issue に対し、2〜3 案の HTML モックアップ・状態仕様・Pros/Cons を比較して UX/UI デザインを確定する（UI 変更なし・軽微時は自動スキップ） |
| plan | `/plan <issue> [mode] [lite]` | research（と design）の結果をもとに実装方法を選択し、TDD ベースの実装計画と動作確認チェックリストを作成（`lite` は S tier 向けの簡易計画） |
| review-plan | `/review-plan <issue>` | plan の影響範囲を独立視点で検証し、修正必須/任意改善として差し戻す |
| capture | `/capture <issue> [before\|after]` | チェックリストの「UI 撮影台本」に沿って UI を撮影し、前後比較用の before / after 素材を保存（UI 変更が無い issue では自動スキップ。side 省略時は実装状況から推定） |
| implement | `/implement <issue>` | plan に基づいてコードを実装 |
| create-pr | `/create-pr <issue> [--text-only] [--ready] [auto\|normal]` | Issue と実装内容から PR タイトル・本文（`pr.md`）を作成し、`gh pr create --attach` でスクリーンショット画像付き Draft PR（`--ready` で Ready PR）を作成。`--text-only` で本文生成のみも可 |
| test | `/test <issue>` | chrome-devtools でチェックリストに沿ってブラウザ動作確認を実行し、UI 変更があれば前後比較 (compare.html) を生成 |
| review | `/review <issue> [tier]` | Antigravity (agy)・Claude (fable)・Codex (astra) の 3 者を並列実行してコードレビュー（全観点を網羅）し、結果を統合 |
| slim | `/slim <issue> [auto\|normal]` | review 完了後の差分を監査し、要件(AC)を壊さずに過剰な抽象化・スコープ外変更・テスト肥大化を削減 |
| codex-review | `/codex-review` | Codex CLI (`gpt-6.2-astra`) にコードレビューを依頼（`/review` から内部呼び出しされる。単独実行も可） |
| quiz | `/quiz [<issue\|PR>] [interactive]` | 変更内容の解説（explainer）と理解確認クイズを生成。空指定なら現在のブランチ差分が対象 |
| pr-comment | `/pr-comment <コメントURL>` | PR レビューコメントの妥当性をコードベースで独立検証し、判定（must/should/nit）と返信文案を作成（返信の投稿は行わない） |

### ツール系

| スキル | コマンド | 説明 |
|-------|---------|------|
| browser | `/browser` | chrome-devtools-mcp の CLI を使ったブラウザ操作（既存接続 or テスト起動を毎回確認） |
| cloud-logging | `/cloud-logging <自然言語クエリ>` | gcloud CLI 経由で Cloud Logging のログを取得・分析 |
| notify-discord | `/notify-discord <メッセージ>` | Discord Webhook でメッセージを送信（初回は webhook URL を保存） |
| nanobanana | `/nanobanana <プロンプト> [--model flash\|pro] [--aspect 16:9] [--size 1K]` | Gemini の画像生成モデル (nanobanana) で画像生成し `tmp/images/` に保存。`GEMINI_API_KEY` 必須 |
| prototype | `/prototype [アイデア]` | アイデアの壁打ち（発散→収束）から、スタック選定・実装・動作確認・デモ整備・フィードバックループまで一気通貫でプロトタイプを作る |
| open | `/open <path>` | ファイルやフォルダを種別に応じて開き分ける（`.md` は grip でブラウザ表示、`.html` はブラウザ表示、フォルダは Finder、その他は Antigravity IDE）。ブラウザは `.agents/skills-config/open/config.json` でテスト用 Chrome プロファイル等を指定。未設定なら初回に質問して保存。同じ URL のタブが開いていればタブを増やさずリロード（CDP 経由） |
| copy | `/copy <path\|text>` | ファイルの中身・テキスト・会話中の直前の出力をクリップボードにコピー（画像は osascript で画像としてコピー） |
| cleanup-branches | `/cleanup-branches [ベースブランチ] [--dry-run] [-y]` | マージ済みのローカルブランチを検出して削除（squash / rebase マージ済みも判定。一覧を確認してから削除し、リモートブランチには触れない）。保護ブランチは `.agents/skills-config/cleanup-branches/config.json` で追加 |
| export | `/export [html\|md] [出力先]` | 会話で直近に調べた・生成した内容を HTML / Markdown ファイルに書き出す（未指定なら html で `tmp/` に保存）。出力後は open スキルのルールで自動的に開く |
| report | `/report [指示 \| <既存 .html>] [--type 調査\|比較\|解説\|その他]` | 会話の成果（調査・比較・解説など）を HTML レポートにまとめ、crit preview で開いてコメント対応まで往復する。生成前に型ごとの質問で前提を確認し、図表を変えた時はスクリーンショットで点検する。連携は crit のみ |

### Firebase 統合

| スキル | 説明 |
|-------|------|
| firebase-auth-internal-app | Firebase Auth を社内向けアプリに統合（Blocking Functions によるドメイン制限、Firestore へのユーザー登録を含む） |
| firebase-emulator | Firebase Emulator Suite への REST / Admin SDK アクセスをリトライなしで行う（`Bearer owner` の使い分け、`127.0.0.1` 固定、データ全削除、Auth Emulator でのトークン取得、症状→原因→対処のトラブルシュート集） |

## 出力

各 Issue 駆動スキルの成果物は `tmp/issues/<issue番号>/` 配下に出力されます。

- `research.md` / `.html` - 調査結果
- `design.md` / `.html` - UX / UI デザイン案（モックアップ・状態仕様・確定デザイン。UI 変更時のみ）
- `plan.md` / `.html` - 実装計画
- `review-plan.md` / `.html` - 計画レビュー結果
- `checklist.html` - 動作確認チェックリスト（`/test` が結果を書き込む状態ファイルのため html 単一）
- `implementation-notes.md` - 計画からの逸脱メモ
- `report.md` / `.html` - 実装レポート
- `pr.md` - PR タイトル・説明文（PR 本文用のため md のまま）
- `review.md` / `.html` - コードレビュー結果
- `quiz.html` - 変更内容の解説と理解確認クイズ
- `screenshots/` - `/test` のスクリーンショット（UI 変更がある場合は `before/`・`after/` と前後比較ビューア `compare.html` を含む）

`/dev` は成果物ごとにタブを開かず、`dev/assets/viewer.html`（左に成果物一覧、右に表示。生成・更新を自動検知してリロード）を issue ごとに 1 タブだけ開きます。

主要な成果物は **md（正・スキル間の伝達用）と HTML（人間レビュー用ビュー）の 2 種**で生成されます。HTML は AC カバレッジ表・TDD フェーズの色分け・Mermaid によるフローチャートやアーキテクチャ図など、Markdown では実現困難なリッチ表現で構造を立体的に伝えるためのものです。

## `/dev` の挙動

`/dev` は mode で質問頻度を制御します。

| mode | 挙動 |
| --- | --- |
| `auto` | 一切質問せず推奨案で一気通貫で進める |
| `normal` | `research` 中の質問（判断材料 HTML 表示後）・`design` の UX/UI 判断（UI 変更あり時）・`plan` の設計判断のみ質問し、それ以降は自動進行 |

- **スキップするステップは難易度 tier から自動で決まります**（個別選択・チェックポイント停止はなし）。tier は省略時に `/triage` が判定（セットアップ直後に仮判定 → research 後に確定 → plan 後に昇格のみ）し、引数で固定もできます

| tier | 内容 | 主な違い |
| --- | --- | --- |
| `S` | 1〜2 ファイルの定型・局所変更 | research / design / review-plan / capture / quiz をスキップ。plan は `lite` |
| `M` | 既存パターンに沿った 1 機能 | 全ステップ。UI 変更なし・軽微なら design、副作用 identifier が無ければ review-plan を自動スキップ |
| `L` / `XL` | 横断・副作用あり / 設計判断・要件曖昧 | 全ステップ（UI 変更なし・軽微なら design は自動スキップ）。上流判断ステップを Fable（Claude Code）/ Neon（agy）に引き上げ |
| `fixed:<model>[/<effort>]` | 判定なし・スキップなし | 全ステップを指定した model / effort で実行（UI 変更なし・軽微時の design / capture は自動スキップ）。`full` は Claude Code では `fixed:fable/xhigh`、agy では `fixed:neon/xhigh` |

- **モデルの使い分け**: 全ステップを別コンテキスト（Claude Code は subagent、agy は `agy -p` 子プロセス）で実行し、tier × ステップごとにフル ID で model と effort を固定します
  - **Claude Code**: 判断が後段にカスケードするステップ（research 本体・design・plan・コードレビュアー・XL の review-plan / implement）だけ **Fable**、それ以外（M/L の implement・test・作業系・dev 本体セッション）は **Opus 5.5** に落として Fable 枠の消費を抑えます
  - **Antigravity (`agy`)**: 共通 Gemini クォータ枠の中で、上流設計・計画・高難度監査・XL 実装（design・plan・L/XL の research と review agy レビュアー・XL の review-plan / slim・XL の implement は `gemini-pro-orchestrator-neon`＋Helium Executor）に **Neon**、主力実装・並列調査・検証・可逆/軽中量監査・dev 本体セッションに **Helium**（M/L の implement・L の review-plan / slim・S/M の review agy レビュアーは `xhigh`）を割り当てる 2 軸構成で運用します
- **フル ID と effort の固定**: 粗いエイリアス（Claude Code の `model: opus`、agy の `invoke_subagent` `pro`/`flash`）は使いません。Claude Code では `skills/dev/assets/agents/dev-{opus,fable}-{low,medium,high,xhigh,max}.md` をユーザー承認のもと `~/.claude/agents/` へ配置して `subagent_type` で起動し、agy では `agy --model <full-id> -p`（`gemini-helium-<effort>` / `gemini-4-<model>-<effort>`）でフル ID を直接指定します。セッションの `/model` はオーケストレーション（dev 本体）にのみ影響します（Claude Code は Opus 5.5 以上、agy は Helium Medium を推奨）
- **normal モードの質問**: subagent は直接ユーザーに質問できないため、サブスキルは先に判断材料（背景・選択肢・Pros / Cons 等）を HTML に書き出した上で質問を `questions.json` に書いて一旦停止し、`/dev` がビューアにその HTML を表示してから AskUserQuestion で代行し、回答を戻して同じ subagent を文脈を保ったまま再開します（質問リレー）
- **作業開始前に `issue-<issue番号>` ブランチに切り替えます**（無ければベースブランチから自動作成。未コミットの変更がある場合は中断してユーザーに対処を促します）
- `/review-plan` で**修正必須**が出た場合は `/plan` → `/review-plan` のサブループを最大 3 回まで回します
- `/test` でチェックリスト失敗時は `/plan` から再計画するループを最大 3 回まで回します（S は 1 回）
- `/review` で **must 指摘**が出た場合は `/implement`（修正）→ `/review` のループを最大 3 回まで回します（S は 2 回）
- S で上限に達した場合は tier 判定の誤りとみなして M に昇格し、残りを M として続行します
- 再計画で見落としが判明した間接依存・暗黙の必須セットは、`plan` / `review-plan` の config（プロジェクトの `.agents/skills-config/<skill>/config.json`。`npx skills update` で消えない場所）の `attentions` に追記され、以降の手戻り防御に転用されます

## インストール

```bash
# 全スキル
npx skills add tanabee/skills --skill '*'

# 対話的に選択
npx skills add tanabee/skills
```
