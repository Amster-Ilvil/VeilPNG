#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")"

if [[ -x "./manga-remake-ui.app/Contents/MacOS/manga-remake-ui" ]]; then
  exec "./manga-remake-ui.app/Contents/MacOS/manga-remake-ui" "$@"
fi
if [[ -x "./target/release/manga-remake-ui" ]]; then
  exec "./target/release/manga-remake-ui" "$@"
fi
if [[ -x "./target/debug/manga-remake-ui" ]]; then
  exec "./target/debug/manga-remake-ui" "$@"
fi

echo "未找到 manga-remake-ui。请先执行: cargo build --release --locked"
echo "首次启动会自动安装 Python 3.10–3.13 托管环境并下载模型到:"
echo "  ~/Library/Application Support/manga-remake-ui/"
read -k 1 "?按任意键退出..."
exit 1
