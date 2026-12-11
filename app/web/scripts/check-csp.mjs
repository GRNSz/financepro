// Falha se o index.html de produção tiver script inline ou handler inline: a CSP (script-src 'self') os bloqueia.
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'dist/web/browser/index.html';
const html = readFileSync(file, 'utf8');
const problems = [];
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if (!/\bsrc\s*=/.test(m[1])) problems.push(`script inline: ${m[0].slice(0, 80)}…`);
}
for (const m of html.matchAll(/\son(load|click|error)\s*=/gi)) problems.push(`handler inline: on${m[1]}`);
if (/data-beasties-media|media="print"/.test(html)) problems.push('CSS crítico inline (depende de script inline para carregar)');

if (problems.length) {
  console.error(`CSP: ${file} não é compatível com script-src 'self':\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('CSP ok: nenhum script/handler inline em', file);
