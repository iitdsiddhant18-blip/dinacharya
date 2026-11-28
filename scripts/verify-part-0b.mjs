import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const sourcePlanPath = 'C:\\Users\\Siddh\\Downloads\\DINACHARYA_PROJECT_PLAN.md';
const results = [];

function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || 'ok' });
  } catch (err) {
    results.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
  }
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function gitCheckIgnore(target) {
  try {
    execFileSync('git', ['check-ignore', '-q', target], { cwd: root, stdio: 'pipe' });
    return true;
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err && err.status === 1) {
      return false;
    }
    throw err;
  }
}

// 1. Happy path: plan file exists in root and is byte-identical to Downloads source
check('plan_file_byte_identical', () => {
  const dest = path.join(root, 'DINACHARYA_PROJECT_PLAN.md');
  if (!fs.existsSync(dest)) throw new Error('DINACHARYA_PROJECT_PLAN.md missing from repo root');
  if (!fs.existsSync(sourcePlanPath)) throw new Error(`Source file missing at ${sourcePlanPath}`);
  const srcHash = sha256(sourcePlanPath);
  const destHash = sha256(dest);
  if (srcHash !== destHash) {
    throw new Error(`SHA-256 mismatch: source=${srcHash} dest=${destHash}`);
  }
  return `sha256=${destHash.slice(0, 12)}...`;
});

// 2. Happy path: DESIGN_SYSTEM.md contains required tokens & native scroll rule
check('design_system_tokens_present', () => {
  const filePath = path.join(root, 'DESIGN_SYSTEM.md');
  if (!fs.existsSync(filePath)) throw new Error('DESIGN_SYSTEM.md missing');
  const content = fs.readFileSync(filePath, 'utf8');
  const required = ['#ECE9DD', '#596152', '#74B49B', '#FF5D22', '48dp x 48dp', '@shopify/flash-list', 'Do NOT install or use `lenis`'];
  const missing = required.filter((token) => !content.includes(token));
  if (missing.length > 0) throw new Error(`Missing tokens: ${missing.join(', ')}`);
  return `${required.length}/${required.length} required tokens verified`;
});

// 3. Happy path: AGENTS.md locks src/app/ and points to both docs
check('agents_md_locks_router_and_docs', () => {
  const filePath = path.join(root, 'AGENTS.md');
  if (!fs.existsSync(filePath)) throw new Error('AGENTS.md missing');
  const content = fs.readFileSync(filePath, 'utf8');
  const required = ['src/app/', 'DINACHARYA_PROJECT_PLAN.md', 'DESIGN_SYSTEM.md', 'NEVER create a root `app/`'];
  const missing = required.filter((token) => !content.includes(token));
  if (missing.length > 0) throw new Error(`Missing rules: ${missing.join(', ')}`);
  return 'all agent rules present';
});

// 4. Positive + Negative router guardrail: src/app/ intact AND no root app/ folder
check('router_root_guardrail_src_app_only', () => {
  const layoutPath = path.join(root, 'src', 'app', '_layout.tsx');
  const indexPath = path.join(root, 'src', 'app', 'index.tsx');
  const forbiddenRootApp = path.join(root, 'app');
  if (!fs.existsSync(layoutPath)) throw new Error('src/app/_layout.tsx missing');
  if (!fs.existsSync(indexPath)) throw new Error('src/app/index.tsx missing');
  if (fs.existsSync(forbiddenRootApp)) throw new Error('Forbidden root app/ directory exists');
  return 'src/app intact; root app/ absent';
});

// 5. Protected First Build Gate config untouched
check('android_package_id_intact', () => {
  const appJsonPath = path.join(root, 'app.json');
  const parsed = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  const pkg = parsed?.expo?.android?.package;
  if (pkg !== 'com.siddharya314.dinacharya') {
    throw new Error(`Expected com.siddharya314.dinacharya, got ${pkg}`);
  }
  return pkg;
});

// 6. Both directions of .gitignore enforcement (blocks secrets, allows plan file)
check('gitignore_blocks_secrets_and_allows_plan', () => {
  const mustIgnore = ['synthetic-test.keystore', 'synthetic-test.jks', '.env', '.env.local'];
  for (const file of mustIgnore) {
    if (!gitCheckIgnore(file)) {
      throw new Error(`.gitignore FAILED to block sensitive file: ${file}`);
    }
  }
  if (gitCheckIgnore('DINACHARYA_PROJECT_PLAN.md')) {
    throw new Error('.gitignore erroneously ignores DINACHARYA_PROJECT_PLAN.md');
  }
  return 'blocks keystore/jks/.env; tracks plan md';
});

// 7. Negative check: no secrets currently tracked in git index
check('no_secrets_tracked_in_git', () => {
  const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  const bad = tracked.filter((f) => /\.(keystore|jks)$/i.test(f) || /(^|\/)\.env(\.|$)/i.test(f));
  if (bad.length > 0) throw new Error(`Sensitive files tracked in git: ${bad.join(', ')}`);
  return `${tracked.length} tracked files scanned, 0 secrets`;
});

let passed = 0;
for (const r of results) {
  const tag = r.ok ? '[PASS]' : '[FAIL]';
  if (r.ok) passed++;
  console.log(`${tag} ${r.name} — ${r.detail}`);
}
console.log(`SUMMARY: ${passed}/${results.length} checks passed`);

if (passed !== results.length) {
  process.exit(1);
}
