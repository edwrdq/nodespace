#!/bin/sh
# Fetch the third-party Whitespace interpreter and test262 (both git-ignored).
set -e
cd "$(dirname "$0")/.."
mkdir -p third_party
[ -d third_party/whitespace-rs ] || git clone --depth 1 https://github.com/CensoredUsername/whitespace-rs.git third_party/whitespace-rs
(cd third_party/whitespace-rs && cargo build --release)
[ -d test262 ] || git clone --depth 1 https://github.com/tc39/test262.git test262
