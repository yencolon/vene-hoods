# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Package manager is **pnpm** (see `pnpm-lock.yaml`).

- `pnpm dev` — start Vite dev server with HMR
- `pnpm build` — type-check (`tsc -b`) then produce a production build
- `pnpm lint` — run ESLint over the repo
- `pnpm preview` — serve the built `dist/` locally

There is no test runner configured.

## Architecture

This is a minimal Vite + React 19 + TypeScript starter. The current `src/` is a single-page placeholder (`main.tsx` → `App.tsx`); there is no router, state library, or backend yet.

Two pieces are non-default and worth knowing before changing build config:

- **React Compiler is enabled** via `babel-plugin-react-compiler`, wired in `vite.config.ts` through `@rolldown/plugin-babel` alongside `@vitejs/plugin-react`. The Vite React plugin itself uses Oxc; the Babel pass runs separately solely to apply `reactCompilerPreset()`. Removing or reordering these plugins disables the compiler and changes dev/build performance characteristics.
- **TypeScript uses project references** (`tsconfig.json` → `tsconfig.app.json` for `src/`, `tsconfig.node.json` for build tooling). `pnpm build` invokes `tsc -b`, so both projects must type-check for the build to succeed.

ESLint flat config (`eslint.config.js`) extends `js.recommended`, `typescript-eslint.recommended`, `react-hooks` (flat recommended), and `react-refresh/vite`. `dist` is globally ignored. Type-aware lint rules are not enabled.
