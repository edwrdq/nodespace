CXX ?= g++
CXXFLAGS ?= -O2 -std=c++17 -Wall -Wextra
ENGINE = engine/core.bl engine/num.bl engine/object.bl engine/lexer.bl engine/parser.bl engine/compile.bl engine/vm.bl engine/unicode.bl engine/caldata.bl engine/zonedata.bl engine/localedata.bl engine/intldata.bl $(sort $(wildcard engine/b_*.bl)) engine/main.bl

all: build/wsrun engine.ws

build/wsrun: runner/wsrun.cpp runner/jit.h runner/bigint.h
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -o $@ runner/wsrun.cpp

engine.ws: lang/blank.py $(ENGINE)
	@mkdir -p build
	python3 lang/blank.py -o $@ -m build/engine.map $(ENGINE)

# every test of the project, side by side
test: all
	@printf '%s\n' 'python3 tests/test_engine.py' 'python3 tests/fuzz_numbers.py' 'python3 tests/test_runner.py' 'python3 tests/fuzz_runner.py 1000' 'sh tests/test_lang.sh' 'python3 tests/fuzz_dates.py 3000' 'python3 tests/fuzz_intl.py' 'python3 tests/fuzz_intl.py 4000 1 dtf' 'JOBS=4 python3 tests/npm.py' 'python3 tests/fuzz_js.py 600' 'python3 tests/fuzz_api.py 40000 1 2' 'python3 tests/fuzz_syntax.py 20000' \
	  | xargs -P 5 -I{} sh -c '{} > build/test.$$$$ 2>&1; r=$$?; cat build/test.$$$$; rm build/test.$$$$; exit $$r' && echo 'ALL TESTS PASS'

sources:
	@echo $(ENGINE)

clean:
	rm -rf build

.PHONY: all test sources clean
