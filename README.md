# StudyNote Book（学習ノート＆暗記帳 Webアプリ）

PC（キーボードでの高速なノート作成・整理）と iPad（タップ暗記・スタイラスペンによる手書き復習）の両方で快適に動作する、**完全ローカル保存・オフライン対応の PWA 学習ノートアプリ**です。

すべての学習データ（ノート・画像・手書きストローク・復習履歴）はお使いの端末内のブラウザ（IndexedDB）に保存され、外部サーバーへ送信されることはありません。

---

## 必要環境（ローカル実行時）

- **Node.js** `v22` 以上推奨（`v20.19` 以上で動作）
- **npm**（Node.js に同梱）

---

## 1. PCでのローカル起動手順

### 方法A：ワンクリック起動スクリプトを使う（おすすめ）

初回のみ自動でパッケージ導入（`npm install`）と本番ビルド（`npm run build`）を行い、ローカルサーバーを起動してブラウザを自動で開きます。

- **Windows の場合**
  1. プロジェクトフォルダ内の **`start-app.bat`** をダブルクリックします。
  2. 自動でブラウザが開き、アプリが起動します（終了するときは黒いウィンドウで `Ctrl + C` を押します）。

- **macOS の場合**
  1. プロジェクトフォルダ内の **`start-app.command`** をダブルクリックします。
  2. ※初回起動時に「開発元を確認できないため開けません」と表示された場合は、`start-app.command` を **右クリック（Control + クリック）＞「開く」** から実行してください。
  3. もし実行権限がない場合は、ターミナルで一度だけ以下を実行してください：
     ```bash
     chmod +x start-app.command
     ```

> **💡 PC用アプリとしてインストールするには**  
> Chrome または Edge で開いた際、アドレスバー右端に表示される「インストール（画面と下矢印）」アイコンをクリックすると、独立したデスクトップアプリとしてインストール・オフライン起動できます。

### 方法B：コマンドラインから開発・起動する

```bash
# 初回のみ：依存パッケージのインストール
npm install

# 開発サーバーの起動（ホットリロード有効）
npm run dev

# 本番用ビルドの作成
npm run build

# 本番ビルドのローカルプレビュー（LAN内共有有効）
npx vite preview --host --open
```

> コードを更新した後にワンクリック起動スクリプトへ変更を反映させたい場合は、`npm run build` を実行するか `dist` フォルダを削除してから再起動してください。

---

## 2. iPadでのホーム画面追加手順（全画面・オフラインアプリ化）

iPad では **Safari** の「ホーム画面に追加」機能を使うことで、アドレスバーのない全画面アプリ（PWA）として快適に利用できます。

### 手順（GitHub Pages 公開URLから追加する場合・推奨）

1. iPad の **Safari** で、公開した GitHub Pages の URL（`https://<ユーザー名>.github.io/<リポジトリ名>/`）を開きます。
2. 画面上部（または下部）にある **共有ボタン**（四角から上向き矢印が出ているアイコン）をタップします。
3. メニューをスクロールし、**「ホーム画面に追加」** をタップします。
4. 名前（例：`StudyNote`）を確認し、右上の **「追加」** をタップします。
5. ホーム画面に追加されたアイコンから起動すると、全画面表示になり、**2回目以降はオフライン（機内モード等）でもそのまま起動・学習が可能**です。

### 同じWi-Fi内のPCから直接iPadで開く場合

1. PCで `start-app.bat`（または `start-app.command`）を起動します。
2. ターミナルに表示される **`Network: http://192.168.x.x:4173/`** のURLを確認します。
3. 同じ Wi-Fi に接続した iPad の Safari でその URL を入力してアクセスします。

> **📌 データの保存先について**  
> データは端末ごと（PCのブラウザ内／iPadのホーム画面アプリ内）に独立してローカル保存されます。PCで作ったまとめノートをiPadへ移す際は、アプリ内の **「JSONバックアップ（エクスポート／インポート）」** 機能をご利用ください。

---

## 3. GitHubプッシュ＆GitHub Pages 公開手順

本プロジェクトには `.github/workflows/deploy.yml` が同梱されており、`main` ブランチへプッシュするだけで自動的にビルド＆GitHub Pages へのデプロイが行われます。

### ステップ1：GitHubで新規リポジトリを作成する

1. [GitHub](https://github.com/) にログインし、右上の **「+」＞「New repository」** を開きます。
2. Repository name に任意の名前（例：`studynote-book`）を入力します。
3. **「Add a README file」や「Add .gitignore」にはチェックを入れず**（空のまま）、**「Create repository」** をクリックします。

### ステップ2：GitHub Pages の配信元を「GitHub Actions」に設定する

1. 作成した GitHub リポジトリの **「Settings」** タブを開きます。
2. 左メニューの **「Pages」** をクリックします。
3. **Build and deployment > Source** のプルダウンを `Deploy from a branch` から **「GitHub Actions」** に変更します。

### ステップ3：ローカルから GitHub へプッシュする

プロジェクトルートで以下のコマンドを実行します（URLはご自身のGitHubリポジトリURLに置き換えてください）：

```bash
git remote add origin https://github.com/<あなたのGitHubユーザー名>/studynote-book.git
git branch -M main
git push -u origin main
```

### ステップ4：公開URLを確認する

1. プッシュ後、GitHub リポジトリの **「Actions」** タブを開きます。
2. `Deploy to GitHub Pages` ワークフローが緑色のチェック（完了）になるのを待ちます（約1〜2分）。
3. 完了すると、**Settings > Pages** 画面の上部に公開URL（`https://<あなたのGitHubユーザー名>.github.io/studynote-book/`）が表示されます。
4. 以降、コードを修正して `main` ブランチに `git push` するたびに自動で最新版へ更新されます。

---

## 4. ディレクトリ構成・技術スタック

### ディレクトリ構成

```text
.
├── .github/workflows/deploy.yml  # GitHub Pages 自動デプロイ設定
├── public/                       # PWA・iPad用アイコン一式
├── src/
│   ├── components/               # 共通UIコンポーネント
│   ├── db/                       # IndexedDB (Dexie) スキーマ・永続化処理
│   ├── features/                 # 機能別モジュール（ノート・暗記・演習・タイマー等）
│   ├── types/                    # TypeScript 型定義
│   └── utils/                    # 汎用ユーティリティ処理
├── SPEC.md                       # アプリケーション設計仕様書
├── start-app.bat                 # Windows用ワンクリック起動スクリプト
└── start-app.command             # macOS用ワンクリック起動スクリプト
```

### 技術スタック

- **フロントエンド:** React / TypeScript / Vite / Tailwind CSS
- **アイコン:** `lucide-react`
- **ローカルDB:** IndexedDB (`dexie`)
- **PWA / オフライン:** `vite-plugin-pwa` (Workbox)
- **PDF処理:** `pdfjs-dist`（ローカルワーカー同梱対応）
