# Backend Feature Requests (Logged During Audit)

This file tracks schema/analysis capabilities surfaced by the Stage 6 alignment review where the current backend static analyzer returns empty or narrower data than the library-centric UI expects.

## 1. Library Public API Symbol Extraction (`RepoAnalysis.public_symbols`)
- **Current behavior**: `backend/app/services/analysis/code_inspector.py` (`RepoAnalysis.api_endpoints`) extracts HTTP route decorators (`@app.get`, `@router.post`, Express/Fastify routes). For pure libraries (`pallets/click`, `colinhacks/zod`, `open-source-parsers/jsoncpp`), `api_endpoints` is naturally `[]`.
- **Requested enhancement**: Add a `public_symbols: list[dict]` field on `RepoAnalysis` (indexed via Python AST / Tree-sitter) listing exported module symbols (`__all__`, top-level `def` / `class`, TypeScript `export` declarations, C++ public headers) with file path, signature summary, and docstring preview.
- **Current UI behavior**: `Code Explorer -> Public API` tab reads `analysis.api_endpoints` if present and otherwise renders an honest empty state referencing this log and pointing engineers to `Module Graph` and `Architecture & Stack`.
