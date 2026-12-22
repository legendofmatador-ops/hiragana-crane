# AGENTS：3エージェント共通の運用ルール

ひらがな46音のクレーンゲーム。最初に [SPEC.md](SPEC.md) と [src/core/types.ts](src/core/types.ts) を読む。

## 所有ディレクトリ（担当外は変更しない）

| エージェント | 変更してよい場所 | 仕事 |
|---|---|---|
| **Claude Code** | `src/core/`, `src/data/` | ゲームエンジン、確率、保存、データ、調整値 |
| **Antigravity** | `src/ui/`, `src/art/`, `src/audio/`, `public/`, `index.html` | 画面、操作、キャラ描画、演出、音 |
| **Codex** | `tests/`, `.github/workflows/` | テスト、CI、GitHub Pages のワークフロー |

### 凍結ファイル（Step 0 完了後、並列開発中は誰も変更しない）

- `src/core/types.ts`、`src/main.ts`
- 直下の設定と文書、`scripts/`：`package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`, `*.md`

変更が必要なら自分では直さず、完了報告に「変更依頼：何を・なぜ」を書く。統合フェーズで Claude Code がまとめて行う。

## import の境界

| 場所 | import してよいもの（自分のディレクトリ以外） |
|---|---|
| `src/core/` | `src/data/` |
| `src/data/` | `src/core/types.ts` |
| `src/ui/` | `src/art/`, `src/data/`, `src/core/types.ts` |
| `src/art/`, `src/audio/` | `src/data/`, `src/core/types.ts` |
| `tests/` | すべて |

`src/ui/` はエンジンと音の実装を import せず、`AppDeps` で受け取る。

## 禁止ルール

- 担当外と凍結ファイルの変更
- 実行時の依存ライブラリ・フレームワークの追加
- 外部への通信、CDN、解析タグ、有料API
- `/` 始まりのアセット参照
- `localStorage` への直接アクセス（`src/core/` 以外）、`localStorage.clear()`
- エンジン内での DOM・`Date`・タイマー・`Math.random` の使用
- 調整値の直書き（`src/data/config.ts` に置く。UI の見た目の値は除く）
- 音声ファイルの追加（例外は `src/audio/clips/` の声だけ。BGM と効果音は `src/audio/` のコードで作る）
- 爆弾・武器の表現、実在ブランドのロゴ、他人の画像や音源の取り込み
- APIキーや個人情報のコミット（公開リポジトリになる前提）
- テストを通すためのテストの削除・無効化

次は実行前に必ずユーザーに確認する：ファイルの削除・上書き（担当内の通常の編集は除く）、`git push`、公開・デプロイ、外部への送信、購入・課金。

## 並列作業の進め方

同じフォルダで同時に作業しない。Step 0 を `main` にコミットした後、エージェントごとに worktree を分ける。

```sh
git worktree add ../hiragana-crane-claude      -b agent/claude
git worktree add ../hiragana-crane-antigravity -b agent/antigravity
git worktree add ../hiragana-crane-codex       -b agent/codex
```

各 worktree で最初に `npm ci`。

### 相手の実装がまだないとき

- **Claude Code**：UI なしで進める。`tick` と `dispatch` だけで46音コンプまで進められることを確かめる
- **Antigravity**：`src/ui/dev/` に仮の `Engine` と `index.html` を置き、`http://localhost:5173/src/ui/dev/` で全画面・全演出を確認する。本番ビルドには入らない
- **Codex**：本物のエンジンが必要なテストは `tests/<名前>.phase2.test.ts` に SPEC から書く。`npm test` では除外され、`npm run test:all` で動く。スタブのままでは失敗するのが正しい

### 統合フェーズ

1. Claude Code が `agent/claude` → `agent/codex` → `agent/antigravity` の順に `main` へマージする
2. `npm run build && npm run test:all` を通す（所有権の検査はこの段階では使わない）
3. 変更依頼を反映し、通しプレイの時間を測って `config.ts` を調整する
4. CI は `npm run build` と `npm run test:all` を実行する。Pages への公開は手動実行だけにする

## 完了条件

| エージェント | コマンド | 追加の条件 |
|---|---|---|
| Claude Code | `npm run verify:claude` | SPEC 3〜6章・9章の挙動がそろっている |
| Antigravity | `npm run verify:antigravity` | 390×844、375×667、820×1180 で確認。ボタンがセーフエリアに重ならない |
| Codex | `npm run verify:codex` | SPEC 12章のうち自動化できる項目にテストがある |

`verify:*` はビルド、テスト、所有権と import の検査を行う。失敗したまま完了と報告しない。

完了報告は日本語で、結論から短く：

1. 結論（完了／未完了）
2. 変更ファイル
3. `verify` の結果（失敗したら出力をそのまま）
4. 未確認のこと・変更依頼
