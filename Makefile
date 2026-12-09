.DEFAULT_GOAL := help

CARGO ?= cargo
NATIVE_DIR := ext/voca-native
NATIVE_MANIFEST := $(NATIVE_DIR)/Cargo.toml

ifeq ($(OS),Windows_NT)
  TARGET ?= windows
  NSH_WIN := $(subst \,/,$(LOCALAPPDATA))/nsh/bin/nsh.exe
  ifneq ($(wildcard $(NSH_WIN)),)
    NSH ?= "$(NSH_WIN)"
  else
    NSH ?= nsh
  endif
else
  NSH ?= nsh
  UNAME_S := $(shell uname -s)
  ifeq ($(UNAME_S),Darwin)
    TARGET ?= macos
  else
    TARGET ?= linux
  endif
endif

define HELP_TEXT
Available targets:
  make run         Run Voca desktop app with hot reload
  make dev         Run Voca in the system native host with hot reload
  make check       Type-check TSX and run cargo check on voca-native
  make test        Run Rust unit tests and NSH headless E2E tests
  make test-rust   Run only Rust unit tests in ext/voca-native
  make build       Build release JS/bytecode and assets
  make build-mcp   Build release voca-mcp stdio MCP server binary
  make package     Package installable app for TARGET=$(TARGET)
  make fmt         Format Rust code in ext/voca-native
  make clippy      Run clippy on ext/voca-native
  make clean       Remove .nsh output and Rust target artifacts
endef

.PHONY: help run dev check test test-rust build build-mcp package fmt clippy clean

help: ## Show available targets
	$(info $(HELP_TEXT))
	@true

run: ## Run Voca desktop app with hot reload
	$(NSH) run

dev: ## Run Voca in system native host with hot reload
	$(NSH) dev

check: ## Check Rust native module and TypeScript types
	$(NSH) check

test: ## Run Rust unit tests and headless E2E tests
	$(NSH) test

test-rust: ## Run only Rust unit tests
	$(CARGO) test --manifest-path $(NATIVE_MANIFEST)

build: ## Build release bundle
	$(NSH) build --release

build-mcp: ## Build standalone voca-mcp stdio MCP server binary
	$(CARGO) build --manifest-path $(NATIVE_MANIFEST) --release --bin voca-mcp

package: ## Package installable app (override with TARGET=windows|macos|linux)
	$(NSH) package --target $(TARGET)

fmt: ## Format Rust source code
	$(CARGO) fmt --manifest-path $(NATIVE_MANIFEST)

clippy: ## Lint Rust source code
	$(CARGO) clippy --manifest-path $(NATIVE_MANIFEST) --all-targets

clean: ## Clean build artifacts
	$(CARGO) clean --manifest-path $(NATIVE_MANIFEST)
ifneq (,$(findstring sh,$(SHELL)))
	rm -rf .nsh
else
	if exist .nsh rmdir /s /q .nsh
endif
