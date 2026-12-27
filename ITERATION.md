# Inkout — Iteration Log

Started: 2026-12-27

This log records real problems found during development and testing, how they were discovered, what changed, and the before/after results.

---

## Entry 1: Initial Project Setup & Naming Constraint
- **Problem**: `npx create-next-app@latest .` inside `C:\Users\AryanSachin\Desktop\SV` failed because npm package names cannot contain capital letters (`SV`).
- **How found**: Direct CLI error during initial scaffolding.
- **What changed**: Scaffolded into `inkout/` (lowercase) and moved the template files up to the workspace root so `"name": "inkout"` is used while keeping the repo root clean.
- **Before**: `create-next-app` exited with code 1.
- **After**: Project scaffolded cleanly with Next.js 16, TypeScript, Tailwind CSS v4, `tesseract.js`, and `vitest`.
