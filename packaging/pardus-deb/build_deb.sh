#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
PKG_NAME="poys"
PKG_VERSION="1.0.0"
ARCH="amd64"
BUILD_ROOT="${SCRIPT_DIR}/build/${PKG_NAME}_${PKG_VERSION}_${ARCH}"
DIST_DIR="${SCRIPT_DIR}/dist"
INCLUDE_VENV=1

if [[ "${1:-}" == "--no-venv" ]]; then
  INCLUDE_VENV=0
fi

echo "==> Frontend derlemesi kontrol ediliyor..."
if [ ! -f "${REPO_ROOT}/frontend/dist/index.html" ]; then
  (cd "${REPO_ROOT}/frontend" && npm run build)
fi

rm -rf "${BUILD_ROOT}"
mkdir -p \
  "${BUILD_ROOT}/DEBIAN" \
  "${BUILD_ROOT}/opt/poys/backend" \
  "${BUILD_ROOT}/opt/poys/frontend" \
  "${BUILD_ROOT}/usr/bin" \
  "${BUILD_ROOT}/usr/share/applications" \
  "${BUILD_ROOT}/usr/share/icons/hicolor/scalable/apps" \
  "${DIST_DIR}"

echo "==> Uygulama dosyaları kopyalanıyor..."
cp -a "${REPO_ROOT}/backend/app" "${BUILD_ROOT}/opt/poys/backend/"
cp -a "${REPO_ROOT}/backend/requirements.txt" "${BUILD_ROOT}/opt/poys/backend/"
cp -a "${REPO_ROOT}/frontend/dist" "${BUILD_ROOT}/opt/poys/frontend/"
cp -a "${REPO_ROOT}/packaging/launcher.py" "${BUILD_ROOT}/opt/poys/launcher.py"

if [ "${INCLUDE_VENV}" -eq 1 ] && [ -d "${REPO_ROOT}/backend/.venv" ]; then
  echo "==> Python sanal ortamı (.venv) paketleniyor..."
  cp -a "${REPO_ROOT}/backend/.venv" "${BUILD_ROOT}/opt/poys/.venv"
fi

# Temizlik (__pycache__)
find "${BUILD_ROOT}/opt/poys" -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true

install -m 755 "${SCRIPT_DIR}/poys-wrapper.sh" "${BUILD_ROOT}/usr/bin/poys"
install -m 644 "${SCRIPT_DIR}/poys.desktop" "${BUILD_ROOT}/usr/share/applications/poys.desktop"
install -m 644 "${SCRIPT_DIR}/poys.svg" "${BUILD_ROOT}/usr/share/icons/hicolor/scalable/apps/poys.svg"

cat > "${BUILD_ROOT}/DEBIAN/control" <<EOF
Package: ${PKG_NAME}
Version: ${PKG_VERSION}
Section: education
Priority: optional
Architecture: ${ARCH}
Depends: python3 (>= 3.11), fonts-dejavu-core
Maintainer: Efrail DÖKME <efraildokmeegitim@gmail.com>
Description: PARS — Pardus Akıllı Okul Yönetim Sistemi
 Anadolu ve Mesleki Teknik Anadolu Liseleri (MTAL) için çevrimdışı
 çalışan ders dağıtım, nöbet, izin-ikame ve MEB uyumlu ek ders sistemi.
EOF

cat > "${BUILD_ROOT}/DEBIAN/postinst" <<'EOF'
#!/usr/bin/env bash
set -e
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor || true
fi
EOF
chmod 755 "${BUILD_ROOT}/DEBIAN/postinst"

DEB_OUT="${DIST_DIR}/${PKG_NAME}_${PKG_VERSION}_${ARCH}.deb"
dpkg-deb --build --root-owner-group "${BUILD_ROOT}" "${DEB_OUT}"
echo "==> Paket hazır: ${DEB_OUT}"
