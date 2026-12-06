#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
trap 'echo "SETUP FAILED at line $LINENO (exit $?). Do not share your signing key, password or GitHub token. Copy only the error message."' ERR
repo=watchfullforce-hash/TouchMacroAndroid
dir="$HOME/.iruna-signing"
echo "[1/5] Installing Android terminal tools"
pkg update -y
pkg install -y gh openjdk-17 coreutils
echo "[2/5] Authorise GitHub in your phone browser"
if ! gh auth status --hostname github.com >/dev/null 2>&1; then
  gh auth login --hostname github.com --web --git-protocol https
fi
echo "[3/5] Checking existing signing configuration"
names=$(gh secret list --repo "$repo" --json name --jq '.[].name')
if grep -qx IRUNA_SIGNING_KEY_B64 <<< "$names" && grep -qx IRUNA_SIGNING_PASSWORD <<< "$names"; then
  echo "Signing secrets already configured. Leaving them unchanged."
elif grep -qx IRUNA_SIGNING_KEY_B64 <<< "$names" || grep -qx IRUNA_SIGNING_PASSWORD <<< "$names"; then
  echo "Partial signing setup detected. Stopping to avoid replacing a signing key. Contact support with this message."
  exit 1
else
  mkdir -p "$dir"
  if [ ! -f "$dir/iruna.p12" ] && [ ! -f "$dir/password" ]; then
    head -c 32 /dev/urandom | base64 -w0 > "$dir/password"
    keytool -genkeypair -storetype PKCS12 -keystore "$dir/iruna.p12" -alias iruna -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Iruna Assistant" -storepass:file "$dir/password" -keypass:file "$dir/password"
  fi
  test -s "$dir/iruna.p12" && test -s "$dir/password"
  keytool -list -storetype PKCS12 -keystore "$dir/iruna.p12" -alias iruna -storepass:file "$dir/password" >/dev/null
  echo "[4/5] Saving encrypted repository secrets"
  base64 -w0 "$dir/iruna.p12" | gh secret set IRUNA_SIGNING_KEY_B64 --repo "$repo"
  gh secret set IRUNA_SIGNING_PASSWORD --repo "$repo" < "$dir/password"
fi
echo "[5/5] Starting signed APK build"
gh workflow run build.yml --repo "$repo" --ref main
echo "Setup submitted. Check https://github.com/$repo/actions for the signed build."
echo "Keep the private signing backup in $dir secure. Never send it in chat or commit it to GitHub."
