#!/usr/bin/env bash
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
DESKTOP_FILE="${HOME}/.local/share/applications/timemore-coffeeos.desktop"
mkdir -p "$(dirname "$DESKTOP_FILE")"

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Timemore CoffeeOS
Comment=Smart Scale & Barista Journal Studio
Exec=python3 "${APP_DIR}/server.py" --desktop
Path=${APP_DIR}
Icon=${APP_DIR}/app_icon.png
Terminal=false
Categories=Utility;
EOF

chmod +x "$DESKTOP_FILE"
echo "✅ Đã cài đặt ứng dụng 'Timemore CoffeeOS' vào Menu ứng dụng Desktop Linux!"
