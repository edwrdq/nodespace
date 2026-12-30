CXX ?= g++
CXXFLAGS ?= -O2 -std=c++17 -Wall -Wextra
ENGINE = engine/core.bl engine/num.bl engine/object.bl engine/lexer.bl engine/parser.bl engine/compile.bl engine/vm.bl engine/unicode.bl engine/caldata.bl engine/zonedata.bl engine/localedata.bl engine/intldata.bl $(sort $(wildcard engine/b_*.bl)) engine/main.bl

VERSION ?= dev

all: build/wsrun engine.ws

RUNNER = runner/wsrun.cpp runner/jit.h runner/quick.h runner/os.h runner/bigint.h

build/wsrun: $(RUNNER)
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -o $@ runner/wsrun.cpp

# the program people install: the same runner, always running the engine.ws beside it
build/nodespace: $(RUNNER) engine.ws
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -DNAME='"nodespace"' -DBUNDLED='"engine.ws"' -DVERSION='"$(VERSION)"' $(LDFLAGS) -o $@ runner/wsrun.cpp
	cp engine.ws build/engine.ws

engine.ws: lang/blank.py $(ENGINE)
	@mkdir -p build
	python3 lang/blank.py -o $@ -m build/engine.map $(ENGINE)

# the page that runs the engine in a browser; serve build/web over HTTP
WEB = web/index.html web/style.css web/app.js web/worker.js web/machine.js web/ws2wasm.js web/trace.js web/compare.js web/native.js web/how.html

web: build/web/engine.ws.gz build/web/engine.map $(WEB)
	cp $(WEB) build/web/
	mkdir -p build/web/vendor
	cp web/vendor/inspect.js web/vendor/inspect.LICENSE build/web/vendor/

build/web/engine.ws.gz: engine.ws
	@mkdir -p build/web
	gzip -9nc engine.ws > $@

# names for the places in engine.ws, so that the page can say where a program is; they must belong to the same file
build/web/engine.map: engine.ws lang/blank.py
	@mkdir -p build/web
	python3 lang/blank.py -o build/web/check.ws -m $@ $(ENGINE)
	cmp build/web/check.ws engine.ws
	rm build/web/check.ws

serve: web
	python3 -m http.server -b 127.0.0.1 -d build/web 8000

# every test of the project, side by side
test: all
	@printf '%s\n' 'python3 tests/test_engine.py' 'python3 tests/fuzz_numbers.py' 'python3 tests/test_runner.py' 'python3 tests/fuzz_runner.py 1000' 'sh tests/test_lang.sh' 'python3 tests/fuzz_dates.py 3000' 'python3 tests/fuzz_intl.py' 'python3 tests/fuzz_intl.py 4000 1 dtf' 'JOBS=4 python3 tests/npm.py' 'python3 tests/fuzz_js.py 600' 'python3 tests/fuzz_api.py 40000 1 2' 'python3 tests/fuzz_syntax.py 20000' \
	  | xargs -P 5 -I{} sh -c '{} > build/test.$$$$ 2>&1; r=$$?; cat build/test.$$$$; rm build/test.$$$$; exit $$r' && echo 'ALL TESTS PASS'

sources:
	@echo $(ENGINE)

clean:
	rm -rf build

.PHONY: all web serve test sources clean
