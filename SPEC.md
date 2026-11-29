# 学生向け学習ノートBook Webアプリ 設計書（StudyNote Book）

## 1. アプリ概要・コンセプト
PC（キーボードによる高速なノート作成・整理）とiPad（タップ暗記・スタイラスペン手書き復習）の両方で快適に動作する、完全ローカル動作・オフライン対応のPWA学習ノートアプリ。
Goodnotes・Notion・Anki・Notability・Obsidianの強みを統合し、「まとめ作成」から「テスト直前の弱点潰し・演習」までを1つで完結させる。

## 2. 技術スタック・制約
- **フロントエンド:** React 18+ / TypeScript / Vite / Tailwind CSS
- **アイコン:** `lucide-react`
- **データ永続化:** IndexedDB（`dexie` を使用）。完全ローカル保存・外部サーバー送信なし。
- **PWA / オフライン:** `vite-plugin-pwa`（iPadのSafari「ホーム画面に追加」およびPCブラウザのアプリインストールで全画面・オフライン起動対応）
- **PDF読み込み:** `pdfjs-dist`（外部CDNを使わずローカル同梱ワーカーでPDFをページ画像化し、マスク・手書き対象にする）
- **音声読み上げ:** ブラウザ標準 Web Speech API（`window.speechSynthesis`）
- **印刷・PDF出力:** CSS `@media print` によるテスト用紙レイアウト出力
- **ホスティング前提:** 静的ファイルとしてビルド可能（GitHub Pages および PCローカルプレビューの両対応）

## 3. デバイス別UI・UX仕様
### 3.1 PCレイアウト（幅 >= 1024px）
- **3カラム構成:**
  - 左サイドバー：科目・単元ツリー、試験日カウントダウン、専用ビュー（「今日の復習」「弱点まとめ」「？疑問リスト」「ヒートマップ」）
  - 中央メイン：ノートエディタ／暗記ビュー／演習ビュー
  - 右パネル（開閉可）：目次、ノートの暗記達成率、内蔵タイマー、一括操作バー
- **キーボードショートカット:**
  - `Ctrl/Cmd + M`: 選択テキストをインラインマスク化（`==答え==`）
  - `Ctrl/Cmd + Shift + Q`: トグルQ&Aブロック挿入
  - `Space`: （暗記モード時）フォーカス中のマスクを開閉
  - `1 / 2 / 3`: （演習・暗記時）理解度（○ / △ / ✕）を即記録

### 3.2 iPad・タブレットレイアウト（幅 < 1024px）
- **1カラム集中表示:** サイドバー・右パネルはドロワーで開閉。
- **暗記モード（編集ロック）:** 誤ってソフトキーボードが出たりテキストを消したりしないロック切替ボタンをヘッダーに常設。
- **Pointer Events 分離設計:**
  - `pointerType === 'pen'`（Apple Pencil / スタイラス）：手書き注釈レイヤー・スクラッチパッドへの描画を優先（`touch-action: none` を描画時のみ適用）。
  - `pointerType === 'touch'`（指）：画面スクロールおよびマスク・トグルのタップ操作に割り当て。
  - パームリジェクション設定のオン／オフ切替もUIに用意。

## 4. 機能要件（全機能一覧）

### 4.1 ノート管理・データ保護
- **階層管理:** 科目（フォルダ）＞ 単元・ノート（タグ付与可）。全文検索機能。
- **自動保存:** 入力・描画・理解度変更のたびにIndexedDBへ即時デバウンス保存。
- **JSONバックアップ／復元:** 全データ（画像・手書きストローク・復習履歴含む）を1つのJSONファイルとしてエクスポート／インポート可能（上書き／マージ選択可、PC⇔iPad間の手動同期にも使用）。

### 4.2 タップ暗記＆進化版赤シート（4パターン）
1. **インライン穴埋め（色別マスク）:**
   - 記法またはボタンで語句をマスク化。色は **赤（最重要） / 青（数値・年号） / 緑（補足）** の3色を指定可能。
   - 記法例: `==[red]語句==`, `==[blue]語句==`, `==[green]語句==`（色省略時は `red`）。
   - タップで個別に表示／非表示を切替。
2. **トグル式Q&Aブロック:**
   - 問題文ヘッダーをタップすると、配下の解答・解説・図表がアコーディオン展開。
3. **表（テーブル）のセル虫食い:**
   - ノート内に表を作成・編集可能。
   - 表ツールバーに「列単位で一括マスク」「ランダムで50%のセルをマスク」「表のマスク全解除」ボタンを配置。各セル個別タップで答え表示。
4. **画像・PDF上の自由マスク（マスキングテープ）＋手書き注釈:**
   - 画像（PNG/JPG/WebP）またはPDFページを取り込み可能。
   - ドラッグ操作で任意の位置に色付きマスク矩形を配置・移動・リサイズ・削除（座標は%比率で保存し画面サイズ変更でもズレないこと）。暗記モードではタップで半透明／非表示にめくれる。
   - 画像・ノート上に重なる透明Canvasレイヤーで、ペン色・太さ・消しゴムによる手書きメモが可能。
5. **一括コントロールバー:**
   - 「すべて隠す」「すべて表示」「色フィルター（赤のみ隠す／赤＋青／全色）」「✕・△だけ隠す」をワンタップで切替。

### 4.3 周回・弱点攻略機能
- **理解度評価（○・△・✕）:**
  - 各マスク・トグルQ&A・表セル・画像マスクごとに理解度（`mastered: ○`, `fuzzy: △`, `weak: ✕`, `unrated`）を記録可能。
- **忘却曲線ベース「今日の復習キュー」（簡易間隔反復）:**
  - 解答後に「余裕（+7日）」「普通（+3日）」「苦手（+1日）」を選択すると `nextReviewAt` を更新（連続正解で間隔を1.5〜2倍に伸長）。
  - 「今日の復習」ビューに、`nextReviewAt <= 今日` のアイテムを優先順で一覧・連続出題。
- **「✕・△だけ」自動集約の直前まとめシート:**
  - 科目フィルタ付きで、全ノートから `✕` および `△` の問題・穴埋めだけを1ページに自動集約して表示。この画面から直接タップ暗記＆理解度更新（○にしたらリストから外れる）が可能。

### 4.4 アウトプット・演習機能
- **ワンクリック「ランダム小テスト」生成:**
  - 選択したノートまたは科目から、インライン穴埋め（前後文脈付き）・トグルQ&A・表セル問題を自動抽出しシャッフル。
  - フラッシュカード形式で1問ずつ出題（答え表示 → 余裕/普通/苦手 または ○/△/✕ 記録 → 最後に正答率リザルトと苦手一覧を表示）。
- **iPad用一時落書きエリア（スクラッチパッド）:**
  - 画面右端（またはフローティングボタン）からスライドインする一時ホワイトボードCanvas。
  - ペン・消しゴム・背景罫線切替（無地／方眼）・**ワンタップ全消去**を備え、ノート本体を汚さずに書き取り確認ができる。
- **ブラウザ音声「聞き流し暗記モード」:**
  - Web Speech API を使用し、対象ノートや弱点リストの「問題文 → 指定秒数ポーズ（例: 3秒） → 答え」を連続自動再生。
  - 再生／一時停止、読み上げ速度（0.8x〜2.0x）、ポーズ時間、日本語／英語の音声切替に対応。
- **穴埋めテスト用紙のPDF／印刷出力:**
  - 印刷プレビュー切替モーダルから「問題用紙モード（マスク部分を白抜き＋下線）」「解答用紙モード（マスク部分を赤字強調）」を選んで `window.print()` 実行。
  - `@media print` でサイドバーやUIボタンを非表示にし、A4縦に美しく整形。

### 4.5 試験管理・直前対策機能
- **試験日カウントダウン＆単元別「仕上がりヒートマップ」:**
  - 科目ごとに試験日（`examDate`）を登録し、「あと〇日」を表示。
  - 各ノートの暗記達成率（○の割合）に応じてカードを色分け表示（赤：0〜49%、黄：50〜79%、緑：80〜100%）。達成率の低い順ソート可。
- **「あとで調べる（？）」付箋リスト:**
  - ノート内で `?` タグ（例：`[? 調べる内容]` または付箋ボタン）を付けた項目を専用ビューへ自動集約。
  - 解決チェックボックス付きで、元ノートの該当箇所へジャンプ可能。
- **内蔵タイマー（ポモドーロ／試験計測）:**
  - ヘッダー／右パネルに常駐するミニタイマー。
  - 「ポモドーロ（25分集中＋5分休憩、カスタム可）」「カウントダウン（本番時間計測）」「ストップウォッチ（1周の所要時間計測＆履歴保存）」の3モード切替。

## 5. コアデータモデル（IndexedDB / Dexie）
```typescript
export type MaskColor = 'red' | 'blue' | 'green';
export type MasteryLevel = 'unrated' | 'weak' | 'fuzzy' | 'mastered';

export interface Subject {
  id: string;
  name: string;
  color: string;
  examDate?: string; // YYYY-MM-DD
  createdAt: number;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface StrokeData {
  id: string;
  color: string;
  width: number;
  isEraser?: boolean;
  points: StrokePoint[];
}

export interface Note {
  id: string;
  subjectId: string;
  title: string;
  tags: string[];
  blocks: NoteBlock[];
  handwritingStrokes?: StrokeData[];
  updatedAt: number;
  createdAt: number;
}

export type NoteBlock =
  | { id: string; type: 'markdown'; content: string }
  | { id: string; type: 'toggle_qa'; question: string; answer: string; maskColor: MaskColor }
  | { id: string; type: 'table'; headers: string[]; rows: TableCell[][] }
  | { id: string; type: 'media'; mimeType: string; dataUrl: string; masks: MediaMask[]; strokes: StrokeData[] };

export interface TableCell {
  id: string;
  text: string;
  isMasked: boolean;
  maskColor: MaskColor;
}

export interface MediaMask {
  id: string;
  x: number; // 相対座標 0-100 (%)
  y: number;
  width: number;
  height: number;
  color: MaskColor;
  label?: string;
}

export interface ReviewItemState {
  itemId: string; // noteId + blockId + subId
  noteId: string;
  subjectId: string;
  mastery: MasteryLevel;
  intervalDays: number;
  nextReviewAt: number; // timestamp
  lastReviewedAt: number;
}

export interface QuestionMemo {
  id: string;
  noteId: string;
  subjectId: string;
  text: string;
  resolved: boolean;
  createdAt: number;
}

export interface TimerLapRecord {
  id: string;
  noteId?: string;
  label: string;
  durationSec: number;
  recordedAt: number;
}
```

## 6. 開発・品質基準
- UIテキストはすべて自然な日本語にすること。
- 初期起動時に使い方がすぐ分かる**デモ科目・サンプルノート（インライン色別マスク、トグルQ&A、比較表、？付箋を含む）**を自動投入すること。
- エラー境界（ErrorBoundary）を設け、不正な入力や空データで画面が真っ白にならないようにすること。

## 7. GitHub管理・デプロイ・ローカルアプリ化仕様

### 7.1 Git / GitHub 運用
- リポジトリ名案: `studynote-book`
- `.gitignore` に `node_modules/`, `dist/`, `.env*`, `.DS_Store` を必ず含める。
- 各Phase完了・動作確認後に、機能単位で分かりやすい日本語コミットメッセージを作成してローカルコミットする。

### 7.2 完全オフライン・サブパス両対応ビルド
- **ルーティング:** GitHub Pages のサブパス配信でも404にならないよう、Reactの状態管理ベース（またはHashルーティング）で画面遷移する。
- **Viteベースパス:** `vite.config.ts` で `base: './'`（または環境変数 `VITE_BASE_PATH` 対応）を設定し、ローカル起動とGitHub Pagesの両方でアセットパスが壊れないようにする。
- **PDF.js 完全ローカル同梱:** `pdfjs-dist` のワーカーは外部CDNを参照せず、Viteのバンドル（`?url` インポート等）でローカルに同梱し、完全オフラインでPDF読み込みが動くようにする。

### 7.3 PWA（PC・iPad インストール型ローカルアプリ化）
- `vite-plugin-pwa` を `registerType: 'autoUpdate'` で設定。
- `workbox.globPatterns` に `**/*.{js,css,html,ico,png,svg,mjs,wasm}` を含め、アプリ本体とPDFワーカーを丸ごとオフラインキャッシュする。
- `index.html` に iPad Safari 向けのメタタグ（`apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, `viewport-fit=cover`）と、アプリアイコン（192x192 / 512x512 PNG または SVG）を設定する。

### 7.4 GitHub Actions 自動デプロイ
- `.github/workflows/deploy.yml` を作成し、`main` ブランチへのプッシュ時に自動で `npm ci` → `npm run build` → GitHub Pages へデプロイする構成を用意する。

### 7.5 PC用ワンクリックローカル起動スクリプト
- プロジェクトルートに以下を同梱する：
  - **Windows用 `start-app.bat`:** 初回のみ `npm install`、`dist` が無ければ `npm run build` を実行後、`npx vite preview --host --open` で起動。
  - **Mac用 `start-app.command`:** 同上（実行権限 `chmod +x` 付与）。
- 起動時に同じWi-Fi内のiPadからアクセスできるローカルIPアドレス（`Network: http://192.168.x.x:4173`）をターミナルに表示する。
