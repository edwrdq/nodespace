#!/bin/sh
# Build the program people install, for one system, and pack it with engine.ws:
#   tools/package.sh NAME [compiler options]     NAME: linux-x64, linux-arm64, macos-x64, macos-arm64, windows-x64
# VERSION=v0.1.0 sets what --version prints. The archive goes to dist/, the unpacked program to dist/NAME/.
set -e
cd "$(dirname "$0")/.."
name=$1; shift
exe=nodespace
case $name in
  linux-*) set -- -static-pie -fPIE -s "$@" ;;
  macos-*) set -- -mmacosx-version-min=11.0 "$@" ;;
  windows-*) exe=nodespace.exe; set -- -static -s -D__USE_MINGW_ANSI_STDIO=1 "$@" -lshell32 ;;
esac
mkdir -p "dist/$name"
${CXX:-g++} -O2 -std=c++17 -Wall -Wextra -DNAME='"nodespace"' -DBUNDLED='"engine.ws"' -DVERSION="\"${VERSION:-dev}\"" -o "dist/$name/$exe" runner/wsrun.cpp "$@"
cp engine.ws "dist/$name/"
case $name in
  windows-*) (cd "dist/$name" && powershell.exe -NoProfile -Command "Compress-Archive -Force -Path $exe, engine.ws -DestinationPath ../nodespace-$name.zip") ;;
  *) tar -czf "dist/nodespace-$name.tar.gz" -C "dist/$name" "$exe" engine.ws ;;
esac
ls -l dist
