// 並列開発のルール違反を機械的に検出する。
//   node scripts/check-harness.mjs <claude|antigravity|codex>
// 1) 担当外・凍結ファイルを変更していないか  2) import の境界
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, posix } from 'node:path';

const OWNERSHIP = {
  claude: ['src/core/', 'src/data/'],
  antigravity: ['src/ui/', 'src/art/', 'src/audio/', 'public/', 'index.html'],
  codex: ['tests/', '.github/workflows/'],
};

const FROZEN = ['src/core/types.ts', 'src/main.ts'];

// src の各ディレクトリから import してよい場所。ここに無い src 内の import は違反
const ALLOWED_IMPORTS = {
  'src/core/': ['src/core/', 'src/data/'],
  'src/data/': ['src/data/', 'src/core/types'],
  // 開発用ページだけは音の実装を直接つないでよい（本番ビルドには入らない）
  'src/ui/dev/': ['src/ui/', 'src/art/', 'src/audio/', 'src/data/', 'src/core/types'],
  'src/ui/': ['src/ui/', 'src/art/', 'src/art3d/', 'src/data/', 'src/core/types'],
  'src/art3d/': ['src/art3d/', 'src/data/', 'src/core/types'],
  'src/art/': ['src/art/', 'src/data/', 'src/core/types'],
  'src/audio/': ['src/audio/', 'src/data/', 'src/core/types'],
};

const matches = (path, rule) =>
  rule.endsWith('/') ? path.startsWith(rule) : path === rule || path === `${rule}.ts`;

const agent = process.argv[2];
if (!Object.hasOwn(OWNERSHIP, agent ?? '')) {
  console.error('使い方: node scripts/check-harness.mjs <claude|antigravity|codex>');
  process.exit(2);
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const list = (out) => out.split('\0').filter(Boolean);
const problems = [];

// 1) main との分岐点からの差分（未コミットを含む）＋未追跡ファイル
const base = git('merge-base', 'main', 'HEAD').trim();
const changed = new Set([
  ...list(git('diff', '--name-only', '--no-renames', '-z', base)),
  ...list(git('ls-files', '--others', '--exclude-standard', '-z')),
]);
for (const file of changed) {
  if (FROZEN.includes(file)) problems.push(`凍結ファイルの変更: ${file}`);
  else if (!OWNERSHIP[agent].some((rule) => matches(file, rule))) {
    problems.push(`担当外の変更: ${file}`);
  }
}

// 2) import 境界
const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.[^'"]+)['"]/g;
for (const entry of readdirSync('src', { recursive: true })) {
  const file = `src/${entry.replaceAll('\\', '/')}`;
  const rule = Object.entries(ALLOWED_IMPORTS).find(([dir]) => file.startsWith(dir));
  if (!rule || !file.endsWith('.ts')) continue;
  for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT_RE)) {
    const target = posix.join(dirname(file), spec);
    if (!rule[1].some((allowed) => matches(target, allowed))) {
      problems.push(`禁止された import: ${file} → ${spec}`);
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`harness OK (${agent}, 変更 ${changed.size} ファイル)`);
