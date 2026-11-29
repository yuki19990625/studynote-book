@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ==================================================
echo   StudyNote Book - ローカル起動スクリプト (Windows)
echo ==================================================
echo.

if not exist "node_modules\" (
  echo [1/3] 初回セットアップ: パッケージをインストールしています...
  call npm install
  if errorlevel 1 (
    echo エラー: npm install に失敗しました。Node.js がインストールされているか確認してください。
    pause
    exit /b 1
  )
) else (
  echo [1/3] パッケージはインストール済みです。
)

if not exist "dist\" (
  echo [2/3] 初回ビルドを実行しています...
  call npm run build
  if errorlevel 1 (
    echo エラー: ビルドに失敗しました。
    pause
    exit /b 1
  )
) else (
  echo [2/3] ビルド済みファイル (dist) を検出しました。
)

echo.
echo [3/3] サーバーを起動します...
echo 同じWi-Fi内のiPadからアクセスする場合は、下に表示される
echo 「Network: http://192.168.x.x:4173/」のURLをSafariで開いてください。
echo 終了するには Ctrl + C を押してください。
echo.

call npx vite preview --host --open
if errorlevel 1 pause
