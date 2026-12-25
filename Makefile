CXX ?= g++
CXXFLAGS ?= -O2 -std=c++17 -Wall -Wextra
ENGINE = engine/core.bl engine/num.bl engine/object.bl engine/lexer.bl engine/parser.bl engine/compile.bl engine/vm.bl engine/unicode.bl $(sort $(wildcard engine/b_*.bl)) engine/main.bl

all: build/wsrun engine.ws

build/wsrun: runner/wsrun.cpp runner/jit.h runner/bigint.h
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -o $@ runner/wsrun.cpp

engine.ws: lang/blank.py $(ENGINE)
	@mkdir -p build
	python3 lang/blank.py -o $@ -m build/engine.map $(ENGINE)

clean:
	rm -rf build

.PHONY: all clean
