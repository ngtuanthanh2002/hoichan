#!/bin/bash
# Bấm đúp file này để bật app hội chẩn cho cả trung tâm dùng.
# Cứ để cửa sổ Terminal mở suốt buổi; đóng cửa sổ là app tắt.

cd "$(dirname "$0")" || exit 1

PORT=8080
# Nếu cổng 8080 đang bận (Docker, app khác…) thì tự tìm cổng trống kế tiếp
while lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done

exec python3 hoichan_server.py "$PORT"
