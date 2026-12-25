#!/bin/sh
# The language test must give the expected output on every interpreter.
cd "$(dirname "$0")/.." && mkdir -p build
WSC=third_party/whitespace-rs/target/release/wsc
python3 lang/blank.py -o build/lang.ws -m build/lang.map tests/lang.bl || exit 1
bad=0
for run in "build/wsrun --time 20 --mem 512" "build/wsrun --time 20 --mem 512 --interp --floor" "timeout 20 $WSC"; do
  if $run build/lang.ws < /dev/null | diff - tests/lang.expected; then echo "ok   $run"; else echo "FAIL $run"; bad=1; fi
done
exit $bad
