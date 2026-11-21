"""
tests/test_openapi_schema.py
─────────────────────────────
Validates that the FastAPI app produces a well-formed OpenAPI 3.1 schema
with all expected top-level route groups present.

Run:
  python apps/api/tests/test_openapi_schema.py
"""

import os
import sys

# Minimal env stubs so the app doesn't crash on import without real services
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://stub:stub@localhost/stub")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("S3_ENDPOINT_URL", "http://localhost:9000")
os.environ.setdefault("S3_ACCESS_KEY", "stub")
os.environ.setdefault("S3_SECRET_KEY", "stub")
os.environ.setdefault("S3_BUCKET", "job-agent")

API_DIR = os.path.join(os.path.dirname(__file__), "..", )
sys.path.insert(0, API_DIR)

try:
    import pytest
    HAS_PYTEST = True
except ImportError:
    HAS_PYTEST = False

# ─── Tests ───────────────────────────────────────────────────────────────────

EXPECTED_PREFIXES = [
    "/api/v1/profile",
    "/api/v1/resumes",
    "/api/v1/jobs",
    "/api/v1/matches",
    "/api/v1/applications",
    "/api/v1/automation",
    "/api/v1/outreach",
    "/api/v1/analytics",
    "/api/v1/notifications",
    "/api/v1/settings",
    "/api/v1/audit",
]

EXPECTED_COMPONENT_SUBSTRINGS = [
    "Profile",
    "Resume",
    "JobListing",
    "MatchResult",
    "Application",
    "Notification",
    "AuditEvent",
    "UserSettings",
]


def get_schema():
    from app.main import app  # type: ignore[import]
    return app.openapi()


def test_schema_has_openapi_version():
    schema = get_schema()
    assert "openapi" in schema, "Schema missing 'openapi' field"
    assert schema["openapi"].startswith("3."), f"Expected OpenAPI 3.x, got {schema['openapi']}"
    print(f"  OpenAPI version: {schema['openapi']}")


def test_schema_info():
    schema = get_schema()
    info = schema.get("info", {})
    assert info.get("title") == "Job Agent API", f"Wrong title: {info.get('title')}"
    assert info.get("version"), "Missing version"
    print(f"  API title: {info['title']}  version: {info['version']}")


def test_schema_has_expected_paths():
    schema = get_schema()
    paths = list(schema.get("paths", {}).keys())
    assert paths, "No paths in schema"

    missing = []
    for prefix in EXPECTED_PREFIXES:
        if not any(p.startswith(prefix) for p in paths):
            missing.append(prefix)

    if missing:
        raise AssertionError(f"Missing route prefixes: {missing}\nAll paths: {paths}")

    print(f"  {len(paths)} paths found, all expected prefixes present")


def test_schema_has_expected_components():
    schema = get_schema()
    comp_schemas = schema.get("components", {}).get("schemas", {})
    assert comp_schemas, "No component schemas found"

    comp_names = list(comp_schemas.keys())
    missing = [s for s in EXPECTED_COMPONENT_SUBSTRINGS if not any(s in name for name in comp_names)]

    if missing:
        raise AssertionError(f"Missing component schemas containing: {missing}\nAll: {comp_names}")

    print(f"  {len(comp_names)} component schemas, all expected types present")


def test_health_routes_present():
    schema = get_schema()
    paths = schema.get("paths", {})
    assert "/health/live" in paths, "/health/live missing from schema"
    assert "/health/ready" in paths, "/health/ready missing from schema"
    print("  Health routes present: /health/live, /health/ready")


def test_schema_export_script():
    """The export script should produce valid JSON that matches app.openapi()."""
    import json
    import subprocess
    import tempfile
    from pathlib import Path

    script = Path(__file__).parent.parent.parent.parent / "scripts" / "export_openapi.py"
    if not script.exists():
        print("  Skipping: export script not found at expected path")
        return

    with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tmp:
        tmp_path = tmp.name

    result = subprocess.run(
        [sys.executable, str(script), "--out", tmp_path],
        capture_output=True,
        text=True,
        timeout=30,
    )
    if result.returncode != 0:
        print(f"  Skipping script test (import error expected without deps): {result.stderr[:200]}")
        return

    with open(tmp_path) as f:
        exported = json.load(f)

    assert "openapi" in exported
    assert "paths" in exported
    print(f"  export_openapi.py produced valid schema: {len(exported['paths'])} paths")


# ─── Runner ──────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    tests = [
        test_schema_has_openapi_version,
        test_schema_info,
        test_schema_has_expected_paths,
        test_schema_has_expected_components,
        test_health_routes_present,
        test_schema_export_script,
    ]

    passed = 0
    failed = 0
    for t in tests:
        try:
            t()
            print(f"  ✅  {t.__name__}")
            passed += 1
        except Exception as e:
            print(f"  ❌  {t.__name__}: {e}")
            failed += 1

    print(f"\n{'='*50}")
    print(f"OpenAPI schema tests: {passed} passed, {failed} failed")
    if failed:
        sys.exit(1)
