import ast
import os
from pathlib import Path
import re

import tree_sitter
import tree_sitter_javascript
import tree_sitter_python
import tree_sitter_typescript

from app.services.repo_service import EXTENSION_LANGUAGE_MAP, IGNORED_DIRS

HTTP_METHODS = {"get", "post", "put", "patch", "delete", "options", "head"}
MAX_TREE_FILES = 2000
MAX_PARSE_BYTES = 512 * 1024

PY_LANGUAGE = tree_sitter.Language(tree_sitter_python.language())
JS_LANGUAGE = tree_sitter.Language(tree_sitter_javascript.language())
TS_LANGUAGE = tree_sitter.Language(tree_sitter_typescript.language_typescript())
TSX_LANGUAGE = tree_sitter.Language(tree_sitter_typescript.language_tsx())


def build_file_tree(root: Path) -> list[dict]:
    """Build a sorted nested file tree representation of the repository."""
    count = 0

    def _walk_dir(current: Path) -> list[dict]:
        nonlocal count
        entries: list[dict] = []
        try:
            children = sorted(current.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
        except OSError:
            return entries

        for item in children:
            if item.name in IGNORED_DIRS or item.is_symlink():
                continue
            rel_path = item.relative_to(root).as_posix()
            if item.is_dir():
                sub_children = _walk_dir(item)
                entries.append(
                    {
                        "name": item.name,
                        "path": rel_path,
                        "type": "dir",
                        "children": sub_children,
                    }
                )
            elif item.is_file():
                if count >= MAX_TREE_FILES:
                    continue
                count += 1
                try:
                    size_bytes = item.stat().st_size
                except OSError:
                    size_bytes = 0
                entries.append(
                    {
                        "name": item.name,
                        "path": rel_path,
                        "type": "file",
                        "language": EXTENSION_LANGUAGE_MAP.get(item.suffix.lower()),
                        "size_bytes": size_bytes,
                    }
                )
        return entries

    return _walk_dir(root)


def analyze_source_files(root: Path) -> tuple[dict, list[dict], list[dict], dict[str, int]]:
    """Inspect source files using Python AST and Tree-sitter to build module graph, APIs, and tests."""
    source_files: list[Path] = []
    language_counts: dict[str, int] = {}

    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in IGNORED_DIRS)
        for fname in sorted(filenames):
            fpath = Path(dirpath) / fname
            if fpath.is_symlink():
                continue
            lang = EXTENSION_LANGUAGE_MAP.get(fpath.suffix.lower())
            if lang:
                language_counts[lang] = language_counts.get(lang, 0) + 1
            if fpath.suffix.lower() in {".py", ".js", ".jsx", ".ts", ".tsx"}:
                source_files.append(fpath)

    rel_paths = {p.relative_to(root).as_posix() for p in source_files}
    module_index = _build_python_module_index(rel_paths)

    nodes_map: dict[str, dict] = {}
    edges: list[dict] = []
    seen_edges: set[tuple[str, str, str]] = set()
    api_endpoints: list[dict] = []
    test_inventory: list[dict] = []

    py_parser = tree_sitter.Parser(PY_LANGUAGE)
    js_parser = tree_sitter.Parser(JS_LANGUAGE)
    ts_parser = tree_sitter.Parser(TS_LANGUAGE)
    tsx_parser = tree_sitter.Parser(TSX_LANGUAGE)

    for fpath in source_files:
        rel = fpath.relative_to(root).as_posix()
        try:
            if fpath.stat().st_size > MAX_PARSE_BYTES:
                continue
            raw_bytes = fpath.read_bytes()
        except OSError:
            continue

        suffix = fpath.suffix.lower()
        lang = EXTENSION_LANGUAGE_MAP.get(suffix, "Unknown")
        raw_imports: list[str] = []
        symbol_count = 0

        if suffix == ".py":
            py_result = _analyze_python_file(rel, raw_bytes, py_parser)
            raw_imports = py_result["imports"]
            symbol_count = py_result["symbol_count"]
            api_endpoints.extend(py_result["endpoints"])
            test_inventory.extend(py_result["tests"])
        else:
            parser = tsx_parser if suffix == ".tsx" else (ts_parser if suffix == ".ts" else js_parser)
            js_result = _analyze_js_ts_file(rel, raw_bytes, parser)
            raw_imports = js_result["imports"]
            symbol_count = js_result["symbol_count"]
            api_endpoints.extend(js_result["endpoints"])
            test_inventory.extend(js_result["tests"])

        nodes_map[rel] = {
            "id": rel,
            "path": rel,
            "language": lang,
            "imports_count": len(raw_imports),
            "symbol_count": symbol_count,
        }

        for imp in raw_imports:
            resolved_target, is_internal = _resolve_import_target(rel, imp, rel_paths, module_index)
            target_id = resolved_target if resolved_target else f"ext:{imp}"
            edge_key = (rel, target_id, imp)
            if edge_key not in seen_edges:
                seen_edges.add(edge_key)
                edges.append(
                    {
                        "source": rel,
                        "target": target_id,
                        "import_name": imp,
                        "is_internal": is_internal,
                    }
                )

    module_graph = {
        "nodes": list(nodes_map.values()),
        "edges": edges,
    }
    sorted_langs = dict(sorted(language_counts.items(), key=lambda kv: kv[1], reverse=True))
    return module_graph, api_endpoints, test_inventory, sorted_langs


def _build_python_module_index(rel_paths: set[str]) -> dict[str, str]:
    index: dict[str, str] = {}
    for rel in rel_paths:
        if not rel.endswith(".py"):
            continue
        mod = rel[:-3].replace("/", ".")
        if mod.endswith(".__init__"):
            pkg = mod[: -len(".__init__")]
            index[pkg] = rel
        index[mod] = rel
        # Support src/ or backend/ rooted package names too
        parts = mod.split(".")
        if len(parts) > 1 and parts[0] in {"src", "backend", "server"}:
            short_mod = ".".join(parts[1:])
            index.setdefault(short_mod, rel)
    return index


def _resolve_import_target(
    source_rel: str,
    import_name: str,
    rel_paths: set[str],
    module_index: dict[str, str],
) -> tuple[str | None, bool]:
    if source_rel.endswith(".py"):
        if import_name.startswith("."):
            dots = len(import_name) - len(import_name.lstrip("."))
            remainder = import_name.lstrip(".")
            source_parts = source_rel[:-3].split("/")
            anchor = source_parts[:-dots] if dots <= len(source_parts) else []
            candidate_mod = ".".join(anchor + ([remainder] if remainder else []))
            if candidate_mod in module_index:
                return module_index[candidate_mod], True
        if import_name in module_index:
            return module_index[import_name], True
        # Check prefix match (e.g. from app.core.config import Settings -> app.core.config)
        parts = import_name.split(".")
        for end in range(len(parts), 0, -1):
            candidate = ".".join(parts[:end])
            if candidate in module_index:
                return module_index[candidate], True
        return None, False

    # JS / TS relative import resolution
    if import_name.startswith("."):
        base_dir = Path(source_rel).parent
        joined = os.path.normpath((base_dir / import_name).as_posix()).replace("\\", "/")
        for ext in ("", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js", "/index.jsx"):
            candidate = f"{joined}{ext}"
            if candidate in rel_paths:
                return candidate, True
    return None, False


def _analyze_python_file(rel: str, raw_bytes: bytes, py_parser: tree_sitter.Parser) -> dict:
    source_text = raw_bytes.decode("utf-8", errors="replace")
    imports: list[str] = []
    endpoints: list[dict] = []
    tests: list[dict] = []
    symbol_count = 0

    is_test_file = Path(rel).name.startswith("test_") or Path(rel).name.endswith("_test.py") or "/tests/" in f"/{rel}"

    try:
        tree = ast.parse(source_text, filename=rel)
    except SyntaxError:
        # Fallback to Tree-sitter AST node counting & import extraction on partial syntax
        ts_tree = py_parser.parse(raw_bytes)
        imports.extend(_ts_extract_python_imports(ts_tree.root_node, raw_bytes))
        return {
            "imports": imports,
            "endpoints": endpoints,
            "tests": tests,
            "symbol_count": _ts_count_symbols(ts_tree.root_node, {"function_definition", "class_definition"}),
        }

    router_prefixes = _extract_python_router_prefixes(tree)

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.append(alias.name)
        elif isinstance(node, ast.ImportFrom):
            prefix = "." * node.level
            mod = node.module or ""
            if mod:
                imports.append(f"{prefix}{mod}")
            elif prefix:
                for alias in node.names:
                    imports.append(f"{prefix}{alias.name}")
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            symbol_count += 1
            endpoints.extend(_extract_python_route_decorators(node, rel, router_prefixes))
            if is_test_file and node.name.startswith("test_"):
                tests.append(
                    {
                        "file_path": rel,
                        "framework": "Pytest/unittest",
                        "test_name": node.name,
                        "line_number": node.lineno,
                        "kind": "function",
                    }
                )
        elif isinstance(node, ast.ClassDef):
            symbol_count += 1
            if is_test_file and node.name.startswith("Test"):
                tests.append(
                    {
                        "file_path": rel,
                        "framework": "Pytest/unittest",
                        "test_name": node.name,
                        "line_number": node.lineno,
                        "kind": "class",
                    }
                )

    return {
        "imports": imports,
        "endpoints": endpoints,
        "tests": tests,
        "symbol_count": symbol_count,
    }


def _extract_python_router_prefixes(tree: ast.Module) -> dict[str, str]:
    prefixes: dict[str, str] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            var_name = node.targets[0].id
            if isinstance(node.value, ast.Call):
                for kw in node.value.keywords:
                    if kw.arg == "prefix" and isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                        prefixes[var_name] = kw.value.value
    return prefixes


def _extract_python_route_decorators(
    func_node: ast.FunctionDef | ast.AsyncFunctionDef,
    rel: str,
    router_prefixes: dict[str, str],
) -> list[dict]:
    found: list[dict] = []
    for dec in func_node.decorator_list:
        if not isinstance(dec, ast.Call) or not isinstance(dec.func, ast.Attribute):
            continue
        attr = dec.func.attr.lower()
        target_name = dec.func.value.id if isinstance(dec.func.value, ast.Name) else ""
        prefix = router_prefixes.get(target_name, "")

        if attr in HTTP_METHODS:
            route_path = _first_str_arg(dec) or "/"
            found.append(
                {
                    "method": attr.upper(),
                    "path": f"{prefix}{route_path}" if prefix else route_path,
                    "handler": func_node.name,
                    "file_path": rel,
                    "line_number": func_node.lineno,
                    "framework": "FastAPI/Flask",
                }
            )
        elif attr == "route":
            route_path = _first_str_arg(dec) or "/"
            methods = _extract_methods_kw(dec) or ["GET"]
            for m in methods:
                found.append(
                    {
                        "method": m.upper(),
                        "path": f"{prefix}{route_path}" if prefix else route_path,
                        "handler": func_node.name,
                        "file_path": rel,
                        "line_number": func_node.lineno,
                        "framework": "Flask/Router",
                    }
                )
    return found


def _first_str_arg(call_node: ast.Call) -> str | None:
    if call_node.args and isinstance(call_node.args[0], ast.Constant) and isinstance(call_node.args[0].value, str):
        return call_node.args[0].value
    for kw in call_node.keywords:
        if kw.arg == "path" and isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
            return kw.value.value
    return None


def _extract_methods_kw(call_node: ast.Call) -> list[str]:
    for kw in call_node.keywords:
        if kw.arg == "methods" and isinstance(kw.value, (ast.List, ast.Tuple)):
            return [
                str(el.value)
                for el in kw.value.elts
                if isinstance(el, ast.Constant) and isinstance(el.value, str)
            ]
    return []


def _ts_extract_python_imports(node: tree_sitter.Node, raw_bytes: bytes) -> list[str]:
    imports: list[str] = []
    stack = [node]
    while stack:
        cur = stack.pop()
        if cur.type in {"import_statement", "import_from_statement"}:
            text = raw_bytes[cur.start_byte : cur.end_byte].decode("utf-8", errors="replace")
            m = re.search(r"(?:from|import)\s+([A-Za-z0-9_.]+)", text)
            if m:
                imports.append(m.group(1))
        stack.extend(cur.children)
    return imports


def _ts_count_symbols(node: tree_sitter.Node, symbol_types: set[str]) -> int:
    count = 0
    stack = [node]
    while stack:
        cur = stack.pop()
        if cur.type in symbol_types:
            count += 1
        stack.extend(cur.children)
    return count


JS_ROUTE_RE = re.compile(r"\b(?:app|router|fastify)\.(get|post|put|patch|delete|options|head)\(\s*['\"]([^'\"]+)['\"]")
JS_TEST_RE = re.compile(r"\b(?:it|test|describe)\(\s*['\"]([^'\"]+)['\"]")
JS_REQUIRE_RE = re.compile(r"require\(\s*['\"]([^'\"]+)['\"]\s*\)")


def _analyze_js_ts_file(rel: str, raw_bytes: bytes, parser: tree_sitter.Parser) -> dict:
    tree = parser.parse(raw_bytes)
    imports: list[str] = []
    endpoints: list[dict] = []
    tests: list[dict] = []
    symbol_count = 0

    symbol_types = {"function_declaration", "class_declaration", "method_definition", "arrow_function"}
    stack = [tree.root_node]
    while stack:
        cur = stack.pop()
        if cur.type in symbol_types:
            symbol_count += 1
        elif cur.type == "import_statement":
            for child in cur.children:
                if child.type == "string":
                    val = raw_bytes[child.start_byte : child.end_byte].decode("utf-8", errors="replace").strip("'\"")
                    if val:
                        imports.append(val)
        elif cur.type == "call_expression":
            snippet = raw_bytes[cur.start_byte : cur.end_byte].decode("utf-8", errors="replace")
            req_match = JS_REQUIRE_RE.search(snippet)
            if req_match:
                imports.append(req_match.group(1))
            route_match = JS_ROUTE_RE.match(snippet)
            if route_match:
                endpoints.append(
                    {
                        "method": route_match.group(1).upper(),
                        "path": route_match.group(2),
                        "handler": "anonymous",
                        "file_path": rel,
                        "line_number": cur.start_point[0] + 1,
                        "framework": "Express/Fastify",
                    }
                )
            test_match = JS_TEST_RE.match(snippet)
            if test_match and (".test." in rel or ".spec." in rel or "/tests/" in f"/{rel}" or "/__tests__/" in f"/{rel}"):
                tests.append(
                    {
                        "file_path": rel,
                        "framework": "Jest/Vitest",
                        "test_name": test_match.group(1),
                        "line_number": cur.start_point[0] + 1,
                        "kind": "case",
                    }
                )
        stack.extend(cur.children)

    return {
        "imports": imports,
        "endpoints": endpoints,
        "tests": tests,
        "symbol_count": symbol_count,
    }
