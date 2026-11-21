#!/usr/bin/env node
/**
 * scripts/gen-api.mjs
 * ───────────────────
 * Fetches the live OpenAPI schema from the running API server and
 * regenerates apps/web/lib/api-client/schema.d.ts using openapi-typescript.
 *
 * Usage (from repo root):
 *   node scripts/gen-api.mjs
 *   # OR after adding to package.json:
 *   pnpm --filter @job-agent/web run gen:api
 *
 * Requirements:
 *   - API server must be running: docker compose up api
 *   - openapi-typescript must be installed: pnpm add -D openapi-typescript
 *
 * When openapi-typescript is not installed this script falls back to printing
 * the schema URL for manual download.
 */

import { execSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'apps', 'web', 'lib', 'api-client');
const SCHEMA_OUT = path.join(OUT_DIR, 'schema.d.ts');
const JSON_OUT = path.join(ROOT, 'openapi.json');
const API_URL = process.env.API_URL ?? 'http://localhost:8000';

async function fetchSchema() {
  console.log(`📡  Fetching OpenAPI schema from ${API_URL}/openapi.json …`);
  const res = await fetch(`${API_URL}/openapi.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  return res.json();
}

function runPython() {
  console.log('🐍  Falling back to Python schema export (no live server needed) …');
  execSync(`python scripts/export_openapi.py --out "${JSON_OUT}"`, {
    cwd: ROOT,
    stdio: 'inherit',
  });
  return JSON.parse(readFileSync(JSON_OUT, 'utf-8'));
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });

  let schema;
  try {
    schema = await fetchSchema();
    writeFileSync(JSON_OUT, JSON.stringify(schema, null, 2), 'utf-8');
    console.log(`✅  Schema written → ${path.relative(ROOT, JSON_OUT)}`);
  } catch (err) {
    console.warn(`⚠️   Could not reach API server: ${err.message}`);
    schema = runPython();
  }

  // Try openapi-typescript
  const otsBin = path.join(ROOT, 'apps', 'web', 'node_modules', '.bin', 'openapi-typescript');
  if (existsSync(otsBin)) {
    console.log('⚙️   Running openapi-typescript …');
    execSync(`"${otsBin}" "${JSON_OUT}" -o "${SCHEMA_OUT}"`, {
      cwd: ROOT,
      stdio: 'inherit',
    });
    console.log(`✅  TypeScript types written → ${path.relative(ROOT, SCHEMA_OUT)}`);
  } else {
    console.log('ℹ️   openapi-typescript not installed — skipping schema.d.ts generation.');
    console.log('    Install it: pnpm add -D openapi-typescript');
    console.log(`    Then re-run: node scripts/gen-api.mjs`);
  }

  const paths = Object.keys(schema.paths ?? {});
  const schemas = Object.keys(schema.components?.schemas ?? {});
  console.log(`\n📊  ${paths.length} API paths · ${schemas.length} schemas`);
  console.log(`    API version: ${schema.info?.version ?? 'unknown'}`);
}

main().catch((e) => { console.error('❌ ', e.message); process.exit(1); });
