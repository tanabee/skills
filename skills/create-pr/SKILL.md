---
name: create-pr
description: GitHub issue と実装内容から PR タイトル・本文(pr.md)を作成し、gh pr create --attach でスクリーンショット画像付き Draft PR(または Ready PR)を作成する。--text-only で本文生成のみも可。
allowed-tools: Bash, Read, Glob, Grep, Write, AskUserQuestion
---

GitHub issue ( $ARGUMENTS ) から PR タイトル・本文(`pr.md`)を作成し、`gh pr create --attach` を使ってスクリーンショット画像付きの Pull Request を作成する。

## 引数

`$ARGUMENTS` は `<issue> [--text-only] [--ready] [auto|normal]` の形式で受け取る(フラグの順序は任意)。

- `<issue>`: issue 番号(`123`、`#123`)または URL。省略時は現在のブランチ名(`issue-<番号>`)から推定し、推定できなければユーザーに質問する
- `--text-only`: `tmp/issues/<issue番号>/pr.md` の生成・更新のみ行い、`git push` や `gh pr create` は一切実行しない(ユーザーへの質問なし。`/dev` の `pr-text` ステップで使用)
- `--ready`: Draft ではなく Ready な PR として作成する(省略時は `--draft` で **Draft PR** として作成)
- `[auto|normal]`: `auto` の場合は確認質問なしで `git push` と PR 作成を実行する(ただし未コミット変更があるなど安全ガードに該当する場合は中断する)。省略時は `normal`

## 手順

### Phase 1: PR 本文(`tmp/issues/<issue番号>/pr.md`)の作成・更新

1. `tmp/config.json` を確認する:
   - `pull_request_template_path`: なければプロジェクト内の PR テンプレート(`pull_request_template.md`, `.github/pull_request_template.md` 等)を探し、見つかったパスを保存する。テンプレートがあればそのフォーマットに従う
   - `base_branch`: なければ `git remote show origin` の HEAD branch を検出して保存する(以降 `<base>`)
2. `tmp/issues/<issue番号>/` 配下に `plan.md` / `design.md` / `report.md`(md が無ければ html)/ `checklist.html` / `implementation-notes.md` が既にある場合は内容を活用する(特に `implementation-notes.md` の Deviations は「計画との差分」としてレビュアに有用)
3. `gh issue view` で issue を取得する
4. `git log "origin/<base>..HEAD" --stat`(`origin/<base>` が無ければ `<base>..HEAD`)でコミット単位の変更概要を確認し、必要に応じて `git show <hash>` で個別のコミット内容を把握する
5. `tmp/issues/<issue番号>/pr.md` を Write ツールで作成・更新する(フォーマットは [template.md](./assets/template.md) を参照。1 行目を `# <PR タイトル>`、2 行目以降を PR 本文とする):
   - PR 作成時(非 `--text-only`)に既存 `pr.md` があり、最新コミットと内容が一致していればそのまま再利用してよい(差分があれば更新する)
   - `--text-only` 指定時はここで終了し、`tmp/issues/<issue番号>/pr.md` のパスと要点を報告する

### UI 前後比較セクション(Markdown 記法)

`checklist.html` に「UI 撮影台本」セクションがある場合のみ、`pr.md` に「UI の変更」セクションを追加する(無ければセクションごと省略する)。

- 台本の各行を 1 行とする Markdown テーブルを作る: `| 画面 | Before | After |`
- セルは **`![Before](screenshots/before/<撮影名>.png)`** / **`![After](screenshots/after/<撮影名>.png)`** の **Markdown 画像記法** で書く
  - **HTML の `<img src="...">` は使わない**: `gh --attach` は Markdown の画像参照(`![alt](path)`)のみを自動で `user-attachments` URL へ置換し、HTML タグ内の `src` は置換されない(未置換のまま残り、末尾へ重複追記される)
  - GitHub の 3 列テーブル内では列幅に合わせて自動縮小され、Private リポジトリを含む全リポジトリ閲覧者がクリックで元解像度を拡大表示できる
- `--text-only` 時: 画像ファイルの存在は前提にせず台本の撮影名から機械的に組む(`/dev` では `test` と並列実行されるため、`after/` は書き込み時点で未生成のことがある)。`before/` に対応ファイルが無い新規追加画面は Before セルを `未撮影(新規)` にする
- PR 作成時(Phase 2 の直前): `screenshots/before/`・`screenshots/after/` の実在ファイルを確認し、存在しないファイルを参照しているセルは `未撮影` に置き換えてから PR 本文へ渡す

### 書き方の方針

詳細は diff や issue を見れば分かるので、PR テキストは最小限に留める。冗長な説明や同じ内容の言い換えは書かない。

**`pr.md` 本文に `tmp/` 配下のファイルへの参照(パス・リンク)を書かない。** `tmp/` は `.gitignore` 対象でレビュアは到達できない。`plan.md` や `implementation-notes.md` 等の内容が必要な場合はパスを示すのではなく要点を本文に転記する。例外は「UI の変更」テーブルの `screenshots/...` のみ(Phase 2 で `gh --attach` が `user-attachments` URL へ自動置換する)。

- **概要**: 1〜3 行。何のための変更かが分かる程度
- **変更内容**: 各項目は 1 行 50 文字程度まで。長くなる場合は言い回しを削って要点だけに圧縮する(項目を分割して箇条書きを増やすのは NG)。網羅的に列挙せず、主要な変更のみ
- **UI の変更**: UI 撮影台本がある場合のみ(「UI 前後比較セクション」参照)
- **関連 Issue**: `closes #<番号>` のみ

PR テンプレートがある場合はそのセクション構成に従いつつ、各セクションは上記の粒度で簡潔に書く。

---

### Phase 2: `git push` と画像付き PR 作成(`--text-only` 以外のとき)

**重要**: `gh --attach` の画像アップロードは取り消しできない。安全チェック・ユーザー確認・`git push` はすべて `gh pr create` / `gh pr edit` より前に完了する。

1. **安全ガード**:
   - `git status --porcelain` で未コミット変更を確認する。変更が残っている場合は `auto` でも中断し、コミットまたは退避を促す
   - 現在のブランチ名(`git rev-parse --abbrev-ref HEAD`)が `<base>` と同じ場合は中断して報告する
2. **既存 PR の確認**:
   - `gh pr view --json url,state,isDraft` で現在ブランチに紐づく PR が既にあるか確認する
   - 既存 PR がある場合: 新規作成はせず更新(`gh pr edit`)に切り替える。`normal` モードでは既存 PR の URL を提示して更新可否を確認する(`auto` はそのまま更新)
3. **添付ファイルの収集と本文ファイルの準備**:
   - `tmp/issues/<issue番号>/pr.md` の 1 行目(先頭の `# ` を除去)を PR タイトル `TITLE` とし、2 行目以降の本文を `tmp/issues/<issue番号>/pr-body.md` に書き出す(`pr.md` と同じディレクトリに置くことで `screenshots/...` の相対パスがそのまま解決される)
   - `pr-body.md` 内の `screenshots/(before|after)/<ファイル名>` を抽出し、実在するファイルを重複排除して添付リストにする(上限: 最大 50 ファイル・画像 1 件 10 MB 以下・動画 100 MB 以下)。存在しないファイルへの参照は `pr-body.md` 上で `未撮影` に置換する
4. **ユーザー確認(`normal` モードのみ)**:
   - PR タイトル・ベースブランチ・状態(Draft / Ready)・新規作成か既存更新か・添付予定の画像一覧・未 push コミットがあれば `git push` 実行予定であることを提示し、`AskUserQuestion` で 1 回だけ続行可否を確認する(`auto` はスキップ)
5. **リモートへ push**:
   - リモートブランチが無い、または未 push コミットがある場合は `git push -u origin HEAD` を実行する
6. **`gh pr create` / `gh pr edit` の実行**:
   - `gh pr create --help` に `--attach` があるか確認する(`gh` v2.99.0 以降が必要)
   - **`--attach` 対応時**:
     - 新規作成(既定 Draft。`--ready` 指定時は `--draft` を外す):
       ```bash
       gh pr create \
         --draft \
         --base "$BASE" \
         --title "$TITLE" \
         --body-file "tmp/issues/<issue番号>/pr-body.md" \
         --attach "tmp/issues/<issue番号>/screenshots/before/01_ログイン画面.png" \
         --attach "tmp/issues/<issue番号>/screenshots/after/01_ログイン画面.png"
       ```
     - 既存 PR 更新時:
       ```bash
       gh pr edit \
         --title "$TITLE" \
         --body-file "tmp/issues/<issue番号>/pr-body.md" \
         --attach "tmp/issues/<issue番号>/screenshots/before/01_ログイン画面.png" \
         --attach "tmp/issues/<issue番号>/screenshots/after/01_ログイン画面.png"
       ```
     - 添付対象ファイルが 0 件の issue では `--attach` を付けずに実行する
     - 一部の画像アップロードが失敗した場合でも、`gh pr create` は成功分だけで PR を作成し stdout に PR URL を出力して非 0 終了することがある。stdout の PR URL と失敗したファイル一覧を必ず拾って報告する
   - **`--attach` 非対応(`gh` v2.99.0 未満)または GHES 等でアップロード不可の場合**:
     - 画像ファイルがある場合は `--attach` なしで PR を作成するかどうかを確認(`auto` では画像セクションに手動アップロード案内を残して `--attach` なしで Draft PR を作成)し、手動ドラッグ&ドロップ用の画像パス一覧を案内する

## 完了報告

- `--text-only`: 生成した `tmp/issues/<issue番号>/pr.md` のパスとタイトル・UI 比較行数を報告する
- PR 作成・更新時: PR の URL・状態(Draft / Ready)・添付した画像件数(失敗があればそのファイル名)を報告する
