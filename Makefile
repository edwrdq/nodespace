CXX ?= g++
CXXFLAGS ?= -O2 -std=c++17 -Wall -Wextra

all: build/wsrun

build/wsrun: runner/wsrun.cpp runner/jit.h runner/bigint.h
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -o $@ runner/wsrun.cpp

clean:
	rm -rf build

.PHONY: all clean
