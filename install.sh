#!/bin/sh
# Install nodespace on Linux, macOS, or Windows (from Git Bash; from PowerShell use install.ps1).
#   curl -fsSL https://github.com/edwrdq/nodespace/releases/latest/download/install.sh | sh
# Settings, as environment variables:
#   NODESPACE_VERSION  a release such as v0.1.0 (default: the latest)
#   NODESPACE_DIR      where the files go (default: ~/.local/share/nodespace)
#   NODESPACE_BIN      where the command is linked (default: ~/.local/bin)
# To remove it, delete those two: the folder and the link.
set -eu

main() {
  repo=https://github.com/edwrdq/nodespace/releases
  if [ -n "${NODESPACE_URL:-}" ]; then url=$NODESPACE_URL
  elif [ -n "${NODESPACE_VERSION:-}" ]; then url=$repo/download/$NODESPACE_VERSION
  else url=$repo/latest/download; fi

  case $(uname -m) in
    x86_64 | amd64) cpu=x64 ;;
    arm64 | aarch64) cpu=arm64 ;;
    *) fail "no build for this processor: $(uname -m)" ;;
  esac
  slow=
  case $(uname -s) in
    Linux) name=linux-$cpu ;;
    Darwin)
      # A terminal running under Rosetta says x86_64 on Apple processors too; that build is right there.
      # The Intel build compiles, the Apple one interprets: Rosetta makes the first about ten times faster.
      if [ $cpu = arm64 ] && arch -x86_64 /usr/bin/true 2>/dev/null; then cpu=x64; fi
      if [ $cpu = arm64 ]; then slow=yes; fi
      name=macos-$cpu ;;
    MINGW* | MSYS* | CYGWIN*)
      NODESPACE_URL=$url powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "\$ErrorActionPreference = 'Stop'; \$p = New-Object Net.WebClient; Invoke-Expression ([Text.Encoding]::UTF8.GetString(\$p.DownloadData('$url/install.ps1')))"
      return ;;
    *) fail "no build for this system: $(uname -s)" ;;
  esac

  dir=${NODESPACE_DIR:-$HOME/.local/share/nodespace}
  bin=${NODESPACE_BIN:-$HOME/.local/bin}
  file=nodespace-$name.tar.gz
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT

  echo "Downloading $file"
  get "$url/$file" "$tmp/$file"
  get "$url/SHA256SUMS" "$tmp/SHA256SUMS"
  want=$(awk -v f="$file" '$2 == f { print $1 }' "$tmp/SHA256SUMS")
  if command -v sha256sum >/dev/null 2>&1; then have=$(sha256sum "$tmp/$file" | cut -d' ' -f1)
  else have=$(shasum -a 256 "$tmp/$file" | cut -d' ' -f1); fi
  [ -n "$want" ] && [ "$want" = "$have" ] || fail "the checksum of $file is wrong; nothing was installed"

  mkdir "$tmp/new"
  tar -xzf "$tmp/$file" -C "$tmp/new"
  version=$("$tmp/new/nodespace" --version) || fail "the program does not run on this system"
  mkdir -p "$dir" "$bin"
  if [ -e "$bin/nodespace" ] && [ ! -L "$bin/nodespace" ]; then fail "$bin/nodespace exists and is not a link; move it away first"; fi
  for f in engine.ws nodespace; do
    cp "$tmp/new/$f" "$dir/.$f.new"
    mv -f "$dir/.$f.new" "$dir/$f"
  done
  ln -sf "$dir/nodespace" "$bin/nodespace"

  echo "Installed $version: $bin/nodespace"
  if [ -n "$slow" ]; then echo "It runs about ten times faster with Rosetta: softwareupdate --install-rosetta, then install again."; fi
  case ":$PATH:" in
    *":$bin:"*) echo "Try: echo 'console.log(1 + 1)' | nodespace" ;;
    *) echo "$bin is not in your PATH. Add this line to your shell's startup file:"
       echo "  export PATH=\"$bin:\$PATH\"" ;;
  esac
}
get() {
  if command -v curl >/dev/null 2>&1; then curl -fsSL -o "$2" "$1" || fail "cannot download $1"
  elif command -v wget >/dev/null 2>&1; then wget -qO "$2" "$1" || fail "cannot download $1"
  else fail "curl or wget is needed"; fi
}
fail() { echo "install: $1" >&2; exit 1; }

main     # at the end, so that half a download does nothing
