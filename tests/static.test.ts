import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const files = ['index.html', ...['src','public'].flatMap(dir =>
  readdirSync(dir, { recursive:true, withFileTypes:true })
    .filter(f => f.isFile()).map(f => f.parentPath + '/' + f.name))];
const sources = files.filter(path => /\.(?:[cm]?[jt]sx?|html|css|svg|json|webmanifest)$/i.test(path));
const read = (path: string) => readFileSync(path, 'utf8');

it('音声ファイルを同梱しない', () => {
  // 音声ファイルは、文字とせりふの声（src/audio/clips）だけ
  expect(files.filter(path => /\.(mp3|m4a|ogg|wav)$/i.test(path) && !/audio\/clips\/[a-z_-]+\.m4a$/.test(path))).toEqual([]);
});

it('アセットの参照は相対パス', () => {
  for (const path of sources) {
    expect(read(path), path).not.toMatch(/(?:\b(?:src|href|poster|start_url|scope|action)["']?\s*[:=]\s*|url\(\s*|(?:fetch|new URL)\(\s*)["'`]?\/|["'`]\/[^"'\s`]*\.\w+(?=["'`?#])/i);
  }
});

it('共有ストレージを全消去しない', () => {
  for (const path of sources) {
    expect(read(path), path).not.toMatch(/\blocalStorage\s*\??\.?\s*(?:clear\b|\[\s*['"]clear['"]\s*\])/);
  }
});

it('core に DOM・時計・タイマー・非注入乱数を持ち込まない', () => {
  for (const path of sources.filter(p => p.startsWith('src/core/'))) {
    const code = read(path).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    // 型契約の HTMLElement は許容する。
    expect(code, path).not.toMatch(/\b(?:window|document|navigator|Date|performance|setTimeout|setInterval|clearTimeout|clearInterval|requestAnimationFrame|cancelAnimationFrame|DOMParser|MutationObserver|Image)\b|\bMath\s*(?:\.\s*random\b|\[\s*['"]random['"]\s*\])/);
  }
});
