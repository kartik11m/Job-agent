#!/usr/bin/env python3
"""
scripts/export_openapi.py
─────────────────────────
Dump the FastAPI OpenAPI schema to a JSON file so openapi-typescript
(or any OpenAPI client generator) can generate a fully-typed client.

Usage:
  # From repo root
  python scripts/export_openapi.py               # → openapi.json
  python scripts/export_openapi.py --out ./schema.json
  python scripts/export_openapi.py --pretty       # indent=2 (default)
  python scripts/export_openapi.py --compact      # no indentation

The script does NOT need a running server — it imports the FastAPI app
directly and reads app.openapi() synchronously.
"""

import argparse
import json
import sys
from pathlib import Path

# ── make sure the api package is importable ───────────────────────────────────
API_DIR = Path(__file__).parent.parent / "apps" / "api"
sys.path.insert(0, str(API_DIR))

# Minimal env stubs so the app doesn't crash on import without real services
import os
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://stub:stub@localhost/stub")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("S3_ENDPOINT_URL", "http://localhost:9000")
os.environ.setdefault("S3_ACCESS_KEY", "stub")
os.environ.setdefault("S3_SECRET_KEY", "stub")
os.environ.setdefault("S3_BUCKET", "job-agent")


def build_schema(indent: int | None) -> str:
    # Import here so env stubs are set first
    from app.main import app  # type: ignore[import]

    schema = app.openapi()
    return json.dumps(schema, indent=indent, ensure_ascii=False)


def main() -> None:
    parser = argparse.ArgumentParser(description="Export FastAPI OpenAPI schema")
    parser.add_argument(
        "--out",
        default="openapi.json",
        help="Output file path (default: openapi.json at repo root)",
    )
    parser.add_argument(
        "--compact",
        action="store_true",
        help="Produce compact JSON (no indentation)",
    )
    args = parser.parse_args()

    indent = None if args.compact else 2
    schema_json = build_schema(indent)

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(schema_json, encoding="utf-8")

    # Count paths
    import json as _json
    schema = _json.loads(schema_json)
    path_count = len(schema.get("paths", {}))
    comp_count = len(schema.get("components", {}).get("schemas", {}))
    print(f"✅  OpenAPI schema exported → {out_path}")
    print(f"    {path_count} paths · {comp_count} component schemas")
    print(f"    API version: {schema.get('info', {}).get('version', 'unknown')}")


if __name__ == "__main__":
    main()
