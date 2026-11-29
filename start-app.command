#!/bin/bash
set -e

cd "$(dirname "$0")"

echo "=================================================="
echo "  StudyNote Book - ローカル起動スクリプト (macOS)"
echo "=================================================="
echo ""

if [ ! -d "node_modules" ]; then
  echo "[1/3] 初回セットアップ: パッケージをインストールしています..."
  npm install
else
  echo "[1/3] パッケージはインストール済みです。"
fi

if [ ! -d "dist" ]; then
  echo "[2/3] 初回ビルドを実行しています..."
  npm run build
else
  echo "[2/3] ビルド済みファイル (dist) を検出しました。"
fi

echo ""
echo "[3/3] サーバーを起動します..."
echo "同じWi-Fi内のiPadからアクセスする場合は、下に表示される"
echo "「Network: http://192.168.x.x:4173/」のURLをSafariで開いてください。"
echo "終了するには Ctrl + C を押してください。"
echo ""

npx vite preview --host --open
