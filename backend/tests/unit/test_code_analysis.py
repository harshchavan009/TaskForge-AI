from pathlib import Path

from app.services.analysis.code_inspector import analyze_source_files, build_file_tree
from app.services.analysis.manifest_detector import inspect_manifests


def test_manifest_and_code_analysis(tmp_path: Path) -> None:
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nname = "demo"\ndependencies = ["fastapi>=0.115.0", "pydantic>=2.0"]\n'
        '[tool.pytest.ini_options]\ntestpaths = ["tests"]\n',
        encoding="utf-8",
    )
    (tmp_path / "package.json").write_text(
        '{"dependencies": {"react": "^18.3.0"}, "devDependencies": {"vitest": "^2.0.0"}, "scripts": {"test": "vitest run", "build": "vite build"}}',
        encoding="utf-8",
    )
    (tmp_path / "src").mkdir()
    (tmp_path / "src" / "__init__.py").write_text("", encoding="utf-8")
    (tmp_path / "src" / "math_utils.py").write_text(
        "def square(x: int) -> int:\n    return x * x\n",
        encoding="utf-8",
    )
    (tmp_path / "src" / "routes.py").write_text(
        "from fastapi import APIRouter\n"
        "from src.math_utils import square\n"
        "router = APIRouter(prefix='/items')\n"
        "@router.get('/{item_id}')\n"
        "def get_item(item_id: int):\n"
        "    return {'val': square(item_id)}\n",
        encoding="utf-8",
    )
    (tmp_path / "src" / "client.ts").write_text(
        "import { helper } from './helper';\nexport function run() { return helper(); }\n",
        encoding="utf-8",
    )
    (tmp_path / "src" / "helper.ts").write_text(
        "export function helper() { return 42; }\n",
        encoding="utf-8",
    )
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests" / "test_routes.py").write_text(
        "from src.math_utils import square\n"
        "def test_square():\n"
        "    assert square(3) == 9\n",
        encoding="utf-8",
    )
    (tmp_path / "tests" / "client.test.ts").write_text(
        "describe('client', () => { it('runs cleanly', () => {}); });\n",
        encoding="utf-8",
    )

    deps, frameworks, test_frameworks, commands = inspect_manifests(tmp_path)
    dep_names = {d["name"] for d in deps}
    assert {"fastapi", "pydantic", "react", "vitest"} <= dep_names
    assert "FastAPI" in frameworks
    assert "React" in frameworks
    assert "Pytest" in test_frameworks
    assert "Vitest" in test_frameworks
    assert commands["test"] == "pytest"
    assert commands["build"] == "npm run build"

    tree = build_file_tree(tmp_path)
    assert any(node["name"] == "src" and node["type"] == "dir" for node in tree)

    graph, endpoints, tests, langs = analyze_source_files(tmp_path)
    assert langs["Python"] == 4
    assert langs["TypeScript"] == 3

    internal_edges = [e for e in graph["edges"] if e["is_internal"]]
    assert any(e["source"] == "src/routes.py" and e["target"] == "src/math_utils.py" for e in internal_edges)
    assert any(e["source"] == "src/client.ts" and e["target"] == "src/helper.ts" for e in internal_edges)

    assert len(endpoints) == 1
    assert endpoints[0]["method"] == "GET"
    assert endpoints[0]["path"] == "/items/{item_id}"
    assert endpoints[0]["handler"] == "get_item"

    test_names = {t["test_name"] for t in tests}
    assert "test_square" in test_names
    assert "runs cleanly" in test_names
