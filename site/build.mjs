// Builds the public legal pages from src/<lang>/<doc>.md into dist/.
//   dist/privacy/  dist/terms/        Bulgarian (default)
//   dist/en/privacy/  dist/en/terms/  English
// While a page still holds a placeholder such as [EMAIL] or [ИМЕЙЛ], it shows
// a "draft" banner, so an unfinished text is never mistaken for the real one.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');

const LANGS = {
  bg: { prefix: '', name: 'Български', draft: 'Проект: текстът още не е в сила и предстои юридически преглед.' },
  en: { prefix: 'en/', name: 'English', draft: 'Draft: this text is not in effect yet and is pending legal review.' },
};
const DOCS = ['privacy', 'terms'];
const NAV = {
  bg: { privacy: 'Поверителност', terms: 'Условия' },
  en: { privacy: 'Privacy', terms: 'Terms' },
};
// Square-bracket placeholders left for the operator to fill in, e.g. [ОПЕРАТОР], [N].
const PLACEHOLDER = /\\?\[(?:[A-ZА-Я][A-ZА-Я ]*|N)\\?\]/u;

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function page({ lang, doc, title, body, draft }) {
  const up = (LANGS[lang].prefix ? '../' : '') + '../';
  const nav = DOCS.map(
    (d) => `<a href="${up}${LANGS[lang].prefix}${d}/"${d === doc ? ' aria-current="page"' : ''}>${NAV[lang][d]}</a>`,
  ).join('');
  const other = lang === 'bg' ? 'en' : 'bg';
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="stylesheet" href="${up}style.css">
</head>
<body>
<header>
<a class="brand" href="${up}${LANGS[lang].prefix}">Местни</a>
<nav>${nav}<a href="${up}${LANGS[other].prefix}${doc}/" hreflang="${other}" lang="${other}">${LANGS[other].name}</a></nav>
</header>
<main>
${draft ? `<p class="draft">${LANGS[lang].draft}</p>\n` : ''}${body}
</main>
</body>
</html>
`;
}

function index(lang) {
  const up = LANGS[lang].prefix ? '../' : '';
  const links = DOCS.map((d) => `<li><a href="${d}/">${NAV[lang][d]}</a></li>`).join('');
  const other = lang === 'bg' ? 'en' : 'bg';
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Местни</title>
<link rel="stylesheet" href="${up}style.css">
</head>
<body>
<main>
<h1>Местни</h1>
<ul>${links}</ul>
<p><a href="${up}${LANGS[other].prefix}" hreflang="${other}" lang="${other}">${LANGS[other].name}</a></p>
</main>
</body>
</html>
`;
}

await rm(dist, { recursive: true, force: true });
for (const lang of Object.keys(LANGS)) {
  const base = join(dist, LANGS[lang].prefix);
  for (const doc of DOCS) {
    const md = await readFile(join(root, 'src', lang, `${doc}.md`), 'utf8');
    const title = md.match(/^# (.+)$/m)?.[1] ?? 'Местни';
    const html = page({ lang, doc, title, body: marked.parse(md), draft: PLACEHOLDER.test(md) });
    await mkdir(join(base, doc), { recursive: true });
    await writeFile(join(base, doc, 'index.html'), html);
  }
  await writeFile(join(base, 'index.html'), index(lang));
}
await writeFile(join(dist, 'style.css'), await readFile(join(root, 'style.css')));
console.log('Built', dist);
