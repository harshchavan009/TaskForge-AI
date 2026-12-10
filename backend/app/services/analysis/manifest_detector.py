import json
import re
import tomllib
from pathlib import Path

FRAMEWORK_PACKAGES = {
    "fastapi": "FastAPI",
    "flask": "Flask",
    "django": "Django",
    "sqlalchemy": "SQLAlchemy",
    "alembic": "Alembic",
    "pydantic": "Pydantic",
    "langgraph": "LangGraph",
    "langchain": "LangChain",
    "pytest": "Pytest",
    "unittest": "unittest",
    "react": "React",
    "vite": "Vite",
    "next": "Next.js",
    "express": "Express",
    "fastify": "Fastify",
    "tailwindcss": "Tailwind CSS",
    "vitest": "Vitest",
    "jest": "Jest",
    "@tanstack/react-query": "TanStack Query",
}

TEST_PACKAGES = {"pytest", "unittest", "vitest", "jest", "mocha", "playwright", "cypress"}

REQ_LINE_RE = re.compile(r"^\s*([A-Za-z0-9_.\-]+)(?:\[[^\]]+\])?\s*([<>=!~].+)?$")


def inspect_manifests(root: Path) -> tuple[list[dict], list[str], list[str], dict[str, str]]:
    """Extract dependencies, frameworks, test frameworks, and runnable commands from manifests."""
    dependencies: list[dict] = []
    frameworks: set[str] = set()
    test_frameworks: set[str] = set()
    detected_commands: dict[str, str] = {}

    _parse_pyproject(root / "pyproject.toml", dependencies, frameworks, test_frameworks, detected_commands)
    _parse_requirements_txt(root / "requirements.txt", dependencies, frameworks, test_frameworks, detected_commands)
    _parse_package_json(root / "package.json", dependencies, frameworks, test_frameworks, detected_commands)

    # Also check nested backend/ or frontend/ common monorepo layouts
    for sub in ("backend", "frontend", "server", "client", "api", "web"):
        subdir = root / sub
        if subdir.is_dir():
            _parse_pyproject(
                subdir / "pyproject.toml", dependencies, frameworks, test_frameworks, detected_commands, prefix=sub
            )
            _parse_requirements_txt(
                subdir / "requirements.txt", dependencies, frameworks, test_frameworks, detected_commands, prefix=sub
            )
            _parse_package_json(
                subdir / "package.json", dependencies, frameworks, test_frameworks, detected_commands, prefix=sub
            )

    if (root / "pytest.ini").exists() or (root / "conftest.py").exists():
        test_frameworks.add("Pytest")
        detected_commands.setdefault("test", "pytest")

    return (
        dependencies,
        sorted(frameworks),
        sorted(test_frameworks),
        detected_commands,
    )


def _record_dep(
    name: str,
    spec: str,
    source: str,
    group: str,
    dependencies: list[dict],
    frameworks: set[str],
    test_frameworks: set[str],
) -> None:
    cleaned = name.strip()
    if not cleaned:
        return
    key = cleaned.lower()
    dependencies.append(
        {
            "name": cleaned,
            "version_spec": spec.strip() or "*",
            "source": source,
            "group": group,
        }
    )
    if key in FRAMEWORK_PACKAGES:
        frameworks.add(FRAMEWORK_PACKAGES[key])
    if key in TEST_PACKAGES:
        test_frameworks.add(FRAMEWORK_PACKAGES.get(key, cleaned))


def _parse_req_spec(raw: str, source: str, group: str, dependencies, frameworks, test_frameworks) -> None:
    stripped = raw.split("#", 1)[0].strip()
    if not stripped or stripped.startswith(("-", "git+", "http://", "https://")):
        return
    base = stripped.split(";", 1)[0].strip()
    match = REQ_LINE_RE.match(base)
    if match:
        _record_dep(
            match.group(1),
            match.group(2) or "*",
            source,
            group,
            dependencies,
            frameworks,
            test_frameworks,
        )


def _parse_pyproject(
    path: Path,
    dependencies: list[dict],
    frameworks: set[str],
    test_frameworks: set[str],
    detected_commands: dict[str, str],
    prefix: str = "",
) -> None:
    if not path.is_file():
        return
    source = f"{prefix}/pyproject.toml" if prefix else "pyproject.toml"
    try:
        data = tomllib.loads(path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError):
        return

    project = data.get("project") or {}
    for dep in project.get("dependencies") or []:
        if isinstance(dep, str):
            _parse_req_spec(dep, source, "runtime", dependencies, frameworks, test_frameworks)

    opt_deps = project.get("optional-dependencies") or {}
    if isinstance(opt_deps, dict):
        for group_name, deps in opt_deps.items():
            if isinstance(deps, list):
                for dep in deps:
                    if isinstance(dep, str):
                        _parse_req_spec(dep, source, str(group_name), dependencies, frameworks, test_frameworks)

    tool = data.get("tool") or {}
    if "pytest" in tool:
        test_frameworks.add("Pytest")
        cmd = f"cd {prefix} && pytest" if prefix else "pytest"
        detected_commands.setdefault("test", cmd)
    if "ruff" in tool:
        cmd = f"cd {prefix} && ruff check ." if prefix else "ruff check ."
        detected_commands.setdefault("lint", cmd)


def _parse_requirements_txt(
    path: Path,
    dependencies: list[dict],
    frameworks: set[str],
    test_frameworks: set[str],
    detected_commands: dict[str, str],
    prefix: str = "",
) -> None:
    if not path.is_file():
        return
    source = f"{prefix}/requirements.txt" if prefix else "requirements.txt"
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for line in lines:
        _parse_req_spec(line, source, "runtime", dependencies, frameworks, test_frameworks)
    detected_commands.setdefault("install", f"pip install -r {source}")


def _parse_package_json(
    path: Path,
    dependencies: list[dict],
    frameworks: set[str],
    test_frameworks: set[str],
    detected_commands: dict[str, str],
    prefix: str = "",
) -> None:
    if not path.is_file():
        return
    source = f"{prefix}/package.json" if prefix else "package.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return

    for group_key, group_label in (("dependencies", "runtime"), ("devDependencies", "dev")):
        section = data.get(group_key) or {}
        if isinstance(section, dict):
            for name, ver in section.items():
                _record_dep(str(name), str(ver), source, group_label, dependencies, frameworks, test_frameworks)

    scripts = data.get("scripts") or {}
    if isinstance(scripts, dict):
        for script_name in ("test", "build", "lint"):
            if script_name in scripts:
                cmd = f"cd {prefix} && npm run {script_name}" if prefix else f"npm run {script_name}"
                key = f"{prefix}_{script_name}" if prefix else script_name
                detected_commands.setdefault(key, cmd)
