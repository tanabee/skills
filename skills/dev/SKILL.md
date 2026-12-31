---
name: dev
description: GitHub issue から計画・実装・テスト・レビュー・PR テキスト・理解確認まで一気通貫で行う。難易度 tier に応じてステップのモデル・effort・スキップを切り替える。
allowed-tools: Bash, Read, Glob, Grep, Write, Edit, Agent, SendMessage, Skill, AskUserQuestion, TaskCreate, TaskUpdate, TaskList
disable-model-invocation: true
---

GitHub issue ( $ARGUMENTS ) に対して、計画から PR テキスト作成・理解確認まで一気通貫で実行する。

## 引数

`$ARGUMENTS` は `<issue> [mode] [tier]` の形式で受け取る。

- `<issue>`: issue 番号(`123`、`#123`)または URL。必須。空の場合はユーザーに issue 番号を質問する。URL が渡された場合は issue 番号を抽出し、以降のステップには正規化済みの issue 番号(例: `123`)を渡す
- `[mode]`: 慎重度合い。`auto` / `normal`。省略可(開始時セットアップで質問する)
- `[tier]`: 難易度。`S` / `M` / `L` / `XL` / `fixed:<model>[/<effort>]` / `full`。省略時は `/triage` が判定する。指定時は triage を一切呼ばない
  - `fixed:<model>[/<effort>]`: tier 判定もスキップもせず、**全ステップを指定した model / effort で実行する**
    - Claude Code 環境: 例 `fixed:opus/high`。`full` は `fixed:fable/xhigh` の別名
    - Antigravity (`agy`) 環境: 例 `fixed:helium/xhigh`、`fixed:neon/xhigh`(フル ID `fixed:gemini-helium-xhigh`、`fixed:gemini-4-neon-xhigh` や `fixed:gemini-pro-orchestrator-neon` 形式も可)。`full` は `fixed:neon/xhigh`(`gemini-4-neon-xhigh`)の別名

## ステップ定義表

**本スキルにおけるステップの唯一の定義**。タスク登録・実行手順はすべてこの表と次の「実行形態表」を参照する。ステップを増減する場合はこの 2 表の修正だけで完結させること。

| # | ステップ | 呼び出し | 主な成果物 | 前提成果物 | 並列 |
|---|---|---|---|---|---|
| 1 | triage-initial | `/triage <issue> initial` | triage.json | — | — |
| 2 | research | `/research <issue> <mode> <tier>` | research.md/.html | — | — |
| 3 | triage-confirm | `/triage <issue> confirm` | triage.json | research.md | — |
| 4 | design | `/design <issue> <mode>` | design.md/.html | research.md | — |
| 5 | plan | `/plan <issue> <mode>`(S は `/plan <issue> <mode> lite`) | plan.md/.html, checklist.html | research.md(S は不要), design.md(任意) | — |
| 6 | triage-promote | `/triage <issue> promote` | triage.json | plan.md | — |
| 7 | review-plan | `/review-plan <issue>` | review-plan.md/.html | plan.md, checklist.html | — |
| 8 | capture-before | `/capture <issue> before auto` | screenshots/before/ | checklist.html | — |
| 9 | implement | `/implement <issue> auto`(ループからの再実行は `/implement <issue> auto fix`) | コード, diff.patch, implementation-notes.md, report.md/.html | plan.md | — |
| 10 | pr-text | `/create-pr <issue> --text-only` | pr.md | plan.md, report.md | A |
| 11 | test | `/test <issue> auto` | checklist.html 更新, screenshots/after/, compare.html | checklist.html, implementation-notes.md | A |
| 12 | review | `/review <issue> <tier>` | review.md/.html | 実装済みコード | — |
| 13 | slim | `/slim <issue> auto` | slim.md/.html, diff.patch 更新 | review.md | — |
| 14 | create-pr | `/create-pr <issue> auto` | Draft PR(画像添付含む) | pr.md | — |
| 15 | quiz | `/quiz <issue>` | quiz.html | report.md, review.md | B |
| 16 | notify-discord | `/notify-discord <サマリ>` | — | — | B |

- 成果物はすべて `tmp/issues/<issue番号>/` 配下
- **成果物の 2 種生成(md/.html)**: research / design / plan / report / review-plan / review は md(正・スキル間の伝達用)と html(人間レビュー用ビュー)の 2 種。スキルは md を読み、無ければ html にフォールバックする。checklist.html は `/test` が結果を書き込む状態ファイルのため html 単一
- **design の自動スキップ**: ユーザー体験・画面構成の変更を伴わない issue(`research.md` の `UI 変更` が `なし` または `軽微`、あるいは `tier: S`)では起動せず自動スキップし、dev-state.json の `skips` / `skip_reasons` に記録して `plan` へ進む
- **capture-before の自動スキップ**: UI 変更を伴わない issue(checklist.html に「UI 撮影台本」が無い等)では、スキル側が撮影せずスキップを報告する。dev はこの報告を受けたらスキップ扱いとして dev-state.json に記録し、次へ進む
- **slim の自動スキップ**: `review` ループ完了後の差分（`origin/<base>` 比較）が **追加行 400 未満 かつ 変更ファイル 5 件以下** の場合、または `tier: S` の場合は起動せず自動スキップし、dev-state.json の `skips` / `skip_reasons` に記録して DoD ゲートへ進む。`slim` がコードを変更した場合は、`pr-text` を再実行して `pr.md` を最新差分に同期してから DoD ゲートへ進む（**`prod_changed: true` で本番コードを変更した場合**は、あわせて `slim` 差分のみを対象にした軽量 `review` 再確認を実行し、`must` が出たら該当 hunk を切り戻してから進む）

### 実行形態表(tier × ステップ)

実行環境ごとに **フル ID で model と effort を固定**し、各ステップを別コンテキストとして起動する(inline で動くのは dev 本体だけ)。

- **Claude Code(`runtime: "claude-code"`、`subagent_type` を取る Agent ツールがある環境)**: 値は `agent:<model>/<effort>` / `skip`。Agent ツールの `subagent_type` に **`dev-<model>-<effort>`** を指定し、**`model` 引数は渡さない**(フロントマターで `opus` = `claude-opus-5-5[1m]`、`fable` = `claude-fable-5-2` に固定。`model: opus` エイリアスは環境により Opus 5 に解決されるため使わない)。セッションは **Opus 5.5 以上**を推奨(※4)
- **Antigravity(`runtime: "agy"`、`invoke_subagent` / `ask_question` ツールがある環境)**: 値は `cli:<full-id>` / `skip`。`run_command` で **`agy --mode auto --output-format json --model <full-id> -p "<prompt>"`** を非対話起動し、フル ID(`gemini-helium-{low,medium,high,xhigh}`、`gemini-4-{neon,hydrogen,carbon}-{low,medium,high,xhigh}` および `gemini-pro-orchestrator-neon`)で厳密に固定する。`invoke_subagent`・`.agents/agents/*.md`・`run_workflow` の `model` は粗いエイリアス(`pro` / `flash` / `flash_lite` / `inherit`)しか受け付けないため使わない。セッションは **Gemini Helium(`gemini-helium-medium` 等)** を推奨(※4)
- **その他の実行環境(Codex CLI・Cursor 等)**: 表を使わず全ステップ inline(後述「Claude Code・agy 以外の実行環境」)

#### Claude Code の実行形態表

| ステップ | S | M | L | XL | fixed:\<model\>/\<effort\> |
|---|---|---|---|---|---|
| triage-initial | agent:opus/medium(tier 引数指定時は skip) | ← | ← | ← | skip |
| research | skip | agent:opus/high | agent:fable/high | agent:fable/xhigh | agent:\<model\>/\<effort\> |
| └ ファンアウト Agent(research 内) | — | opus/low | opus/medium | opus/medium | \<model\>/\<effort\> |
| triage-confirm | skip | agent:opus/medium | agent:opus/medium | agent:opus/medium | skip |
| design | skip | agent:fable/high ※7 | agent:fable/high ※7 | agent:fable/xhigh ※7 | agent:\<model\>/\<effort\> ※7 |
| plan | agent:opus/medium(lite) | agent:fable/high | agent:fable/xhigh | agent:fable/max | agent:\<model\>/\<effort\> |
| triage-promote | skip | agent:opus/medium | agent:opus/medium | agent:opus/medium | skip |
| review-plan | skip | agent:opus/high ※1 | agent:opus/xhigh | agent:fable/xhigh | agent:\<model\>/\<effort\> |
| capture-before | skip | agent:opus/low | agent:opus/low | agent:opus/low | agent:\<model\>/\<effort\> |
| implement | agent:opus/medium | agent:opus/xhigh | agent:opus/xhigh | agent:fable/xhigh ※3 | agent:\<model\>/\<effort\> |
| pr-text | agent:opus/low | agent:opus/low | agent:opus/low | agent:opus/medium | agent:\<model\>/\<effort\> |
| test | agent:opus/low ※2 | agent:opus/low | agent:opus/medium | agent:opus/medium | agent:\<model\>/\<effort\> |
| review(親: 収集・統合) | agent:opus/low | agent:opus/low | agent:opus/low | agent:opus/low | agent:\<model\>/\<effort\> |
| └ Claude レビュアー(review 内) | fable/high(正確性・副作用のみ) | fable/high | fable/high | fable/high | \<model\>/\<effort\> |
| slim | skip | agent:opus/high ※9 | agent:fable/high ※9 | agent:fable/high ※9 | agent:\<model\>/\<effort\> ※9 |
| create-pr | agent:opus/low ※8 | agent:opus/low ※8 | agent:opus/low ※8 | agent:opus/low ※8 | agent:\<model\>/\<effort\> ※8 |
| quiz | skip | agent:opus/low | agent:opus/medium | agent:opus/medium | agent:\<model\>/\<effort\> |
| notify-discord | agent:opus/low | agent:opus/low | agent:opus/low | agent:opus/low | agent:\<model\>/\<effort\> |
| dev 本体(状態管理・DoD ゲート・config 学習・質問リレー) | inline(セッションモデル。**Opus 5.5 以上を推奨** ※4) | ← | ← | ← | inline |

#### Antigravity (`agy`) の実行形態表

| ステップ | S | M | L | XL | fixed:\<model\>[/\<effort\>] |
|---|---|---|---|---|---|
| triage-initial | cli:gemini-helium-medium(tier 引数指定時は skip) | ← | ← | ← | skip |
| research | skip | cli:gemini-helium-high | cli:gemini-4-neon-high | cli:gemini-4-neon-xhigh | cli:\<full-id\> |
| └ ファンアウト(research 内) | — | gemini-helium-low | gemini-helium-medium | gemini-helium-medium | \<full-id\> |
| triage-confirm | skip | cli:gemini-helium-medium | cli:gemini-helium-medium | cli:gemini-helium-medium | skip |
| design | skip | cli:gemini-4-neon-high ※7 | cli:gemini-4-neon-high ※7 | cli:gemini-4-neon-xhigh ※7 | cli:\<full-id\> ※7 |
| plan | cli:gemini-helium-medium(lite) | cli:gemini-4-neon-high | cli:gemini-4-neon-xhigh | cli:gemini-4-neon-xhigh | cli:\<full-id\> |
| triage-promote | skip | cli:gemini-helium-medium | cli:gemini-helium-medium | cli:gemini-helium-medium | skip |
| review-plan | skip | cli:gemini-helium-high ※1 | cli:gemini-helium-xhigh ※5 | cli:gemini-4-neon-xhigh | cli:\<full-id\> |
| capture-before | skip | cli:gemini-helium-low | cli:gemini-helium-low | cli:gemini-helium-low | cli:\<full-id\> |
| implement | cli:gemini-helium-medium | cli:gemini-helium-xhigh | cli:gemini-helium-xhigh | cli:gemini-pro-orchestrator-neon ※3 | cli:\<full-id\> |
| pr-text | cli:gemini-helium-low | cli:gemini-helium-low | cli:gemini-helium-low | cli:gemini-helium-medium | cli:\<full-id\> |
| test | cli:gemini-helium-low ※2 | cli:gemini-helium-low | cli:gemini-helium-medium | cli:gemini-helium-medium | cli:\<full-id\> |
| review(親: 収集・統合) | cli:gemini-helium-low | cli:gemini-helium-low | cli:gemini-helium-low | cli:gemini-helium-low | cli:\<full-id\> |
| └ 3 者レビュアー(review 内) | gemini-helium-xhigh(正確性・副作用のみ) + Fable 5.2 + GPT-6.2 Astra | gemini-helium-xhigh + Fable 5.2 + GPT-6.2 Astra | gemini-4-neon-high + Fable 5.2 + GPT-6.2 Astra | ← | 既存維持 ※6 |
| slim | skip | cli:gemini-helium-high ※9 | cli:gemini-4-neon-high ※9 | cli:gemini-4-neon-high ※9 | cli:\<full-id\> ※9 |
| create-pr | cli:gemini-helium-low ※8 | cli:gemini-helium-low ※8 | cli:gemini-helium-low ※8 | cli:gemini-helium-low ※8 | cli:\<full-id\> ※8 |
| quiz | skip | cli:gemini-helium-low | cli:gemini-helium-medium | cli:gemini-helium-medium | cli:\<full-id\> |
| notify-discord | cli:gemini-helium-low | cli:gemini-helium-low | cli:gemini-helium-low | cli:gemini-helium-low | cli:\<full-id\> |
| dev 本体(状態管理・DoD ゲート・config 学習・質問リレー) | inline(セッションモデル。**Gemini Helium (`gemini-helium-medium` 等) を推奨** ※4) | ← | ← | ← | inline |

- triage-initial は tier が未確定の時点で実行するため、tier 引数が無い限り常に `agent:opus/medium`(Claude Code)/ `cli:gemini-helium-medium`(agy)
- ※1 M の review-plan は、plan.md の「副作用 identifier」セクションが空 **かつ** `.agents/skills-config/review-plan/config.json` の `attentions` に plan の変更対象へ該当する項目が無い場合、dev が自動スキップしてよい(dev-state.json に理由を記録)
- ※2 S の test は checklist の内容に従う(UI 変更が無ければ unit テスト項目だけになり、ブラウザ操作は発生しない)
- ※3 **XL だけ implement を Fable / `gemini-pro-orchestrator-neon` に残す**。XL の定義が「実装方式の候補間でアーキテクチャが変わる / AC が未確定」であり、**plan が具体的になりえない**(実装時にしか決まらない判断が本質的に残る)ため。agy の XL 実装では、設計判断を Neon・ファイル編集とテスト実行を Helium Executor へ自動分業する `gemini-pro-orchestrator-neon` を `--settings '{"orchestrator":{"executor":"gemini-helium-high"}}'` 付きで起動する(セッション限定適用のため `settings.json` を書き換えない)。M / L は plan が「探索の代替」(正確なパス・シグネチャ・テストケース。`/plan` の「記述の原則」)まで書けている前提で Opus / Helium に落とす。**M / L の effort は常に xhigh**(`dev-opus-xhigh` / `gemini-helium-xhigh`): 低 effort はツール呼び出しを統合してターン数を減らすが、implement で減るのは**検証のターン**(テスト実行・変更後の再読・確認)であり、安くなった分だけ確認を省いた実装になるため
- **M / L で plan が曖昧だった場合の守りは予測ではなく feedback で行う**: implement が二回目の設計をして失敗したら、test 失敗ループの内側(implement 単独リトライ。**Fable / Neon 消費 0**)が拾い、実装では直せないと判断したら `status: needs-replan` で plan 巻き戻しに出る(後述)。内側リトライが安いので、plan 具体度を事前に採点して model を振り分ける機構は置かない(指標を増やすと較正対象が増え、判定を外したときの切り分けも難しくなる)
- ※4 **dev 本体はセッションモデルで動く唯一の部分**。15 ステップの起動・要約の受領・state 更新・HTML オープン・DoD 判定・質問リレーで **80〜100 ターン**を回し、毎ターン文脈全体を再送する(SKILL.md だけで 12〜15k、終盤 30k 前後)。
  - **Claude Code**: セッションが Fable だと **どのステップより多く Fable 枠を消費しうる**(幅 50k〜2M)。dev 本体の判断(DoD 証跡の照合・attentions 追記要否・質問リレー)は Opus で足りるので、**セッションは Opus 5.5 以上を推奨**(`/model` の選択肢から明示的に選ぶ。`opus` エイリアスは Opus 5 を指しうるので使わない)
  - **agy**: Neon・Helium・Hydrogen・Carbon・Orchestrator は**同一の Gemini クォータ枠**を共有するため、セッションが Neon / Carbon / Orchestrator だと 80〜100 ターンのオーケストレーションで共通枠を大きく削る。dev 本体は **Gemini Helium(`gemini-helium-medium` 推奨)** で動かす(Hydrogen と同一単価ながら出力トークン削減と長文脈処理が大きく優れる)。表の Neon / Orchestrator 配置はセッションモデルに依存せず、切り替えても各ステップの model は変わらない
- ※5 **agy における Neon × Helium 2 軸構成と独立監査**: Helium は Hydrogen と同一単価で知能・速度・出力効率・長文脈処理のすべてを上回るため、標準の実行形態表は **Neon(上流設計・計画・高難度監査・XL 統括)と Helium(主力実装・並列調査・検証・可逆/軽中量監査・進行)の 2 軸**に統一する(Carbon・Hydrogen は標準表では使わず、`fixed:` による手動指定時のみ許可)。L の `review-plan` は `neon-xhigh` が書いた計画を別プロセス・異モデルの `gemini-helium-xhigh` で独立監査し、XL の `review-plan` は `plan` とは別プロセスの `gemini-4-neon-xhigh` で思考履歴を引き継がずに成果物のみを検証する
- ※6 `/review` 内の 3 者並列レビューは agy 実行時も他社 2 者(`claude-fable-5-2` + `gpt-6.2-astra`)との並列体制を維持する。agy レビュアー枠は tier 連動とし、S / M は `gemini-helium-xhigh`(他社 2 者と補完しつつ高速・低単価化)、L / XL(および tier 未指定の単独 `/review`)は `gemini-4-neon-high` で実行する(`fixed:` 指定時は既存維持)
- ※7 `design` は `research.md` の `UI 変更` が `あり(...)`(体験・画面構成の変更)のときだけ実行し、`なし` または `軽微(...)` なら dev が自動スキップする(`dev-state.json` の `skips` / `skip_reasons` に記録)。体験・UI 判断は後続の `plan` / `implement` / `test` にカスケードするため Fable / Neon を割り当てる
- ※8 `create-pr` は開始時セットアップで「Draft PR まで作成する」を選んだ場合のみ DoD ゲート通過後に実行する(`create_pr: false` ならスキップして `dev-state.json` に記録)。作成時は `pr.md` と揃った `screenshots/before|after/` をまとめて `gh pr create --draft --attach` で投稿し、PR URL を `dev-state.json` の `pr_url` に記録する
- ※9 `slim` は `review` ループ完了後に実行する(`origin/<base>` 比較で追加行 400 未満 かつ 変更ファイル 5 件以下なら自動スキップ)。過度に保守的な「見送り」バイアスを抑え、`review.md` の過剰設計指摘を的確にさばくため、agy では M に `gemini-helium-high`、L / XL に **`gemini-4-neon-high`** を割り当てる(Claude Code は L / XL に Fable)。`slim` で変更が入った場合は `pr-text` を再実行して `pr.md` を最新差分に同期し、**`prod_changed: true`(本番コード変更あり)の場合のみ `slim` 差分に絞った軽量再レビュー**を挟む(Test のみの変更は不要)
- 「└」の行はサブスキル内部で起動する Agent / 子プロセス。research / review が tier 引数から model / effort を決める
- `fixed:` の検証と展開:
  - **Claude Code**: `dev-<model>-<effort>` で起動する。`<model>` が `opus` / `fable` 以外か effort が省略された場合は、**Opus 5 に落ちる可能性があるエイリアス起動はせず**、ユーザーに「定義が無い」と報告して停止する(`auto` でも)
  - **agy**: `fixed:<model>/<effort>` は **`helium` のみ `gemini-helium-<effort>`**、それ以外(`neon` / `hydrogen` / `carbon`)は `gemini-4-<model>-<effort>` に展開する(`fixed:gemini-helium-...` / `fixed:gemini-4-...` / `fixed:gemini-pro-orchestrator-neon` 等のフル ID 直接指定も可)。有効なフル ID は `gemini-helium-{low,medium,high,xhigh}`・`gemini-4-neon-{low,medium,high,xhigh}`・`gemini-4-hydrogen-{low,medium,high,xhigh}`・`gemini-4-carbon-{low,medium,high}`・`gemini-pro-orchestrator-neon` の **16 種のみ**(Hydrogen は切り戻し・比較用、Carbon は手動エスカレーション用に許可)。存在しない組み合わせ(例: `gemini-4-helium-*`、`carbon/xhigh`、廃止済みの `argon/*`、effort 省略)や粗いエイリアス(`pro` / `flash`)が指定された場合は fallback せず「定義が無い」と報告して停止する(`auto` でも)
- normal モードで質問が発生しうるステップ(research / design / plan)は「質問リレー」で扱う(後述)。subagent / 子プロセス化のために auto に落とすことはしない(implement / test は normal でも質問せず自動進行させるため `auto` で起動する)
- 線引きの原則: **判断が後段にカスケードするステップ(L/XL の research 本体・design・M〜XL の plan・L/XL のコードレビュアー・L/XL の slim・XL の review-plan / implement)だけ Fable / Neon に残し、作業・診断・軽中量の可逆監査寄りのステップは Opus 5.5 / Helium に落とす**。旧モデル・軽量モデル(Opus 5 以前 / Sonnet / Haiku / Gemini 3.8 Flash)は精度リスクを取ってまで使わず、安くしたければ Opus / Helium の effort を下げる
- **implement を Fable / Neon から外す根拠**: implement は全ステップ中最大の消費源だが、plan が「探索の代替」になる具体度(正確なパス・シグネチャ・テストケース)まで書けていれば implement に残る判断は少なく、Opus 5.5 / Helium(`xhigh`)で足りる。plan が具体的になりえない XL だけ Fable / `gemini-pro-orchestrator-neon`(Executor は `gemini-helium-high`)に残す(※3)
- **effort を下げて節約してよいステップ**: 長い文書を一度に書く quiz / pr-text / research の執筆部分。**implement と plan では effort を下げない**(前者は減るターンが検証のターンであり、後者は判断の質がそのまま後段にカスケードする)

### 実行環境の準備(model と effort を固定する)

- **Claude Code(`runtime: "claude-code"`)**:
  Agent ツールの `model` 引数はエイリアス(`opus` / `fable` 等)しか受け付けず、`opus` は環境によって Opus 5 に解決される。effort も引数では渡せない。どちらも subagent 定義(`~/.claude/agents/*.md`)の frontmatter でだけ固定できるため、本スキルの `assets/agents/` にある **10 ファイル** `dev-{opus,fable}-{low,medium,high,xhigh,max}.md`(`model` をフル ID で固定 + `effort` 固定)を使う。セットアップ時に次を行う:
  1. `~/.claude/agents/dev-opus-*.md` / `dev-fable-*.md` の 10 ファイルが存在し、`assets/agents/` と内容が一致するか `diff -q` で確認する。すべて一致していればそのまま進む。不足・差分がある、または旧 `dev-effort-*.md` が残っている場合は、**ユーザーに変更対象を提示して承認を得た上で** `assets/agents/` からのコピー(`mkdir -p ~/.claude/agents`)や旧定義の整理を行う(自動での無断変更はしない。承認されなければ `agents_ready: false` として停止する)。追加・更新は数秒で自動反映される(再起動不要)
  2. ただし `~/.claude/agents/` を今回新規作成した場合(そのスコープで初のエージェント定義)は Claude Code の再起動まで定義が読まれない。その旨をユーザーに伝え、**再起動後の再実行を案内して停止する**
  3. `dev-<model>-<effort>` を Agent ツールが受け付けない場合も同様に**停止して報告する**。`general-purpose` + `model` エイリアスへの fallback は行わない(Opus 5 に落ちる経路を残さないため)。dev-state.json に `agents_ready: false` と理由を記録する
- **Antigravity(`runtime: "agy"`)**:
  エージェント定義ファイルの配置は不要(`--model <full-id>` でフル ID を直接渡せるため)。セットアップ時に `command -v agy` で CLI が実行可能か確認し、可能なら `agents_ready: true` を記録する。実行不可の場合は粗いエイリアスしか持たない `invoke_subagent` へは fallback せず、`agents_ready: false` と理由を記録して**停止して報告する**

### Claude Code・agy 以外の実行環境(全ステップ inline)

実行形態表と前節は Claude Code の Agent ツールまたは agy CLI 子プロセス起動を前提にしている。**Codex CLI・Cursor など、どちらでも動いていない環境から呼ばれた場合は、ユーザーに確認せず自然に「全ステップを自分(その AI のセッションモデル)で inline 実行する」を選ぶ**。

- **判別**: 開始時に利用可能なツールを見て、`subagent_type` を取る Agent ツールがあれば `"claude-code"`、`invoke_subagent` / `ask_question` があれば `"agy"`、それ以外は「その他」(例 `"codex"`)として dev-state.json の `runtime` に記録する
- **triage は 3 つとも skip**(tier は主に model 選択に効くもので、inline では判定の価値が薄い)。tier 引数があればそのスキップ集合とループ上限を使い、無ければ **`M` として扱う**(`tier_source: "runtime-default"`。何も skip しない)
- **各ステップ**: ステップ定義表の順に、サブスキルを本会話内で実行する(Skill ツール相当が無ければサブスキルの SKILL.md を読んでその指示に従う)。`models` は全ステップ `inline` と記録し、並列グループは表の順の直列で実行する。サブスキル内部のファンアウト(research / review)は各 SKILL.md の規定に従う(review は agy・Claude (`claude -p --model claude-fable-5-2 --effort high`)・Codex (`gpt-6.2-astra`) の 3 者を並列実行し、統合は実行中の AI 自身が行う)
- **質問**: AskUserQuestion 相当の手段があればそれを、無ければ通常のメッセージで質問して回答を待つ。サブスキルも inline なので質問リレーは発生しない(サブスキルが直接質問する)。`research` / `design` で質問する場合は必ず事前に判断材料(選択肢・Pros / Cons・推奨案・モックアップ等)を `research.md/.html` または `design.md/.html` に書き出し、ビューアが開けるなら該当ページ(`#research` / `#design`)に切り替えてから質問する。入力待ちの `waiting` 記録(後述)は同様に行う
- **省くもの**: セッションモデルの確認(セットアップ質問 3)・エージェント定義の準備(`agents_ready: null`)・タスク管理ツールが無い環境での TaskCreate 系。成果物ビューアは `/open` 相当でブラウザを開けるなら開き、開けなければ各ステップ完了時に成果物パスを案内するだけにする(`viewer: false`)
- それ以外(ステップ順・前提成果物・ループ・DoD・config 学習)は Claude Code / agy と同じ

## 開始時セットアップ

以下を **1 回の AskUserQuestion(agy では `ask_question`)にまとめて** 質問する(mode が引数で指定済みなら質問 1 は省く)。このセットアップ質問は mode の「質問しない」制約の適用対象外。

1. **mode**: `auto` / `normal`(推奨: `normal`)
2. **Draft PR 作成**: `DoD 通過後に push して Draft PR を作成する` / `pr.md 生成のみ(push・PR 作成はしない)`(推奨: `作成する`)
3. **セッションモデル**(推奨セッションモデルでないときだけ表示): `このまま続行` / `中断して /model で切り替え後に再実行`(推奨: 中断して切り替え)。理由は実行形態表 ※4

スキップするステップは tier から決まり、チェックポイント停止も設けない(特定ステップを飛ばしたい場合は tier 引数で調整する。例: research を飛ばすなら `S`)。

### セッションモデルの確認

セットアップ質問を出す前に、自身が動いているモデルを確認する(システムプロンプトや設定変更通知のモデル名で判定)。

- **Claude Code 環境**:
  - **Opus 5.5 以上**: 何もしない(質問 3 は出さない)
  - **Fable**: 質問 3 を含める。理由は Fable 枠の消費(※4)
  - **Opus 5 以前 / Sonnet / Haiku**: 質問 3 を含める。理由は dev 本体の判断精度(DoD 判定・config 学習)
  - 「中断」が選ばれたら dev-state.json を書かずに終了し、`/model` で Opus 5.5 以上を選んで `/dev <同じ引数>` を再実行するよう案内する
- **Antigravity (`agy`) 環境**:
  - **Gemini Helium(`gemini-helium-*`)**: 何もしない(質問 3 は出さない)
  - **Neon / Carbon / Orchestrator(および Claude Opus・Sonnet 等)**: 質問 3 を含める。理由は共通クォータ枠の大量消費(※4)
  - **Gemini 4 Hydrogen(`gemini-4-hydrogen-*`)**: 質問 3 を含める。理由は同単価で出力効率と長文脈処理が優れる Helium への切替推奨(※4)
  - **Gemini 3.8 Flash 等の旧・軽量モデル**: 質問 3 を含める。理由は dev 本体の判断精度(DoD 判定・config 学習)
  - 「中断」が選ばれたら dev-state.json を書かずに終了し、`/model` で `Gemini Helium (Medium)` 等を選んで `/dev <同じ引数>` を再実行するよう案内する
- 「続行」なら `session_model` を dev-state.json に記録して進める(**auto でも質問 3 は出す**。セットアップ質問は mode の適用対象外)
- `fixed:` / `full` 指定時も同じ(各ステップが上位モデルで動くことと、dev 本体が上位モデルで動くことは別の消費)

セットアップ質問の直後に「実行環境の準備」(前述)を行い、`agents_ready` を dev-state.json に記録する。

### Gemini API キーの準備(triage 用)

triage を呼ぶ run(tier 引数なし、かつ Claude Code / agy)だけ、セットアップ質問の直後 ― ユーザーが PC の前にいて 1Password の承認に応じられるうち ― に 1 回だけ行う。以降のステップは 1Password を呼ばない(離席中の承認待ちで triage が fallback に落ちるのを防ぐ)。

1. `find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'dev-gemini-key.*' -mmin +1440 -delete` で、異常終了した過去 run の残骸(24 時間超)を掃除する
2. 環境変数 `GEMINI_API_KEY` があれば何もしない(`gemini_key_file: null`。triage が環境変数を使う)
3. 無ければ `~/.agents/.skills-config/dev/config.json` の `gemini_key_op`(`{ "item": "<1Password の項目名>", "field": "<フィールドのラベル>" }`)を読み、**1 回の Bash 呼び出しで**一時ファイルへ直接書く(値を標準出力・モデルの文脈に出さない):

   ```bash
   umask 077; f="$(mktemp "${TMPDIR:-/tmp}/dev-gemini-key.XXXXXX")" \
     && { printf 'x-goog-api-key: '; op item get "<item>" --fields "label=<field>" --reveal; } > "$f" 2>/dev/null \
     && [ "$(wc -c < "$f")" -gt 30 ] && echo "$f" || { rm -f "$f"; echo failed; }
   ```

   成功したら出力されたパスを dev-state.json の `gemini_key_file` に記録する。config 未設定・`op` 無し・取得失敗なら `gemini_key_file: null` のまま進む(triage は fallback で動く)
4. **破棄**: `/dev` が終わるとき(正常完了・ループ上限などの失敗終了・ユーザーによる中断のいずれも)に `rm -f <gemini_key_file>` し、dev-state.json の `gemini_key_file` を `null` に戻す。再開時に記録済みのパスが無ければ 1〜3 をやり直す
5. triage の末尾サマリの `source` が fallback だった場合は、理由(`no_api_key` 等)を完了報告に 1 行で出す(黙って fallback し続けるのを防ぐ)

run ごとに別ファイルなので、別 repo で並列に `/dev` を回しても衝突しない。ファイルの中身は cat / Read で開かない。

## tier の確定と反映

1. tier 引数が指定されていればそれを採用し、`tier_source: "user"` とする。triage は呼ばない
2. 指定が無ければ、セットアップ直後に `triage-initial` を実行して仮 tier を得る(S の見極めが目的。迷えば M になる)
3. research 完了後に `triage-confirm` で確定する。**以降のステップの model / effort・スキップはこの結果で決める**
4. plan 完了後に `triage-promote` を実行し、昇格があれば以降に反映する(降格はしない)
5. tier が確定・変化するたびに dev-state.json の `tier` / `tier_source` を更新し、確定時に「tier と各ステップの model / effort(実行形態表の該当列)」を提示してそのまま続行する(確認のために停止しない)

## 状態の永続化(dev-state.json)

セットアップ完了時に `tmp/issues/<issue番号>/dev-state.json` を書き出し、ステップの開始・完了・ループ突入・tier 変更のたびに更新する。

```json
{
  "issue": 123,
  "issue_url": "https://github.com/<owner>/<repo>/issues/123",
  "mode": "normal",
  "create_pr": true,
  "pr_url": null,
  "tier": "M",
  "tier_source": "gemini-decision",
  "fixed": null,
  "skips": ["quiz"],
  "runtime": "claude-code",
  "agents_ready": true,
  "session_model": "claude-opus-5-5[1m]",
  "gemini_key_file": null,
  "viewer_url": "http://localhost:48123",
  "waiting": null,
  "models": { "triage-initial": "opus/medium", "research": "opus/high", "plan": "fable/high" },
  "timings": {
    "research": { "started": "2026-10-08T10:00:00+09:00", "finished": "2026-10-08T10:12:30+09:00" },
    "review-plan": [
      { "started": "2026-10-08T10:20:00+09:00", "finished": "2026-10-08T10:23:40+09:00" },
      { "started": "2026-10-08T10:28:00+09:00", "finished": "2026-10-08T10:30:15+09:00" }
    ]
  },
  "agents": { "research": "<agentId>" },
  "loops": { "review_plan": 0, "test_inner": 0, "test_outer": 0, "review": 0 },
  "test_failures": [["[AC2] 不正なメールでエラー"], ["[AC2] 不正なメールでエラー"]],
  "steps": { "triage-initial": "completed", "research": "in_progress" }
}
```

- `issue_url` はセットアップ時に `gh issue view <issue> --json url -q .url` で取得して記録する(ビューアがリンクにする。取得できなければ省略)
- `create_pr` はセットアップ質問で選んだ Draft PR 作成の有無(`true` / `false`)。`pr_url` は `create-pr` ステップで作成・更新した PR の URL(未作成時は `null`)
- `skips` は tier から導出した結果(自動スキップ含む)の記録。人が選ぶ項目ではない
- `fixed` は `fixed:` 指定時のみ `{ "model": "opus", "effort": "high" }` (agy では `{ "model": "neon", "effort": "high" }` のようにモデル名と effort に分けて記録する — ビューアが `<model>/<effort>` で表示するため)
- `models` は各ステップを実際に起動した `<model>/<effort>` またはフル ID(`gemini-4-neon-high` 等)の記録(ループで再実行しても同じ model なら上書きでよい)。`timings` はステップの開始・完了時刻(ISO 8601)。**ループで同じステップ(`review-plan`・`review`・`plan`・`implement`・`test`・`pr-text` 等)を再実行するときは上書きせず、`[{ "started": ..., "finished": ... }, ...]` の配列にして各回の開始・完了時刻をすべて保持する**(1 回目の実行は単一オブジェクトでも要素 1 の配列でもよい。2 回目開始時に配列化して追記する)。どちらもビューアの dashboard が表示する。`agents` は質問リレーの再開に使う識別子(Claude Code は `agentId`、agy は `--output-format json` で返る `conversation_id`。ステップ完了時に消してよい)
- `runtime` は dev 本体が動いている実行環境(`claude-code` / `agy` / `codex` 等)
- `agents_ready` は指定環境でのフル ID 起動準備が整ったか(false なら停止している。fallback は無い。Claude Code・agy 以外では `null`)
- `waiting` はユーザーの回答待ちで停止している間だけ非 null(後述「入力待ちの記録」)。ビューアが実行中と区別して表示する
- `viewer_url` は `assets/viewer-server.mjs` が起動したローカル HTTP ビューアの URL(`http://localhost:<port>`)。サーバ未起動・`file://` フォールバック時は `null`
- `gemini_key_file` は triage 用 API キーの一時ファイルのパス(値そのものは書かない。「Gemini API キーの準備」)。環境変数を使う run・未取得・破棄後は `null`
- `session_model` は dev 本体が動いているモデル。Fable や Neon のまま続行した run を後から集計で見分けるために記録する
- `loops.test_inner` は外側に出るたび 0 にリセットする。`test_failures` は内側の各ラウンドで失敗した checklist 項目名の配列(早期エスカレーション判定に使う。外側に出たらクリアする)
- `/dev` 開始時に同 issue の dev-state.json が既に存在する場合は内容を読み、未完了の最初のステップからの再開をユーザーに提案する(auto では自動で再開)。tier は記録済みの値を使う

## 成果物ビューア(1 タブで全成果物を見る・HTML 上で回答＆コメント)

ステップごとに html を別タブで開くと、ループの再生成も含めてタブが増え続ける。代わりに本スキルの **`assets/viewer-server.mjs`**(依存ゼロの軽量 Node HTTP サーバ、標準 HTTP のみで WS / SSE なし)で `assets/viewer.html` と成果物ディレクトリを配信し、**issue ごとに 1 タブだけ** 開いて使い回す。HTTP 配信にすることで、PC(Chrome の `--allow-file-access-from-files` 不要・`cmux` でも可)と **Antigravity モバイル(Remote Control の `localhost` プレビュー)** の両方で同一 URL を開ける。

- **起動**: セットアップ完了時(`dev-state.json` 書き出し直後)に、対象成果物ディレクトリを渡してバックグラウンド起動する:
  - agy: `run_command` (`IsDaemon: true`) で `node <本スキルの assets/viewer-server.mjs> <成果物ディレクトリの絶対パス>` を起動
  - Claude Code: `nohup node <本スキルの assets/viewer-server.mjs> <成果物ディレクトリの絶対パス> >/dev/null 2>&1 &` の後、`<成果物ディレクトリ>/.viewer-server.json` の `url` を読む
  - 同一ディレクトリで既に健全なサーバが稼働中なら、`viewer-server.mjs` は既存 URL を出力して即終了する(ポート自動割当のため複数 issue の並列実行でも衝突しない)。取得した `http://localhost:<port>` を `dev-state.json` の `viewer_url` に記録する
- **URL**: `<viewer_url>/#<page>`(例: `http://localhost:48123/#research`)。**チャットに URL を提示するときはバッククォートで囲まない**(Antigravity モバイルでタップしてアプリ内プレビューを開けるようにするため)
- **開くタイミング**: `viewer_url` 取得直後に `/open <viewer_url>/#dashboard`(agy は `../open/SKILL.md` の手順)で 1 回開く。以降は各ステップ完了後、および **質問リレーでユーザーに質問する直前** に `#<page>` 付きで同様に呼ぶ(`implement` は開始時にも `#implement` で切り替える)。`/open` は同 URL のタブがあればリロード、ハッシュ違いならページ内遷移にするのでタブは増えない
- **ビューアの挙動**:
  - 先頭の `dashboard` は `dev-state.json`、`implement` は `diff.patch` を描画。3 秒ごとに成果物・`questions.json`・`viewer-comments.json` を標準 HTTP でポーリングし、更新を自動反映する
  - **インライン回答**: 質問待ち(`questions.json` が該当ページに対応)のとき、HTML 内の該当セクション直下(`sectionId` または見出し一致、無ければ先頭)へインタラクティブな選択カードを自動注入し、選択のたびに `POST /api/questions/save` で自動保存する。下部バーの **`確定`** で `POST /api/submit` (`action: "submit"`) を発火する
  - **`Preview | Comment` モード＆右ペイン `Comments`**: 任意の成果物ページ(`research` / `design` / `plan` / `review` 等)で `Comment` モード(`c` キーでも切替)にすると、`crit` 同様に任意の段落・見出し・表・カードをクリック/タップしてアンカー付きコメントをその場送信(`Shift + Enter` / `Cmd+Enter` / `送信`)できる(`action: "comment"`)。PC は右ペイン、スマホ幅(`< 960px`)は下部シートに自動切替
  - **フォールバック**: `node` が使えない等で `viewer-server.mjs` を起動できない場合のみ、従来の `file://<assets/viewer.html>?dir=file://<成果物ディレクトリ>/#<page>`(読み取り専用)または個別 `.html` を `/open` で開く(`viewer_url: null`)

| ステップ | page | 備考 |
|---|---|---|
| (セットアップ完了時) | `dashboard` | dev-state.json から進捗・各ステップの model / effort・実行回数・所要時間(合計と各回)・ループ回数・DoD を表示(自動更新) |
| research | `research` | |
| design | `design` | UX/UI 変更時のみ生成。モックアップ・状態仕様・Pros / Cons 比較を表示 |
| plan | `plan` | checklist.html も同時生成されるが plan を表示 |
| review-plan | `review-plan` | |
| implement(開始時) | `implement` | `diff.patch` を描画。タスク完了ごとに自動更新され、実装中の進行状況と差分を確認できる |
| implement(完了時) | `report` | `diff.patch` も最終更新される(`implement` タブでいつでも確認可) |
| test | `checklist` | compare.html があれば `compare` |
| review | `review` | review-agy / review-claude / review-codex / context は一覧に出さない(中間成果物) |
| slim | `slim` | 自動スキップ時は未生成またはスキップ理由のみ |
| quiz | `quiz` | |

## 作業ブランチの準備

セットアップ完了後、タスク登録・ステップ実行より前に実行する。実装コミットがベースブランチや無関係なブランチに混ざるのを防ぐガード。

1. **ベースブランチの確定**: `tmp/config.json` の `base_branch` を読む。無ければ `git remote show origin` の HEAD branch から検出し、`tmp/config.json` に保存する(以降 `<base>`)
2. `git rev-parse --abbrev-ref HEAD` で現在のブランチ名を取得する。期待するブランチ名は **`issue-<issue番号>`**
3. 比較して分岐:
   - **一致**: そのまま進む
   - **不一致**: `git rev-parse --verify issue-<issue番号>` で存在確認し、存在すれば checkout、存在しなければ以下を順に実行
     1. `git status --porcelain` で未コミットの変更を確認。**変更がある場合は中断してユーザーに対処を促す**(自動 stash / commit / discard はしない)
     2. `git fetch origin <base>`
     3. `git checkout -b issue-<issue番号> origin/<base>`(ローカル `<base>` を経由しない)
4. 既存のブランチ名規約が `issue-<issue番号>` と異なるプロジェクトでは、動作を変える前にユーザーに相談する

## タスク管理

TaskCreate 系ツールがある環境(Claude Code)では、tier 確定後(tier 引数指定時はセットアップ直後、それ以外は triage-initial 直後)、ステップ定義表の各ステップ(実行形態表で skip のものを除く)を TaskCreate で一括登録する。triage-confirm で tier が変わりスキップ集合が変わった場合はタスクを追加・削除して同期する。TaskCreate 系ツールが無い環境(agy 等)では TaskCreate は省き、dev-state.json の `steps` 更新のみで進捗を管理する。

- 各ステップの開始直前に `in_progress`、正常完了で即座に `completed` に更新する(バッチ更新しない)
- 同時に `in_progress` にできるのは原則 1 タスク。**例外: 同じ並列グループのステップは同時に `in_progress` にしてよい**
- ループ突入時は既存タスクを `in_progress` のまま保ち、必要ならループ内サブタスク(例: `replan-round-2`)を追加する
- 上限到達などで失敗終了する場合は、残タスクを削除して dev-state.json に理由を記録し、ユーザーに報告する

## 実行手順

ステップ定義表の順に実行する。各ステップで:

1. **スキップ判定**: 実行形態表で skip(自動スキップ条件を含む)なら呼び出しを行わず、dev-state.json の `skips` に記録して次へ
2. **前提成果物の確認**: 表の「前提成果物」が存在するか確認する。存在しない場合(スキップや前回実行の欠如による):
   - サブスキル側に fallback があればそれに委ねる
   - fallback が無い場合: 警告を dev-state.json に記録し、続行可能なら続行、不可能ならそのステップもスキップ扱いにする
3. **実行**: 実行形態表に従って起動する(Claude Code は Agent ツール `subagent_type: dev-<model>-<effort>`、agy は `agy -p --model <full-id>` 子プロセス。後述「ステップの依頼形式」)。`implement` は起動直前(`steps.implement` を `in_progress` に更新した直後)にも `/open <ビューア URL>#implement` を呼んで `implement` タブに切り替える。normal の `research` / `design` / `plan` で `status: needs-input` が返ったら「質問リレー」で回答を戻して再開する
4. **ビューアの切り替え**: 個別の `.html` は開かない。ステップ完了後に `/open <ビューア URL>#<page>`(Claude Code は Skill ツール、agy は `../open/SKILL.md` の手順)を呼び、「成果物ビューア」の該当ページに切り替える(page はステップ → page 表のとおり。ループでの再生成・更新時も同様。ビューアは変更を自動検知して表示中ページをリロードするので、切り替え以外の操作は不要)

### mode の挙動

| mode | 挙動 |
| --- | --- |
| `auto` | パイプライン中は一切ユーザーに質問せず一気通貫で進める。research / design / plan / implement / test のすべてを `auto` で実行し、**置いた仮定は各成果物に明記させる** |
| `normal` | **research 中の質問(判断材料 HTML 表示後)・design の UX/UI 判断(UI 変更あり時)・plan の設計判断のみ**ユーザーに質問する。それ以外(tier 確定・implement・test・config 追記)は中断せず自動進行する |

- `research` / `design` / `plan` には dev の mode をそのまま渡す(例: `/design 123 normal`)。`implement` / `test` は `normal` でも質問せず自動進行させるため常に `auto` で呼び出す
- subagent / 非対話子プロセスには対話質問ツールが無い。normal での質問(`research` / `design` / `plan`)は「質問リレー」で dev が代行する
- ループ上限到達・DoD 未充足かつループ上限到達時の報告は mode に関わらず必ず行う

### ステップの依頼形式(Claude Code Agent / agy 子プロセス)

- **Claude Code(`runtime: "claude-code"`)**: Agent ツール(`subagent_type: dev-<model>-<effort>`。実行形態表の値。`model` 引数は渡さない)で起動する。起動時に返る `agentId` を dev-state.json の `agents.<step>` に記録する
- **Antigravity(`runtime: "agy"`)**: 依頼プロンプトを `tmp/issues/<issue番号>/prompt-<step>.txt` に書き出し、`run_command` で以下を実行する(`</dev/null` で stdin 待ちハングを防ぐ):
  ```bash
  agy --mode auto --output-format json --model <full-id> -p "$(cat <output-dir絶対パス>/prompt-<step>.txt)" </dev/null
  ```
  XL の `implement`(`--model gemini-pro-orchestrator-neon`)では、Executor をセッション限定で Helium に固定するため `--settings '{"orchestrator":{"executor":"gemini-helium-high"}}'` を併せて渡す。
  完了時に stdout の JSON から `conversation_id` と `response` を取り、`conversation_id` を dev-state.json の `agents.<step>` に記録し、`response` から末尾サマリを読む

どちらの環境でも、プロンプトに以下を含める:

- 対象スキルの実行指示(呼び出し引数はステップ定義表のとおり。`research` / `design` / `plan` には dev の mode をそのまま渡し、`implement` / `test` には常に `auto` を渡す):
  - Claude Code: Skill ツールで対象スキルを実行すること(例: `Skill ツールで review-plan を args「123」で実行してください`)
  - agy: `<本スキルのディレクトリ>/../<対象スキル>/SKILL.md` を読んで `$ARGUMENTS` を `<呼び出し引数>` として実行すること(サブスキル内部から別スキルを呼ぶ場合も同様に隣ディレクトリの `SKILL.md` を読むこと。成果物をブラウザで開く操作は呼び出し元の dev が行うため行わないこと)
- リポジトリルートと成果物ディレクトリ(`tmp/issues/<issue番号>/`)の**絶対パス**
- サブスキルに `auto` を渡すとき(dev が `auto` の全ステップ、および `implement` / `test`): 「ユーザーへの質問はできない。判断に迷う場合は保守的に倒し、その旨を成果物に明記する」という制約
- サブスキルに `normal` を渡すとき(`research` / `design` / `plan`): 「AskUserQuestion / ask_question は使えない。質問が必要になったら、**先に判断材料(背景・関連コード根拠・選択肢ごとの Pros / Cons・推奨案、`design` では HTML モックアップ含む)を成果物 HTML(`research` なら `research.md/.html`、`design` なら `design.md/.html`、`plan` で `research.html` が無い場合は `plan.md/.html`)に書き出してから** `tmp/issues/<issue番号>/questions.json` に書き、最終メッセージを `status: needs-input` として一旦終了せよ。**HTML 未生成のまま質問してはならない**。回答は再開時のメッセージで渡す」という質問リレーの指示(フォーマットは後述)
- 「検索は Grep ツールまたは `git grep` / `rg` を使い、Bash の `grep -r` / `find <dir>` は使わない(gitignore されたファイルや機密ファイルを誤って走査しないため)」という制約
- 最終メッセージの 1 行目は `status: done` または `status: needs-input`。続けて返すサマリの形式:
  - triage: tier / source / 決め手(3 行)
  - research: AC 数、未確認の仮定の件数、難易度シグナルの要約(3 行)
  - design: 採用したデザイン案、対象画面数、主な状態遷移(スキップ時は理由)
  - plan: 選択した実装方法、タスク数、副作用 identifier 数、tier 昇格推奨の有無(lite 時)
  - implement: 完了したタスク数、Deviations の件数、`fix` 時は直した内容(または `status: needs-replan` と plan の何を直すか)
  - review-plan: 判定(OK / 差し戻し)、must / should / OK の件数、must の要旨(1 行ずつ)
  - implement: 変更ファイル数、Deviations の件数と要旨、lint / type check の結果
  - review: must / should / nit の件数、複数一致(3 者 / 2 者)の件数、ブロッカー概要、総合判断
  - slim: 変更有無(適用 / 変更なし / スキップ)、`prod_changed: true / false`、Before → After の差分変化と削減率、主な削減内容、テスト・lint・typecheck 結果
  - test: 失敗項目の有無と件数、compare.html の有無
  - capture / pr-text / quiz / notify-discord: 生成した成果物のパスと要点(capture はスキップ理由があればそれ)
  - create-pr: 作成・更新した PR URL、状態(Draft / Ready)、添付した画像件数(スキップ・失敗時は理由)

### 質問リレー(normal モードの subagent / 子プロセスからの質問)

**原則**: ビューアが `dashboard` のまま・判断材料の HTML が表示されていない状態でユーザーに質問してはならない。

1. `status: needs-input` が返ったら、ユーザーに質問する前に **判断材料 HTML の存在確認とビューア切り替え** を行う:
   - 対象ステップに応じた表示ページを決める:
     - `research` → `research`(`research.html` 必須)
     - `design` → `design`(`design.html` 必須)
     - `plan` → `plan.html` があれば `plan`、無ければ `research.html` があれば `research`
   - **HTML 未生成ガード**: `research` で `research.html` が存在しない(または空)場合、`design` で `design.html` が存在しない(または空)場合、あるいは `plan` で `plan.html` も `research.html` も存在しない場合は、**ユーザーに質問しない**。そのまま同じセッションを再開し「判断材料の HTML(`research.html` / `design.html` 等)が未生成のためユーザーに質問できない。先に判断材料(背景・選択肢・Pros / Cons・推奨案、`design` ではモックアップ含む)を md / html に書き出してから、再度 `questions.json` と `status: needs-input` を返せ」と差し戻す
   - `tmp/issues/<issue番号>/questions.json` を読み、dev-state.json の `waiting`(後述。`page` に上記の表示ページ名を含める)を書き込む
   - **質問を提示する直前に**、`/open <ビューア URL>#<page>`(Claude Code は Skill ツール、agy は `../open/SKILL.md` の手順。`viewer: false` の場合は該当 `.html` ファイルを直接 `/open`)を呼び、**ビューアで判断材料の HTML を表示した状態にする**
2. **ビューア上で回答・コメントを受け付ける(`viewer_url` がある場合の標準経路)**:
   - チャットにタップ可能なリンク(`<viewer_url>/#<page>`、**バッククォートで囲まない**)と質問件数を簡潔に提示し、同時に `assets/wait-submit.mjs` をバックグラウンド起動してターンを終了する(完了通知で自動復帰する):
     ```bash
     node <本スキルの assets/wait-submit.mjs> <成果物ディレクトリの絶対パス>
     ```
     (agy は `run_command` で `WaitMsBeforeAsync: 500`, `IsDaemon: false`, `NotificationTimeoutSeconds: 600`、Claude Code は `Bash` の `run_in_background: true`)
   - `wait-submit.mjs` が終了したら stdout の JSON を読み、`action` で分岐する:
     - **`action: "comment"`(箇所指定の質問・レポート更新依頼)**: `openComments`(対象 `page`・`anchor.selector` / `label` / `excerpt`・ユーザー発言)を確認し、担当サブスキルへ中継して(または該当成果物が完了済みなら直接)`<page>.md` → `<page>.html` を更新する(図解追加・説明の分かりやすさ改善・前提訂正等)。更新後、`tmp/issues/<issue番号>/viewer-comments.json` の該当スレッドに `{ "author": "agent", "body": "<対応内容>", "at": "<ISO8601>" }` を追記し `status` を `"resolved"` に更新してから、**再度 `wait-submit.mjs` を起動して次ラウンドを待つ**(ビューアは 3 秒ポーリングで更新と返信を自動反映する)
     - **`action: "submit"`(回答の確定)**: `questions.json` に保存済みの `answers` を確認し、ステップ 3 へ進む
   - **フォールバック(`viewer_url` が `null` の場合のみ)**: 従来どおり `questions.json` の内容をそのまま `AskUserQuestion`(agy は `ask_question` ツールスキーマに変換)で提示し、回答を `questions.json` の `answers` に書き込む
3. `dev-state.json` の `waiting` を `null` に戻してから、文脈を保持したまま同じセッションを再開する:
   - Claude Code: SendMessage で同じ subagent(`agents` に記録した `agentId`)に「questions.json に回答を書いた。続きから進めよ」と送る
   - agy: `agents` に記録した `conversation_id` を `--conversation` に渡して再開する:
     ```bash
     agy --mode auto --output-format json --model <full-id> --conversation "<conversation_id>" -p "tmp/issues/<issue番号>/questions.json に回答を書いた。続きから進めよ" </dev/null
     ```
4. `status: done` が返るまで 1〜3 を繰り返す(research は 1 テーマずつ質問するので複数回になりうる。毎回最新の判断材料が反映された HTML をビューアで表示してから回答を待つ)
5. 再開できない(subagent や会話履歴が失われた等)場合は、questions.json の回答を含めて同じステップを新規起動する(サブスキルは既存成果物と回答を読んで再開する)

questions.json のフォーマット(AskUserQuestion と同じ構造 + 任意で `sectionId`):

```json
{
  "step": "research",
  "round": 1,
  "questions": [
    { "question": "...", "header": "AC", "sectionId": "sec-ac", "multiSelect": false,
      "options": [ { "label": "...", "description": "..." } ] }
  ],
  "answers": null
}
```

- `sectionId`(任意): 成果物 HTML 内の該当セクション要素の `id` または `data-sec` 属性値。指定すると `dev viewer` がそのセクション直下にインライン回答カードを配置する(省略時は `header` の見出し一致 → 先頭配置に自動フォールバック)
- `answers` は `{ "<question>": "<回答(自由入力含む)>" }` の形(ビューア経由なら自動保存、フォールバック時は dev が書く)。ループ上限到達の報告や既存 dev-state.json からの再開確認は dev 自身の対話なのでリレーの対象外。

### 入力待ちの記録(dev-state.json の `waiting`)

ユーザーの回答を待って停止する箇所では、質問を出す**直前**に dev-state.json の `waiting` を書き、回答を受けて再開した直後に `null` に戻す。ビューアはこれで「実行中」と「回答待ち」を区別する(ビューア上は紫からオレンジ+⏸ に変わり、ターミナルに戻って回答すべきことが分かる)。

```json
"waiting": { "kind": "question", "step": "research", "page": "research", "since": "2026-10-08T10:05:00+09:00", "summary": "AC 確定・設計方針の確認(質問 1 件)" }
```

| kind | 発生箇所 |
|---|---|
| `question` | 質問リレー(`research` / `design` / `plan` からの `needs-input`) |
| `loop-limit` | ループ上限到達・DoD 未充足で判断を仰ぐ報告 |
| `resume` | 既存 dev-state.json からの再開提案 |

- `step` は待ちの原因になったステップ(dev 自身の質問なら直前に完了した・または次に実行するステップ)。`page` は質問リレー時に判断材料を表示するビューアのページ名(`research` / `plan` 等。省略時はビューアが `step` から推定)。`since` は ISO 8601。`summary` は 1 行(質問リレーなら questions.json の先頭 `header` と質問数)
- セットアップ質問は dev-state.json 書き出し前なので対象外。その他の環境での inline 実行でサブスキルが直接質問する場合も、dev が把握できる範囲(ステップ開始前・完了後の自分の質問)で同様に書く

### 並列グループの実行

- **グループ A(pr-text ∥ test)**: 2 つの subagent(agy では 2 つの `run_command`)を**同一ターンで並列起動**する。両方の完了を確認してから review へ進む(`test` は `auto` 実行のため質問リレーは発生しない)
- **グループ B(quiz ∥ notify-discord)**: DoD ゲートと `create-pr`(選択時)の後に同一ターンで並列起動し、両方の完了を確認してから `/dev` を終了する
- グループ内の片方がスキップされた場合、残りを単独で通常実行する

### notify-discord への引数

dev が実施内容のサマリを組み立てて `/notify-discord <サマリ>` として渡す。**pitch の要領**(結論・成果を先頭に、続けて要点)で構成する: 何ができたか(1-2 行)→ 作成した Draft PR の URL(`pr_url` がある場合)→ tier と使ったモデル → テスト・レビュー結果の要点 → 実施ステップ → 主要成果物のパス(詳細な解説は quiz.html の解説パートを案内)。notify-discord 側からユーザーへの質問が発生しない状態で呼び出すこと(設定ファイルの存在のみ確認し、URL の値は読み込まない。設定ファイルが無い場合のみ、そのステップを inline で実行する)。

## ループ(4 種)と上限

test 失敗ループは **内側(implement 単独リトライ)と外側(plan 巻き戻し)の二段** に分かれる。内側は implement と test だけを回すので **plan(Fable / Neon)を消費しない**。外側に出ると plan の再実行が発生するため、**内側を使い切ってから外側に出る**。

| ループ | 発動条件 | 戻り先 | 上限(S) | 上限(M 以上・fixed) |
|---|---|---|---|---|
| review-plan 差し戻し | 修正必須(must)が 1 件以上 | plan(修正)→ review-plan 再実行 | —(S は review-plan なし) | 3 回 |
| **test 失敗(内側)** | チェックリストに失敗項目 | **implement(失敗項目の修正)→ test 再実行**。plan には戻さない | test 実行 1 回 | **test 実行 3 回** |
| **test 失敗(外側)** | 内側が上限到達、または**早期エスカレーション条件**に該当 | plan(更新)→ review-plan → implement → …(表の順に再実行。**capture-before と triage は除く**) | 0 回(S は即 M 昇格) | **1 回** |
| review 差し戻し | must 指摘が 1 件以上 | implement(指摘の修正)→ review 再実行 | review 実行 2 回 | review 実行 3 回 |

- **早期エスカレーション条件**: 内側で **同一の checklist 項目が 2 回連続して失敗**したら、内側上限を待たずに外側へ出る。同じ箇所で 2 回転ぶのは実装の揺らぎではなく計画の欠陥のサインで、3 回目を回しても同じ箇所で転ぶため(待ち時間の純損失)。失敗項目が毎回違う場合は内側上限まで回す。判定には `checklist.html` の失敗項目を使い、各ラウンドの失敗項目を dev-state.json の `test_failures` に記録する
- 外側に出るたび内側カウントを 0 にリセットする。**最悪ケースの test 実行回数 = 内側 3 × (外側 1 + 1) = 6 回**
- **外側を 1 回に絞る理由**: 内側と外側は目的が違う。内側は**実装の欠陥**を直し、ラウンドごとに失敗項目が変わるなら情報が増えている。外側は**計画の欠陥**を直すもので、1 度書き直してもなお失敗するなら「必要な情報がパイプラインに入っていない」(AC が曖昧 / research が足りない / 暗黙の前提が違う)という証拠であり、同じ入力で同じエージェントがもう一度書き直しても出てこない。**そこが人に渡すべき点**。外側 1 周あたり plan の Fable / Neon を払うことも考えると、2 周目の期待値は低い
- 各ループは**独立にカウント**し、dev-state.json の `loops` に記録する。ループで再実行するステップ(`review-plan`・`plan`・`implement`・`test`・`review`・`pr-text` 等)の `timings.<step>` は上書きせず配列に追記し、各ラウンドの所要時間を残す
- **S で上限に達した場合は tier 判定の誤りとみなし、tier を M に昇格して(`tier_source: "loop-promote"`)残りのステップを M として続行する**(research は飛ばしたまま。review-plan と quiz は以降有効になる)。M 以上で上限に達しても解消しない場合はループを終了し、状況をユーザーに報告して判断を仰ぐ(**auto でもここは停止する**)
- **内側リトライでの implement 再実行は `/implement <issue> auto fix` で起動し、失敗した checklist 項目と `/test` の失敗内容をプロンプトに渡す**(何を直すべきか分かる状態で起動する)。計画自体の変更はさせない
- **implement が `status: needs-replan` を返したら、内側カウントに関わらず即座に外側へエスカレーションする**(「計画を直さないと実装では直せない」という implement 側からの申告)。返ってきた「plan の何を直す必要があるか」を `/plan` の再実行プロンプトに渡す
- review 差し戻しループの implement も同様に `fix` で起動し、must 指摘をプロンプトに渡す
- 再計画・修正時は `tmp/issues/<issue番号>/` の既存成果物を新規作成し直すのではなく、失敗・指摘内容を反映して**更新**する
- **review ループで実装が変わった場合は pr.md も更新する**(pr-text を実行形態表どおり再実行)
- ループ再突入時の確認頻度は mode に従う(auto: 確認なし、normal: 再計画時の方針選択のみ)

## 完了の定義(DoD)ゲート

review ループ(および `slim`)を抜けたら、`create-pr` / グループ B に進む前に plan.md の「完了の定義(Definition of Done)」を読み、各項目の充足を検証する。

- 各項目を**証跡に基づいて**判定する(例: checklist.html の全項目が checked / review.md の must が 0 / lint・type check が pass / 必要なドキュメント更新済み)
- 判定結果を dev-state.json に記録する
- **未充足項目がある場合**: 対応するループに戻る。checklist 由来の未充足は **まず test の内側ループ**(implement 単独リトライ)に戻し、内側が上限到達済みなら外側へ。review 由来は review ループへ。該当ループが上限到達済みならユーザーに報告して判断を仰ぐ
- 全項目充足で `create-pr`(`create_pr: true` の場合)を実行し、続けてグループ B へ進む

## config への学習機構(手戻りを防御に変換する)

以下のいずれかで、plan が見落としていた**間接依存・暗黙の必須セット・カスケード**が判明した場合、今後の `/plan` と `/review-plan` で防げるよう、プロジェクト(git root)の `.agents/skills-config/plan/config.json` と `.agents/skills-config/review-plan/config.json` の `attentions` 配列(ファイルが無ければ作成)に追記する(完全重複運用)。

1. **implement 完了時**: implementation-notes.md の「Deviations」に記録された逸脱(手戻りが起きる前の一次情報。implement 完了ごとに必ず確認する)
2. **test 失敗時**: 失敗原因の分析結果
3. **review 指摘時**: must / should の指摘内容

### 追記の判断基準

以下のいずれかに該当する場合、追記候補とする:

- 「コードに直接現れない依存」だった(trigger / subscriber / 設定 / 暗黙の必須セット等)
- プロジェクト固有のフレームワーク慣習が原因だった(特定のディレクトリにある自動登録など)
- 同種の手戻りが今後別 issue でも起きうる汎用的な内容である

逆に、以下は追記しない: その issue 限りの個別事情 / コード grep で素直に辿れる直接依存 / 既に同等の内容が `attentions` に存在する。

### フォーマットと追記の挙動

`attentions` には自然言語 1 行(または短い段落)で記述する。例:

```
"Firestore `orders/{orderId}` への書き込みは functions/src/triggers/onOrderWrite.ts を発火し、Discord 通知文面の更新も必要"
```

- `mode` に関わらず、追記基準に該当すればユーザー確認なしで両 config に自動追記し、追記内容を報告する

## 注意事項

- mode に応じた質問頻度を守る。セットアップ質問(セッションモデルの確認を含む)・ループ上限到達時の報告・DoD 未充足かつループ上限到達時の報告は mode の適用対象外(必ず行う)
- 成果物 html を増やす場合は `assets/viewer.html` の `PAGES` と「成果物ビューア」の表に 1 行ずつ足す
- ステップの増減・並列グループ・実行形態の変更はステップ定義表と実行形態表の修正だけで完結させる。**サブスキルの SKILL.md に model / effort を書かない**(frontmatter の model 上書きは静的で、そのターンの残り全体に残るため fixed と両立しない)。Claude Code では `assets/agents/dev-{opus,fable}-*.md` の 10 定義、agy では `agy -p --model <full-id>` が model と effort の器になり、値の割り当ては実行形態表が持つ。**粗いエイリアス起動(Claude Code の `model: opus`、agy の `invoke_subagent` `pro` / `flash`)はどこにも書かない**
- サブスキル間の成果物規約(必須セクション・フォーマット)は各サブスキルの SKILL.md が定義する。dev は **成果物パスの受け渡し・実行順序・実行形態(model)・HTML 成果物のオープン・ループ・状態管理** にのみ責務を持つ
- subagent / 子プロセスの結果が返らない・失敗した場合は 1 回だけ再実行し、それでも失敗したら inline 実行(本会話内で対象スキルの SKILL.md に従って実行)に切り替える(セッションの model / effort で動くことになるが、止まるよりよい。dev-state.json の `models` に `inline` と記録する)。Claude Code・agy 以外の実行環境では最初から全ステップ inline(「Claude Code・agy 以外の実行環境」)
