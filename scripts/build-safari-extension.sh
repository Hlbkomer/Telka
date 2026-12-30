#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
EXT_DIR="$ROOT_DIR/safari-extension"
SRC_DIR="$EXT_DIR/src"
WEB_DIR="$EXT_DIR/web"
OUT_DIR="$(mktemp -d /tmp/telka-cast-build.XXXXXX)"
trap 'rm -rf "$OUT_DIR"' EXIT
APP_BUNDLE="$OUT_DIR/Telka Cast.app"
APPEX_BUNDLE="$APP_BUNDLE/Contents/PlugIns/Telka Cast Extension.appex"
INSTALL_PATH="${1:-/Applications/Telka Cast.app}"
TV_IP="${TELKA_TV_IP:-192.168.1.100}"
if [ -n "${TELKA_SIGN_ID:-}" ]; then
  SIGN_ID="$TELKA_SIGN_ID"
else
  SIGN_ID="$(security find-identity -v -p codesigning | sed -n 's/.*"\(Apple Development:[^"]*\)".*/\1/p' | head -n 1)"
fi
if [ -z "$SIGN_ID" ]; then
  echo "Error: No 'Apple Development' signing identity found. Set TELKA_SIGN_ID explicitly." >&2
  exit 1
fi
SDK_PATH="$(xcrun --sdk macosx --show-sdk-path)"
ARCH="$(uname -m)"
TARGET="${ARCH}-apple-macos14.0"

echo "Building Telka Cast.app ($TARGET)..."
rm -rf "$APP_BUNDLE"
mkdir -p \
  "$APP_BUNDLE/Contents/MacOS" \
  "$APP_BUNDLE/Contents/Resources" \
  "$APPEX_BUNDLE/Contents/MacOS" \
  "$APPEX_BUNDLE/Contents/Resources"

# 1. Build AppIcon.icns from transparent cropped icon-512.png
ICONSET="$OUT_DIR/AppIcon.iconset"
rm -rf "$ICONSET"
mkdir -p "$ICONSET"
for sz in 16 32 128 256 512; do
  sips -z $sz $sz "$WEB_DIR/images/icon-512.png" --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null
  dbl=$((sz * 2))
  if [ "$dbl" -le 512 ]; then
    sips -z $dbl $dbl "$WEB_DIR/images/icon-512.png" --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null
  fi
done
iconutil -c icns "$ICONSET" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
rm -rf "$ICONSET"

# 2. Write Info.plist files
cat > "$APP_BUNDLE/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key>
	<string>en</string>
	<key>CFBundleDisplayName</key>
	<string>Telka Cast</string>
	<key>CFBundleExecutable</key>
	<string>Telka Cast</string>
	<key>CFBundleIconFile</key>
	<string>AppIcon</string>
	<key>CFBundleIdentifier</key>
	<string>com.telka.cast</string>
	<key>CFBundleInfoDictionaryVersion</key>
	<string>6.0</string>
	<key>CFBundleName</key>
	<string>Telka Cast</string>
	<key>CFBundlePackageType</key>
	<string>APPL</string>
	<key>CFBundleShortVersionString</key>
	<string>1.0</string>
	<key>CFBundleVersion</key>
	<string>1</string>
	<key>LSMinimumSystemVersion</key>
	<string>14.0</string>
	<key>TelkaTvIp</key>
	<string>${TV_IP}</string>
	<key>NSAppTransportSecurity</key>
	<dict>
		<key>NSAllowsArbitraryLoads</key>
		<true/>
	</dict>
	<key>CFBundleURLTypes</key>
	<array>
		<dict>
			<key>CFBundleURLName</key>
			<string>com.telka.cast</string>
			<key>CFBundleURLSchemes</key>
			<array>
				<string>telka-cast</string>
			</array>
		</dict>
	</array>
	<key>NSPrincipalClass</key>
	<string>NSApplication</string>
</dict>
</plist>
PLIST

cat > "$APPEX_BUNDLE/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key>
	<string>en</string>
	<key>CFBundleDisplayName</key>
	<string>Telka Cast</string>
	<key>CFBundleExecutable</key>
	<string>Telka Cast Extension</string>
	<key>CFBundleIdentifier</key>
	<string>com.telka.cast.Extension</string>
	<key>CFBundleInfoDictionaryVersion</key>
	<string>6.0</string>
	<key>CFBundleName</key>
	<string>Telka Cast Extension</string>
	<key>CFBundlePackageType</key>
	<string>XPC!</string>
	<key>CFBundleShortVersionString</key>
	<string>1.0</string>
	<key>CFBundleVersion</key>
	<string>1</string>
	<key>LSMinimumSystemVersion</key>
	<string>14.0</string>
	<key>NSAppTransportSecurity</key>
	<dict>
		<key>NSAllowsArbitraryLoads</key>
		<true/>
	</dict>
	<key>NSExtension</key>
	<dict>
		<key>NSExtensionPointIdentifier</key>
		<string>com.apple.Safari.web-extension</string>
		<key>NSExtensionPrincipalClass</key>
		<string>Telka_Cast_Extension.SafariWebExtensionHandler</string>
	</dict>
</dict>
</plist>
PLIST

# 3. Copy web extension assets
cp -R "$WEB_DIR/"* "$APPEX_BUNDLE/Contents/Resources/"
find "$APP_BUNDLE" -name .DS_Store -delete

# 4. Compile host app and Safari Web Extension binary
xcrun swiftc -O \
  -target "$TARGET" \
  -sdk "$SDK_PATH" \
  -parse-as-library \
  -framework Cocoa \
  -framework SafariServices \
  -framework Network \
  "$SRC_DIR/CastBridgeServer.swift" \
  "$SRC_DIR/HostApp.swift" \
  -o "$APP_BUNDLE/Contents/MacOS/Telka Cast"

xcrun swiftc -O \
  -target "$TARGET" \
  -sdk "$SDK_PATH" \
  -parse-as-library \
  -module-name Telka_Cast_Extension \
  -application-extension \
  -framework Cocoa \
  -framework Foundation \
  -framework SafariServices \
  -Xlinker -e -Xlinker _NSExtensionMain \
  "$SRC_DIR/SafariWebExtensionHandler.swift" \
  -o "$APPEX_BUNDLE/Contents/MacOS/Telka Cast Extension"

# 5. Strip macOS xattrs/detritus and sign inner .appex first, then outer .app
xattr -cr "$APP_BUNDLE"
echo "Signing with: $SIGN_ID"
codesign --force --timestamp=none \
  --entitlements "$SRC_DIR/extension.entitlements" \
  --sign "$SIGN_ID" \
  "$APPEX_BUNDLE"

codesign --force --timestamp=none \
  --entitlements "$SRC_DIR/app.entitlements" \
  --sign "$SIGN_ID" \
  "$APP_BUNDLE"

codesign --verify --deep --strict --verbose=2 "$APP_BUNDLE"

# 6. Install to /Applications and register extension with LaunchServices + PlugInKit
echo "Installing to $INSTALL_PATH..."
rm -rf "$INSTALL_PATH"
cp -R "$APP_BUNDLE" "$INSTALL_PATH"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$INSTALL_PATH"
pluginkit -a "$INSTALL_PATH/Contents/PlugIns/Telka Cast Extension.appex"
pluginkit -e use -i com.telka.cast.Extension
echo "Done! Built, signed, and registered: $INSTALL_PATH"
