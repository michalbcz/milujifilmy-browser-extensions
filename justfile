# Cross-OS shell configuration
set shell := ["sh", "-cu"]

[windows]
set shell := ["powershell.exe", "-NoLogo", "-Command"]

# List available commands
default:
    @just --list

# Check development prerequisites across operating systems
doctor:
    node scripts/doctor.mjs

# Install dependencies
setup:
    pnpm install

# Build and start local API backend container
backend-up:
    docker compose up --build -d local-api

# Stop local API backend container
backend-down:
    docker compose down

# Run extension development server
dev:
    pnpm dev

# Build the extension for Firefox and Zen
build-firefox:
    pnpm build:firefox

# Build the extension for Safari
build-safari:
    pnpm build:safari

# Run extension development server in Firefox
dev-firefox:
    pnpm dev:firefox

# Package extension into zip archive for Firefox Add-ons (AMO)
package-firefox:
    pnpm package:firefox

# Archive tracked sources for AMO review (commit first)
package-source:
    pnpm package:source

# Validate the Firefox build with Mozilla's linter
lint-firefox:
    pnpm lint:firefox

# Run unit tests across all packages
test:
    pnpm test

# Run Playwright E2E browser tests
test-e2e:
    pnpm --filter @milujufilmy/extension build
    pnpm --filter @milujufilmy/extension test:e2e

# Run the smoke test in a real installed Firefox (backend must be stopped)
test-e2e-firefox:
    pnpm test:e2e:firefox

# Run TypeScript typechecks across all packages
typecheck:
    pnpm typecheck

# Build contracts, local API, and extension
build:
    pnpm build

# Package extension into zip archive for distribution
package:
    pnpm package
