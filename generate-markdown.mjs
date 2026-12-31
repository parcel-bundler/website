// Generates versions of the docs that are easy for AI agents to read, and the files crawlers use to
// find pages. Runs after `parcel build`.
//
//   dist/<section>/<page>.md   Each docs page as plain markdown, e.g. /languages/css.md for
//                              /languages/css/. Custom elements like <code-tabs> are converted
//                              to plain markdown.
//   dist/llms.txt              An index of the pages, in the order of the site's navigation.
//   dist/sitemap.xml           The URL of every HTML page, including the blog.
//   dist/robots.txt            Allows all crawlers, and links to the sitemap.
//
// It also adds a <link rel="alternate" type="text/markdown"> to each page's HTML. The routes in
// vercel.json serve the markdown at the page's own URL for requests with `Accept: text/markdown`.
// Every page in the sitemap gets a <link rel="canonical"> with the same URL.
//
// Usage: node generate-markdown.mjs [dist-dir]
import fs from 'fs';
import path from 'path';

const ROOT = import.meta.dirname;
const SRC = path.join(ROOT, 'src');
const DIST = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'));

// Links are absolute so they work when a page is read out of context. parceljs.org still serves the
// Parcel 2 docs, so change this once it serves these ones.
const SITE_URL = (process.env.SITE_URL ?? 'https://v3.parceljs.org').replace(
  /\/$/,
  '',
);
const V2_URL = 'https://parceljs.org';

const LANGUAGES = {
  javascript: 'JavaScript',
  js: 'JavaScript',
  rust: 'Rust',
  go: 'Go',
  swift: 'Swift',
};

let warnings = 0;
function warn(message) {
  warnings++;
  console.warn(`warning: ${message}`);
}

const unescape = s =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

const stripTags = s => s.replace(/<\/?[a-z][^>]*>/gi, '');

const getAttributes = s =>
  Object.fromEntries(
    [...s.matchAll(/([\w:-]+)="([^"]*)"/g)].map(m => [m[1], unescape(m[2])]),
  );

/** Wraps text in backticks, using more of them if it contains some already. */
function inlineCode(s) {
  let longest = Math.max(0, ...(s.match(/`+/g) ?? []).map(m => m.length));
  if (longest === 0) return `\`${s}\``;
  let ticks = '`'.repeat(longest + 1);
  return `${ticks} ${s} ${ticks}`;
}

// ---------------------------
// NAVIGATION
// ---------------------------

/** The sections of the site's navigation, and the docs pages in each. */
function getSections() {
  let nav = fs.readFileSync(path.join(SRC, '_includes/nav.html'), 'utf8');
  return nav
    .split(/(?=<h3\b)/)
    .slice(1)
    .map(section => ({
      title: stripTags(section.match(/<h3[^>]*>(.*?)<\/h3>/s)[1]).trim(),
      pages: [...section.matchAll(/href="\.\.\/([^"]+)\.md"/g)].map(m => m[1]),
    }))
    .filter(section => section.pages.length > 0);
}

const sections = getSections();
const pages = new Set(sections.flatMap(section => section.pages));

/** Rewrites a link to a source file to its public URL, preferring markdown when there is one. */
function resolveLink(href, file) {
  if (/^([a-z][a-z0-9+.-]*:|#)/i.test(href)) return href;

  let [, pathname, suffix] = href.match(/^([^?#]*)(.*)$/s);
  if (pathname.startsWith('/')) return SITE_URL + href;

  let resolved = path.resolve(path.dirname(file), pathname);
  if (!fs.existsSync(resolved)) {
    warn(`${path.relative(ROOT, file)}: could not resolve link to ${href}`);
    return href;
  }

  // Matches the namer rules in .parcelrc.
  let page = path.relative(SRC, resolved).split(path.sep).join('/');
  if (page.endsWith('.md') && pages.has(page.slice(0, -3))) {
    return `${SITE_URL}/${page}${suffix}`;
  }
  page = page
    .replace(/^home\/index\.html$/, '')
    .replace(/^blog\/([^/]+)\/[^/]+\.md$/, 'blog/$1/')
    .replace(/\/index\.html$/, '/')
    .replace(/\.(md|html)$/, '/');
  return `${SITE_URL}/${page}${suffix}`;
}

// ---------------------------
// PAGES
// ---------------------------

/** The markdown version of the API docs a page includes, written by generate-api-docs. */
function readApi(file) {
  return fs
    .readFileSync(file, 'utf8')
    .replace(/^<!--.*?-->\s*/s, '')
    .replace(
      /(\]\()([^)\s]+)/g,
      (m, start, href) => start + resolveLink(href, file),
    )
    .trim();
}

function toMarkdown(page) {
  let file = path.join(SRC, `${page}.md`);
  let source = fs.readFileSync(file, 'utf8');
  let metaDescription = getAttributes(
    source.match(
      /^(?:\s*<meta\b[^>]*>)*?\s*(<meta name="description"[^>]*>)/,
    )?.[1] ?? '',
  ).content;

  // Replace code with placeholders, so nothing below changes markup in examples.
  let code = [];
  let protect = (text, language) => `\0${code.push({text, language}) - 1}\0`;
  let restore = s => s.replace(/\0(\d+)\0/g, (m, i) => code[i].text);
  let codeTokens =
    /^([ \t]*)(`{3,})([^\n`]*)\n(.*?)^\1\2[ \t]*$|<!--.*?-->|(?<!`)(`+)(?!`)(.+?)(?<!`)\5(?!`)/gms;
  let md = source.replace(codeTokens, (match, indent, fence, info, body) => {
    if (match.startsWith('<!--')) return '';
    if (fence == null) return protect(match);
    // Drop the lines to highlight, e.g. ```js/3-5.
    info = info.trim().replace(/\/[\d,\s-]*$/, '');
    let text = `${indent}${fence}${info}\n${body}${indent}${fence}`;
    return indent + protect(text.slice(indent.length), info.split(/\s/)[0]);
  });

  md = md
    .replace(/<(meta|link)\b[^>]*>\s*/g, '')
    .replace(/<(style|script|svg|video)\b.*?<\/\1>/gs, '')
    .replace(/<a [^>]*class="npm\b.*?<\/a>\n*/gs, '')
    .replace(
      /^[ \t]*<h([1-6])[^>]*>(.*?)<\/h\1>/gms,
      (m, level, text) => `${'#'.repeat(level)} ${stripTags(text).trim()}\n`,
    )
    .replace(
      /<p class="summary">\s*(.*?)\s*<\/p>/gs,
      (m, text) => `\n${stripTags(text)}\n`,
    )
    .replace(
      /[ \t]*<parcel:include src="([^"]+)"><\/parcel:include>/g,
      (m, src) => {
        let included = path.resolve(path.dirname(file), src);
        if (path.dirname(included) === path.join(ROOT, 'api')) {
          return protect(readApi(included.replace(/\.html$/, '.md')));
        }
        if (!src.endsWith('.svg')) warn(`${page}.md: unknown include ${src}`);
        return '';
      },
    );

  // The tabs are replaced by labels, so there's no language to choose.
  md = md.replace(
    /Choose a language above any example to switch[^.\n]*\./g,
    'Examples and API names are given for each language.',
  );
  md = md.replace(/<code-tabs>(.*?)<\/code-tabs>/gs, (m, content) =>
    content.replace(/\0(\d+)\0/g, (placeholder, i) => {
      let label = LANGUAGES[code[i].language];
      if (!label)
        warn(
          `${page}.md: unknown language in <code-tabs>: ${code[i].language}`,
        );
      return `${label ?? code[i].language}:\n\n${placeholder}`;
    }),
  );
  md = md.replace(
    /<api-name\b((?:[^>"]|"[^"]*")*)>\s*<\/api-name>/g,
    (m, attributes) => {
      // Group languages which share a name, e.g. `a` (JavaScript, Go) / `b` (Rust).
      let names = new Map();
      // Names may contain backticks, e.g. a tagged template, which were replaced above.
      for (let [language, name] of Object.entries(
        getAttributes(restore(attributes)),
      )) {
        names.set(name, [...(names.get(name) ?? []), LANGUAGES[language]]);
      }
      if (names.size === 1) return protect(inlineCode([...names.keys()][0]));
      return [...names]
        .map(([name, l]) => `${protect(inlineCode(name))} (${l.join(', ')})`)
        .join(' / ');
    },
  );

  let label = (attributes, note = '') => {
    let {name} = getAttributes(attributes);
    if (!name) return note ? `${note}:\n` : '';
    return `${protect(inlineCode(name))}${note && ` (${note.toLowerCase()})`}:\n`;
  };
  md = md.replace(/<code-migration>(.*?)<\/code-migration>/gs, (m, content) => {
    let count = content.match(/<code-file\b/g)?.length ?? 0;
    let i = 0;
    return content.replace(/<code-file\b([^>]*)>/g, (m, attributes) =>
      label(attributes, count > 1 && i++ === 0 ? 'Before' : 'After'),
    );
  });
  md = md.replace(/<code-file\b([^>]*)>/g, (m, attributes) =>
    label(attributes),
  );

  md = md
    .replace(
      /<\/?(code-file|code-sample|p-note|p-warning|p-error|div|section|header|figure|figcaption|span)\b[^>]*>/g,
      '',
    )
    .replace(/<\/section\s*$/, '')
    .replace(/<img\b([^>]*)>/g, (m, attributes) => {
      let {alt} = getAttributes(attributes);
      return alt ? `(Image: ${alt})` : '';
    })
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (m, alt) =>
      alt ? `(Image: ${alt})` : '',
    )
    .replace(
      /<a\b([^>]*)>(.*?)<\/a>/gs,
      (m, attributes, text) => `[${text}](${getAttributes(attributes).href})`,
    )
    .replace(
      /(\]\()([^)<\s]+)/g,
      (m, start, href) => start + resolveLink(href, file),
    )
    .replace(
      /^(\[[^\]]+\]:\s*)(\S+)/gm,
      (m, start, href) => start + resolveLink(href, file),
    );

  // Autolinks, and line breaks in tables, are fine to leave as is.
  let leftover = md.match(/<(?!https?:|br\b)\/?[a-z][\w:-]*(?=[\s>/])[^>]*>/i);
  if (leftover) warn(`${page}.md: HTML was not converted: ${leftover[0]}`);

  let title = md.match(/^# (.+)$/m)?.[1].trim();
  if (!title) throw new Error(`${page}.md has no title`);
  let body = md.slice(md.indexOf(`# ${title}`) + title.length + 2);

  // Without a description, use the first sentence, skipping code and those that introduce it.
  let description =
    metaDescription ??
    body
      .split(/\n\s*\n/)
      .map(p => p.trim())
      .filter(p => /^[\w[*`\0]/.test(p) && !/^\0\d+\0$/.test(p))
      .map(p => firstSentence(restore(p)))
      .find(s => !s.endsWith(':'));

  title = restore(title);
  body = restore(
    body.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n'),
  ).trim();
  let markdown =
    `# ${title}\n\n` +
    `> Parcel 3 documentation. Web page: ${SITE_URL}/${page}/. Index of all pages: ${SITE_URL}/llms.txt\n\n` +
    `${body}\n`;
  return {title, description, markdown};
}

function firstSentence(s) {
  s = s
    .replace(/\[([^\]]*)\]\((?:<[^>]*>|[^)]*)\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.match(/^.*?[^.](?<!\b(?:e\.g|i\.e|etc|vs))\.(?=\s|$)/)?.[0] ?? s;
}

// ---------------------------
// OUTPUT
// ---------------------------

/** Adds a tag to the <head> of an HTML file in dist. */
function addToHead(file, tag) {
  let html = fs.readFileSync(path.join(DIST, file), 'utf8');
  if (html.includes(tag)) return;
  // <head> tags are omitted in minified pages, so add it after the charset, which always exists.
  let result = html.replace(/<meta charset=[^>]*>/i, charset => charset + tag);
  if (result === html) throw new Error(`Could not add ${tag} to ${file}`);
  fs.writeFileSync(path.join(DIST, file), result);
}

let index = `# Parcel

> Parcel is a zero configuration build tool for the web. These are the docs for Parcel 3, which is currently in alpha.

Parcel 3 differs from Parcel 2 in its configuration and plugin API. Check the version of \`parcel\` in the project's package.json before using these docs. For Parcel 2, see ${V2_URL}/docs/. To upgrade, see ${SITE_URL}/migration/parcel-2.md.
`;

for (let section of sections) {
  index += `\n## ${section.title}\n\n`;
  for (let page of section.pages) {
    let {title, description, markdown} = toMarkdown(page);
    fs.writeFileSync(path.join(DIST, `${page}.md`), markdown);
    addToHead(
      `${page}/index.html`,
      `<link rel="alternate" type="text/markdown" href="/${page}.md">`,
    );
    index += `- [${title}](${SITE_URL}/${page}.md)${description ? `: ${description}` : ''}\n`;
  }
}
fs.writeFileSync(path.join(DIST, 'llms.txt'), index);

// Every page is an index.html, except for the 404 page. Redirects (e.g. /blog/) are left out.
let urls = fs
  .globSync('**/index.html', {cwd: DIST})
  .filter(file => {
    let html = fs.readFileSync(path.join(DIST, file), 'utf8');
    return !/<meta http-equiv="?refresh\b/i.test(html);
  })
  .map(file => {
    // Pages are also served without the trailing slash, and with index.html.
    let page = file
      .split(path.sep)
      .join('/')
      .replace(/index\.html$/, '');
    let url = `${SITE_URL}/${page}`;
    addToHead(file, `<link rel="canonical" href="${url}">`);
    return url;
  })
  .sort();
fs.writeFileSync(
  path.join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url><loc>${url}</loc></url>`).join('\n')}
</urlset>
`,
);
fs.writeFileSync(
  path.join(DIST, 'robots.txt'),
  `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`,
);

// Pages missing from the navigation would be silently left out.
for (let file of fs.globSync('*/*.md', {cwd: SRC})) {
  let page = file.slice(0, -3).split(path.sep).join('/');
  let isRedirect = () =>
    /^\s*<meta http-equiv="refresh"/.test(
      fs.readFileSync(path.join(SRC, file), 'utf8'),
    );
  if (!pages.has(page) && !isRedirect())
    warn(`${file} is not in nav.html, so it has no markdown version`);
}

// The sections are listed in vercel.json, so a new one must be added there too.
let {routes} = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'),
);
for (let page of pages) {
  let url = `/${page}/`;
  let route = routes.find(r => r.has && new RegExp(r.src).test(url));
  let dest = route && url.replace(new RegExp(route.src), route.dest);
  if (dest !== `/${page}.md`)
    warn(`vercel.json does not serve ${page}.md for Accept: text/markdown`);
}

console.log(
  `Generated markdown for ${pages.size} pages, with ${warnings} warnings`,
);
