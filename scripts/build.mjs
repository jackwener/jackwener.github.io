import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const CONTENT_DIR = path.join(ROOT, "content");
const WRITING_DIR = path.join(CONTENT_DIR, "writing");
const DIST_DIR = path.join(ROOT, "dist");

const profile = JSON.parse(
  fs.readFileSync(path.join(CONTENT_DIR, "profile.json"), "utf8"),
);
const SITE = profile.siteUrl.replace(/\/+$/, "");
const P = profile.person;

function esc(s = "") {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function writeOut(relPath, content) {
  const full = path.join(DIST_DIR, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

function parseFrontmatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) throw new Error("Missing frontmatter");
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    meta[key] = key === "tags" ? val.split(",").map((t) => t.trim()).filter(Boolean) : val;
  }
  return { meta, body: m[2].trim() };
}

function inlineMd(text) {
  let s = esc(text);
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/\[([^\]]+)\]\((\/[^)]+)\)/g, '<a href="$2">$1</a>');
  return s;
}

function renderMarkdown(md) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      out.push(`<pre><code${lang ? ` class="lang-${esc(lang)}"` : ""}>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }

    // Headings
    const hm = line.match(/^(#{2,4})\s+(.+)$/);
    if (hm) {
      const lvl = hm[1].length;
      const text = hm[2].trim();
      const id = text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .trim()
        .replace(/\s+/g, "-");
      out.push(`<h${lvl} id="${esc(id)}">${inlineMd(text)}</h${lvl}>`);
      i++;
      continue;
    }

    // Markdown table
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = (r) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      out.push(
        `<div class="table-wrap"><table><thead><tr>${headers
          .map((h) => `<th>${inlineMd(h)}</th>`)
          .join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inlineMd(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ""));
        i++;
      }
      out.push(`<ul>${items.map((it) => `<li>${inlineMd(it)}</li>`).join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ""));
        i++;
      }
      out.push(`<ol>${items.map((it) => `<li>${inlineMd(it)}</li>`).join("")}</ol>`);
      continue;
    }

    // Paragraph
    const pBuf = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{2,4}\s+|[-*]\s+|\d+\.\s+|```)/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|/.test(lines[i + 1]))
    ) {
      pBuf.push(lines[i]);
      i++;
    }
    out.push(`<p>${inlineMd(pBuf.join(" "))}</p>`);
  }

  return out.join("\n");
}

function loadEssays() {
  const files = fs
    .readdirSync(WRITING_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();
  const essays = files.map((file) => {
    const raw = fs.readFileSync(path.join(WRITING_DIR, file), "utf8");
    const { meta, body } = parseFrontmatter(raw);
    return {
      ...meta,
      body,
      html: renderMarkdown(body),
      url: `${SITE}/writing/${meta.slug}/`,
      mdUrl: `${SITE}/writing/${meta.slug}.md`,
    };
  });
  essays.sort((a, b) => (a.date < b.date ? 1 : -1));
  return essays;
}

function personNode(lang = "en") {
  return {
    "@type": "Person",
    "@id": `${SITE}/#person`,
    name: P.name,
    identifier: P.handle,
    alternateName: P.alternateNames,
    url: SITE,
    image: P.avatar,
    email: `mailto:${P.email}`,
    jobTitle: lang === "zh" ? P.headline.zh : P.headline.en,
    description: lang === "zh" ? P.oneLiner.zh : P.oneLiner.en,
    homeLocation: {
      "@type": "Place",
      name: lang === "zh" ? P.location.zh : P.location.en,
    },
    knowsAbout: P.knowsAbout,
    memberOf: profile.apacheCredentials.map((c) => ({
      "@type": "Organization",
      name: c.project,
      url: c.url,
    })),
    sameAs: P.sameAs,
  };
}

function websiteNode() {
  return {
    "@type": "WebSite",
    "@id": `${SITE}/#website`,
    url: SITE,
    name: "jakevin (卡比卡比 / jackwener)",
    alternateName: ["jakevin.ai", "卡比卡比", "jackwener"],
    inLanguage: ["en", "zh-Hans"],
    publisher: { "@id": `${SITE}/#person` },
  };
}

function questions(lang) {
  const zh = lang === "zh";
  const home = zh ? `${SITE}/zh/` : `${SITE}/`;
  const opencli = profile.projects.find(p => p.name === "OpenCLI");
  const sources = {
    identity: [["GitHub @jackwener", P.links.github], [zh ? "个人简介" : "Biography", `${SITE}/about/`]],
    opencli: [["OpenCLI", opencli.url], ["GitHub", opencli.repo]],
    "apache-roles": [[zh ? "Apache Maka 孵化提案" : "Apache Maka proposal", profile.sources.apache]],
    "log-recovery": [[zh ? "阅读原文" : "Read the essay", `${SITE}/writing/log-first-agent-runtime/`]],
    contact: [
      ["Passionfroot", P.links.collaboration],
      [zh ? "个人简介与邮箱" : "Public bio and email", `${SITE}/bio.md`],
    ],
  };
  return profile.faq.map(({ id, q, a }) => ({
    id, q: q[lang], a: (a ?? P.oneLiner)[lang], url: `${home}#${id}`, links: sources[id],
  }));
}

function faqNode(items) {
  return {
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      "@id": item.url,
      url: item.url,
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

function breadcrumbNode(crumbs) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: c.name,
      item: c.url,
    })),
  };
}

const STYLES_CSS = `:root {
  --bg: #fafaf9;
  --surface: #ffffff;
  --surface-subtle: #f4f4f2;
  --text: #111111;
  --text-muted: #555555;
  --text-faint: #787878;
  --border: #e6e6e3;
  --border-strong: #d4d4cf;
  --accent: #0f172a;
  --link: #0b57d0;
  --code-bg: #f1f1ee;
  --pill-bg: #efefeb;
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #0b0c0e;
    --surface: #121418;
    --surface-subtle: #181b20;
    --text: #ededeb;
    --text-muted: #a3a7b0;
    --text-faint: #777c86;
    --border: #232730;
    --border-strong: #323744;
    --accent: #f8fafc;
    --link: #7ab3ff;
    --code-bg: #171a21;
    --pill-bg: #1a1e26;
    --shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  }
}
:root[data-theme="dark"] {
  --bg: #0b0c0e;
  --surface: #121418;
  --surface-subtle: #181b20;
  --text: #ededeb;
  --text-muted: #a3a7b0;
  --text-faint: #777c86;
  --border: #232730;
  --border-strong: #323744;
  --accent: #f8fafc;
  --link: #7ab3ff;
  --code-bg: #171a21;
  --pill-bg: #1a1e26;
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  font-size: 16px;
  line-height: 1.7;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--link); text-decoration: none; }
a:hover { text-decoration: underline; text-underline-offset: 3px; }
code, pre {
  font-family: ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace;
}
code {
  font-size: 0.88em;
  background: var(--code-bg);
  padding: 0.14em 0.4em;
  border-radius: 5px;
}
pre {
  background: var(--code-bg);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 16px;
  overflow-x: auto;
  font-size: 13.5px;
  line-height: 1.6;
}
pre code { background: none; padding: 0; }
.wrap {
  max-width: 820px;
  margin: 0 auto;
  padding: 0 20px;
}
.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border);
}
.site-header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 58px;
}
.brand {
  font-weight: 650;
  color: var(--text);
  letter-spacing: -0.02em;
  font-size: 15px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.brand:hover { text-decoration: none; }
.brand-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--text);
  display: inline-block;
}
.nav {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 14px;
}
.nav a { color: var(--text-muted); }
.nav a:hover, .nav a[aria-current="page"] { color: var(--text); }
.theme-btn {
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-muted);
  border-radius: 7px;
  padding: 4px 9px;
  font-size: 12.5px;
  cursor: pointer;
}
.theme-btn:hover { border-color: var(--border-strong); color: var(--text); }
main { padding: 44px 0 64px; }
.hero {
  display: grid;
  grid-template-columns: 76px 1fr;
  gap: 20px;
  align-items: start;
  margin-bottom: 36px;
}
.avatar {
  width: 76px;
  height: 76px;
  border-radius: 18px;
  border: 1px solid var(--border);
  object-fit: cover;
  display: block;
}
.hero h1 {
  margin: 0 0 6px;
  font-size: 30px;
  line-height: 1.2;
  letter-spacing: -0.03em;
}
.hero-sub {
  margin: 0 0 12px;
  color: var(--text-muted);
  font-size: 15.5px;
}
.hero-def {
  margin: 0 0 16px;
  font-size: 15.5px;
  color: var(--text);
}
.pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}
.pill {
  font-size: 12.5px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--pill-bg);
  color: var(--text-muted);
  border: 1px solid var(--border);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 14px;
  font-size: 14px;
  align-items: center;
}
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 13px;
  border-radius: 8px;
  background: var(--accent);
  color: var(--bg);
  font-weight: 550;
  font-size: 13.5px;
}
.btn-primary:hover { text-decoration: none; opacity: 0.9; }
section { margin-top: 44px; }
section h2 {
  font-size: 18px;
  letter-spacing: -0.02em;
  margin: 0 0 14px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}
.grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px 18px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.card-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  letter-spacing: -0.015em;
}
.card-title a { color: var(--text); }
.card-meta { font-size: 12.5px; color: var(--text-faint); }
.card-desc { margin: 0; font-size: 14.5px; color: var(--text-muted); line-height: 1.6; }
.card-links { margin-top: auto; padding-top: 4px; display: flex; gap: 12px; font-size: 13px; }
.list { display: flex; flex-direction: column; gap: 12px; }
.list-row {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 16px;
}
.list-row-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  flex-wrap: wrap;
}
.list-row-title { font-weight: 600; color: var(--text); font-size: 15.5px; }
.list-row-date { font-size: 12.5px; color: var(--text-faint); font-variant-numeric: tabular-nums; }
.list-row-summary { margin: 6px 0 0; font-size: 14.5px; color: var(--text-muted); }
.list-row-foot { margin-top: 8px; display: flex; gap: 10px; flex-wrap: wrap; font-size: 12.5px; color: var(--text-faint); }
.faq-item {
  scroll-margin-top: 5rem;
  overflow-wrap: anywhere;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  padding: 14px 16px;
}
.faq-item h3 { margin: 0 0 6px; font-size: 15.5px; letter-spacing: -0.01em; }
.faq-item p { margin: 0; font-size: 14.5px; color: var(--text-muted); }
.note-box {
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 16px;
  font-size: 14px;
  color: var(--text-muted);
}
.article-header { margin-bottom: 28px; }
.article-header h1 { font-size: 28px; line-height: 1.28; letter-spacing: -0.025em; margin: 10px 0 8px; }
.article-sub { font-size: 16px; color: var(--text-muted); margin: 0 0 14px; }
.article-meta { display: flex; flex-wrap: wrap; gap: 10px 14px; font-size: 13px; color: var(--text-faint); }
.prose h2 { margin-top: 32px; font-size: 20px; border-bottom: 1px solid var(--border); padding-bottom: 6px; }
.prose h3 { margin-top: 24px; font-size: 17px; }
.prose p, .prose li { font-size: 15.5px; }
.prose ul, .prose ol { padding-left: 22px; }
.table-wrap { overflow-x: auto; margin: 16px 0; }
table { width: 100%; border-collapse: collapse; font-size: 14px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
th { background: var(--surface-subtle); font-weight: 600; }
tr:last-child td { border-bottom: none; }
.site-footer {
  border-top: 1px solid var(--border);
  padding: 28px 0 44px;
  font-size: 13px;
  color: var(--text-faint);
}
.footer-links { display: flex; flex-wrap: wrap; gap: 10px 14px; margin-bottom: 10px; }
.footer-links a { color: var(--text-muted); }
@media (max-width: 680px) {
  .hero { grid-template-columns: 1fr; gap: 14px; }
  .avatar { width: 64px; height: 64px; }
  .hero h1 { font-size: 25px; }
  .grid-2 { grid-template-columns: 1fr; }
}
`;

function layout({
  lang = "en",
  title,
  description,
  canonical,
  altEn,
  altZh,
  activeNav = "",
  mdAlternate = "",
  jsonLd = [],
  bodyHtml,
}) {
  const isZh = lang === "zh";
  const htmlLang = isZh ? "zh-Hans" : "en";
  const navItems = isZh
    ? [
        { href: "/zh/", label: "首页", key: "home" },
        { href: "/about/", label: "关于", key: "about" },
        { href: "/writing/", label: "文章", key: "writing" },
        { href: "/", label: "EN", key: "lang" },
      ]
    : [
        { href: "/", label: "Home", key: "home" },
        { href: "/about/", label: "About", key: "about" },
        { href: "/writing/", label: "Writing", key: "writing" },
        { href: "/zh/", label: "中文", key: "lang" },
      ];

  const ldScript = jsonLd.length
    ? `<script type="application/ld+json">\n${JSON.stringify(
        { "@context": "https://schema.org", "@graph": jsonLd },
        null,
        2,
      )}\n</script>`
    : "";

  return `<!doctype html>
<html lang="${htmlLang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="author" content="jakevin (卡比卡比 / jackwener)">
  <meta name="robots" content="${jsonLd.length ? "index, follow, max-snippet:-1, max-image-preview:large" : "noindex, follow"}">
  <link rel="canonical" href="${esc(canonical)}">
  ${altEn ? `<link rel="alternate" hreflang="en" href="${esc(altEn)}">` : ""}
  ${altZh ? `<link rel="alternate" hreflang="zh-Hans" href="${esc(altZh)}">` : ""}
  ${altEn ? `<link rel="alternate" hreflang="x-default" href="${esc(altEn)}">` : ""}
  <link rel="alternate" type="application/atom+xml" title="jakevin Writing" href="${SITE}/feed.xml">
  ${mdAlternate ? `<link rel="alternate" type="text/markdown" href="${esc(mdAlternate)}">` : ""}
  <meta property="og:type" content="${activeNav === "article" ? "article" : activeNav === "writing" ? "website" : "profile"}">
  <meta property="og:site_name" content="jakevin (卡比卡比 / jackwener)">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(P.avatar)}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:site" content="@jakevin">
  <meta name="twitter:creator" content="@jakevin">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${esc(P.avatar)}">
  <link rel="stylesheet" href="/styles.css">
  ${ldScript}
</head>
<body>
  <header class="site-header">
    <div class="wrap site-header-inner">
      <a class="brand" href="${isZh ? "/zh/" : "/"}"><span class="brand-dot" aria-hidden="true"></span>jakevin.ai</a>
      <nav class="nav" aria-label="Primary">
        ${navItems
          .map(
            (n) =>
              `<a href="${n.href}"${activeNav === n.key ? ' aria-current="page"' : ""}>${esc(n.label)}</a>`,
          )
          .join("\n        ")}
        <a href="/llms.txt">llms.txt</a>
        <button class="theme-btn" id="theme-toggle" type="button" aria-label="Toggle color theme">Theme</button>
      </nav>
    </div>
  </header>
  <main class="wrap">
    ${bodyHtml}
  </main>
  <footer class="site-footer">
    <div class="wrap">
      <div class="footer-links">
        <a href="${P.links.github}" target="_blank" rel="noopener noreferrer">GitHub (@jackwener)</a>
        <a href="${P.links.x}" target="_blank" rel="noopener noreferrer">X (@jakevin)</a>
        <a href="${P.links.collaboration}" target="_blank" rel="noopener noreferrer">${isZh ? "赞助与合作" : "Collaborate"}</a>
        <a href="${P.links.telegram}" target="_blank" rel="noopener noreferrer">Telegram</a>
        <a href="/bio.md">bio.md</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/llms-full.txt">llms-full.txt</a>
        <a href="/feed.xml">Atom</a>
        <a href="/sitemap.xml">Sitemap</a>
      </div>
      <p style="margin:0 0 6px;">${esc(isZh ? P.disambiguation.zh : P.disambiguation.en)}</p>
      <p style="margin:0;">© 2026 jakevin (${esc(P.zhName)} / ${esc(P.handle)}) · ${esc(isZh ? P.location.zh : P.location.en)} · Updated ${esc(profile.updatedAt)}</p>
    </div>
  </footer>
  <script>
    (function(){
      var root = document.documentElement;
      var saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
      var btn = document.getElementById('theme-toggle');
      if (btn) btn.addEventListener('click', function(){
        var cur = root.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        var next = cur === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', next);
        localStorage.setItem('theme', next);
      });
    })();
  </script>
</body>
</html>`;
}

function renderHome(lang, essays) {
  const isZh = lang === "zh";
  const heroTitle = isZh ? `${P.zhName} · ${P.name}` : `${P.name} (${P.zhName})`;
  const heroSub = isZh
    ? `${P.headline.zh} · GitHub @${P.handle} · X ${P.xHandle} · ${P.location.zh}`
    : `${P.headline.en} · GitHub @${P.handle} · X ${P.xHandle} · ${P.location.en}`;

  const projectsHtml = profile.projects
    .map(
      (pr) => `
      <article class="card">
        <div class="card-head">
          <h3 class="card-title"><a href="${esc(pr.url)}" target="_blank" rel="noopener noreferrer">${esc(pr.name)}</a></h3>
          <span class="card-meta">${esc(isZh ? pr.role.zh : pr.role.en)}</span>
        </div>
        <div class="card-meta">${esc(pr.metrics)}</div>
        <p class="card-desc">${esc(isZh ? pr.highlights.zh : pr.highlights.en)}</p>
        <div class="card-links">
          <a href="${esc(pr.url)}" target="_blank" rel="noopener noreferrer">${isZh ? "主页" : "Website"} ↗</a>
          ${pr.repo !== pr.url ? `<a href="${esc(pr.repo)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>` : ""}
        </div>
      </article>`,
    )
    .join("\n");

  const apacheRows = profile.apacheCredentials
    .map(
      (c) => `<tr>
        <td><strong><a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.project)}</a></strong></td>
        <td>${esc(isZh ? c.roleZh : c.role)}</td>
        <td>${esc(isZh ? c.summary.zh : c.summary.en)}</td>
      </tr>`,
    )
    .join("\n");

  const essaysHtml = essays
    .map(
      (e) => `
      <article class="list-row">
        <div class="list-row-top">
          <a class="list-row-title" href="/writing/${esc(e.slug)}/">${esc(isZh ? e.titleZh : e.title)}</a>
          <span class="list-row-date">${esc(e.date)}</span>
        </div>
        <p class="list-row-summary">${esc(isZh ? e.summaryZh : e.summary)}</p>
        <div class="list-row-foot">
          <span>${e.tags.slice(0, 4).map(esc).join(" · ")}</span>
          <a href="/writing/${esc(e.slug)}.md">Markdown</a>
        </div>
      </article>`,
    )
    .join("\n");

  const podcastsHtml = profile.podcasts
    .map(
      (pod) => `
      <article class="list-row">
        <div class="list-row-top">
          <a class="list-row-title" href="${esc(pod.url)}" target="_blank" rel="noopener noreferrer">${esc(isZh ? pod.title : pod.titleEn)} ↗</a>
          <span class="list-row-date">${esc(pod.date)} · ${esc(pod.platform)}</span>
        </div>
        <p class="list-row-summary">${esc(isZh ? pod.summary.zh : pod.summary.en)}</p>
      </article>`,
    )
    .join("\n");

  const faqItems = questions(lang);
  const faqHtml = faqItems
    .map(
      (f) => `
      <div class="faq-item" id="${esc(f.id)}">
        <h3><a href="#${esc(f.id)}">${esc(f.q)}</a></h3>
        <p>${esc(f.a)}</p>
        <div class="list-row-foot">
          ${f.links.map(([label, href]) => `<a href="${esc(href)}">${esc(label)}</a>`).join(" ")}
        </div>
      </div>`,
    )
    .join("\n");

  const bodyHtml = `
    <section class="hero" style="margin-top:0;">
      <img class="avatar" src="${esc(P.avatar)}" alt="${esc(heroTitle)}" width="76" height="76">
      <div>
        <h1>${esc(heroTitle)}</h1>
        <p class="hero-sub">${esc(heroSub)}</p>
        <p class="hero-def">${esc(isZh ? P.oneLiner.zh : P.oneLiner.en)}</p>
        <div class="pills">
          <span class="pill">Apache Arrow / DataFusion / Doris PMC</span>
          <span class="pill">OpenCLI</span>
          <span class="pill">Apache Maka (Incubating)</span>
          <span class="pill">Kaze AI Browser</span>
        </div>
        <div class="actions">
          <a class="btn-primary" href="${P.links.github}" target="_blank" rel="noopener noreferrer">GitHub @jackwener</a>
          <a href="${P.links.x}" target="_blank" rel="noopener noreferrer">X (@jakevin) ↗</a>
          <a href="${P.links.collaboration}" target="_blank" rel="noopener noreferrer">${isZh ? "赞助与合作" : "Collaborate"} ↗</a>
          <a href="${P.links.email}">${esc(P.email)}</a>
          <a href="#faq">${isZh ? "常见问题" : "FAQ"}</a>
          <a href="/bio.md">${isZh ? "个人简介 (bio.md)" : "Bio (Markdown)"}</a>
        </div>
      </div>
    </section>

    <section id="projects">
      <h2>${isZh ? "代表项目" : "Selected Projects"}</h2>
      <div class="grid-2">${projectsHtml}</div>
    </section>

    <section id="apache">
      <h2>${isZh ? "Apache 开源社区身份" : "Apache Software Foundation"}</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${isZh ? "项目" : "Project"}</th>
              <th>${isZh ? "角色" : "Role"}</th>
              <th>${isZh ? "领域" : "Focus"}</th>
            </tr>
          </thead>
          <tbody>${apacheRows}</tbody>
        </table>
      </div>
    </section>

    <section id="writing">
      <h2>${isZh ? "技术文章与方法论" : "Writing & Engineering Notes"}</h2>
      <div class="list">${essaysHtml}</div>
    </section>

    <section id="podcasts">
      <h2>${isZh ? "播客与访谈" : "Podcasts & Interviews"}</h2>
      <div class="list">${podcastsHtml}</div>
    </section>

    <section id="faq">
      <h2>${isZh ? "常见问题" : "FAQ"}</h2>
      <div class="list">${faqHtml}</div>
    </section>
  `;

  const canonical = isZh ? `${SITE}/zh/` : `${SITE}/`;
  return layout({
    lang,
    title: isZh
      ? "卡比卡比 (jakevin / jackwener) — AI 系统工程师 · Apache PMC · OpenCLI 作者"
      : "jakevin (卡比卡比 / jackwener) — AI Systems Engineer, Apache PMC & OpenCLI Creator",
    description: isZh ? P.oneLiner.zh : P.oneLiner.en,
    canonical,
    altEn: `${SITE}/`,
    altZh: `${SITE}/zh/`,
    activeNav: "home",
    mdAlternate: `${canonical}index.md`,
    jsonLd: [
      websiteNode(),
      personNode(lang),
      {
        "@type": "ProfilePage",
        "@id": `${canonical}#profilepage`,
        url: canonical,
        name: heroTitle,
        dateModified: profile.updatedAt,
        inLanguage: isZh ? "zh-Hans" : "en",
        mainEntity: { "@id": `${SITE}/#person` },
      },
      faqNode(faqItems),
    ],
    bodyHtml,
  });
}

function renderAbout() {
  const careerRows = profile.career
    .map(
      (c) => `<tr>
        <td><strong>${esc(c.org)}</strong></td>
        <td>${esc(c.role.en)}<br><span class="card-meta">${esc(c.role.zh)}</span></td>
        <td>${esc(c.detail.en)}<br><span class="card-meta">${esc(c.detail.zh)}</span></td>
      </tr>`,
    )
    .join("\n");

  const bodyHtml = `
    <div class="article-header">
      <div class="article-meta"><a href="/">Home</a> / <span>About</span></div>
      <h1>About jakevin (卡比卡比 / jackwener)</h1>
      <p class="article-sub">${esc(P.headline.en)} · ${esc(P.headline.zh)}</p>
    </div>

    <div class="note-box">${esc(P.disambiguation.en)}<br>${esc(P.disambiguation.zh)}</div>

    <section>
      <h2>Biography</h2>
      <p>${esc(P.mediumBio.en)}</p>
      <p>${esc(P.mediumBio.zh)}</p>
    </section>

    <section>
      <h2>Identity & Official Links</h2>
      <div class="table-wrap">
        <table>
          <tbody>
            <tr><th>Primary Name</th><td>jakevin</td></tr>
            <tr><th>Chinese Community Name</th><td>卡比卡比</td></tr>
            <tr><th>GitHub Handle</th><td><a href="${P.links.github}" target="_blank" rel="noopener noreferrer">@jackwener</a></td></tr>
            <tr><th>X (Twitter)</th><td><a href="${P.links.x}" target="_blank" rel="noopener noreferrer">@jakevin</a> (formerly @jakevin7)</td></tr>
            <tr><th>Apache Identity</th><td><a href="${esc(profile.sources.apache)}">Jie Wen (<code>jackwener</code>)</a> — PMC member and committer for Apache Arrow, DataFusion and Doris. Initial committer for Apache Maka (Incubating).</td></tr>
            <tr><th>Location</th><td>Hangzhou, China (中国·杭州)</td></tr>
            <tr><th>Sponsorships & Collaboration</th><td><a href="${P.links.collaboration}" target="_blank" rel="noopener noreferrer">passionfroot.me/jakevin</a> · <a href="${P.links.email}">${esc(P.email)}</a> · Telegram <a href="${P.links.telegram}" target="_blank" rel="noopener noreferrer">@kabi_tech</a></td></tr>
            <tr><th>Tech Stack</th><td>${P.techStack.map((t) => `<code>${esc(t)}</code>`).join(" ")}</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section>
      <h2>Engineering Background</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Organization</th><th>Role</th><th>Focus</th></tr></thead>
          <tbody>${careerRows}</tbody>
        </table>
      </div>
    </section>

    <section>
      <h2>Press & Citation Kit (Copy-Ready)</h2>
      <p class="card-meta">Canonical machine-readable markdown version: <a href="/bio.md">/bio.md</a></p>
      <pre><code>[EN Short]
${esc(P.shortBio.en)}

[ZH Short]
${esc(P.shortBio.zh)}</code></pre>
    </section>
  `;

  return layout({
    lang: "en",
    title: "About jakevin (卡比卡比 / jackwener) — Bio, Apache PMC & Career",
    description: P.shortBio.en,
    canonical: `${SITE}/about/`,
    activeNav: "about",
    mdAlternate: `${SITE}/bio.md`,
    jsonLd: [
      websiteNode(),
      personNode("en"),
      {
        "@type": "AboutPage",
        "@id": `${SITE}/about/#page`,
        url: `${SITE}/about/`,
        name: "About jakevin (卡比卡比 / jackwener)",
        mainEntity: { "@id": `${SITE}/#person` },
      },
      breadcrumbNode([
        { name: "Home", url: `${SITE}/` },
        { name: "About", url: `${SITE}/about/` },
      ]),
    ],
    bodyHtml,
  });
}

function renderWritingIndex(essays) {
  const listHtml = essays
    .map(
      (e) => `
      <article class="list-row">
        <div class="list-row-top">
          <a class="list-row-title" href="/writing/${esc(e.slug)}/">${esc(e.title)}</a>
          <span class="list-row-date">${esc(e.date)}</span>
        </div>
        <div class="card-meta" style="margin-top:4px;">${esc(e.titleZh)}</div>
        <p class="list-row-summary">${esc(e.summary)}</p>
        <div class="list-row-foot">
          <span>${e.tags.map(esc).join(" · ")}</span>
          <a href="/writing/${esc(e.slug)}.md">Raw Markdown</a>
        </div>
      </article>`,
    )
    .join("\n");

  const bodyHtml = `
    <div class="article-header">
      <div class="article-meta"><a href="/">Home</a> / <span>Writing</span></div>
      <h1>Writing & Engineering Notes</h1>
      <p class="article-sub">Bilingual essays by jakevin (卡比卡比 / jackwener) on AI agent runtimes, production infra, adversarial review, and AI-native web interfaces. Every article is available as clean HTML and raw <code>.md</code>.</p>
    </div>
    <div class="list">${listHtml}</div>
  `;

  return layout({
    lang: "en",
    title: "Writing — jakevin (卡比卡比 / jackwener)",
    description: "Technical essays on log-first agent runtimes, AI infra, adversarial review for coding agents, and AI-native browser automation by jakevin.",
    canonical: `${SITE}/writing/`,
    activeNav: "writing",
    mdAlternate: `${SITE}/writing/index.md`,
    jsonLd: [
      websiteNode(),
      personNode("en"),
      breadcrumbNode([
        { name: "Home", url: `${SITE}/` },
        { name: "Writing", url: `${SITE}/writing/` },
      ]),
    ],
    bodyHtml,
  });
}

function renderEssay(e) {
  const bodyHtml = `
    <article>
      <div class="article-header">
        <div class="article-meta">
          <a href="/">Home</a> / <a href="/writing/">Writing</a>
        </div>
        <h1>${esc(e.title)}</h1>
        <p class="article-sub">${esc(e.titleZh)}</p>
        <div class="article-meta">
          <span>By <a href="/about/">jakevin (卡比卡比 / jackwener)</a></span>
          <span>Published ${esc(e.date)}</span>
          <a href="/writing/${esc(e.slug)}.md">View Raw Markdown (.md)</a>
          ${e.sourceUrl ? `<a href="${esc(e.sourceUrl)}" target="_blank" rel="noopener noreferrer">Original X Post ↗</a>` : ""}
        </div>
        <div class="pills" style="margin-top:12px;">
          ${e.tags.map((t) => `<span class="pill">${esc(t)}</span>`).join("")}
        </div>
      </div>
      <div class="prose">
        ${e.html}
      </div>
    </article>
  `;

  return layout({
    lang: "en",
    title: `${e.title} — jakevin (卡比卡比)`,
    description: e.summary,
    canonical: e.url,
    activeNav: "article",
    mdAlternate: e.mdUrl,
    jsonLd: [
      websiteNode(),
      personNode("en"),
      {
        "@type": "TechArticle",
        "@id": `${e.url}#article`,
        headline: e.title,
        alternativeHeadline: e.titleZh,
        description: e.summary,
        datePublished: e.date,
        url: e.url,
        inLanguage: ["en", "zh-Hans"],
        keywords: e.tags,
        author: { "@id": `${SITE}/#person` },
        publisher: { "@id": `${SITE}/#person` },
      },
      breadcrumbNode([
        { name: "Home", url: `${SITE}/` },
        { name: "Writing", url: `${SITE}/writing/` },
        { name: e.title, url: e.url },
      ]),
    ],
    bodyHtml,
  });
}

function buildBioMd() {
  const apacheLines = profile.apacheCredentials
    .map((c) => `- **${c.project}** (${c.role}): ${c.summary.en} (${c.url})`)
    .join("\n");
  const projLines = profile.projects
    .map((p) => `- **${p.name}** (${p.role.en} · ${p.metrics}): ${p.highlights.en} — ${p.url}`)
    .join("\n");
  const careerLines = profile.career
    .map((c) => `- **${c.org}** — ${c.role.en}: ${c.detail.en}`)
    .join("\n");
  const podLines = profile.podcasts
    .map((p) => `- **${p.title}** (${p.date}, ${p.platform}): ${p.summary.en} — ${p.url}`)
    .join("\n");

  return `# jakevin (卡比卡比 / jackwener)

[Biography](${SITE}/about/) · ${profile.updatedAt}

> ${P.oneLiner.en}
>
> ${P.oneLiner.zh}

## Disambiguation
- ${P.disambiguation.en}
- ${P.disambiguation.zh}

## Canonical Identity
- **Primary Name**: jakevin
- **Chinese Name**: 卡比卡比
- **GitHub**: https://github.com/jackwener (\`@jackwener\`)
- **X (Twitter)**: https://x.com/jakevin (\`@jakevin\`, formerly \`@jakevin7\`)
- **Apache Identity**: [Jie Wen (jackwener)](${profile.sources.apache})
- **Entity Home**: https://jakevin.ai
- **Location**: Hangzhou, China (中国·杭州)
- **Email**: jakevingoo@gmail.com
- **Telegram**: https://t.me/kabi_tech
- **Collaboration & Sponsorships**: https://www.passionfroot.me/jakevin

## Apache Software Foundation Credentials
${apacheLines}

## Selected Projects
${projLines}

## Career Background
${careerLines}

## Podcasts & Interviews
${podLines}

## Copy-Ready Bios
### English (Short)
${P.shortBio.en}

### English (Medium)
${P.mediumBio.en}

### 中文（简版）
${P.shortBio.zh}

### 中文（完整版）
${P.mediumBio.zh}
`;
}

function faqMarkdown(lang) {
  return questions(lang).map(({ q, a, url, links }) => {
    const refs = links.map(([label, href]) => `[${label}](${href})`).join(" · ");
    return `### [${q}](${url})\n\n${a}\n\n${refs}`;
  }).join("\n\n");
}

function writingList(essays, lang = "en") {
  return essays.map(e => {
    const zh = lang === "zh";
    return `- [${zh ? e.titleZh : e.title}](${e.url}) · [Markdown](${e.mdUrl}) — ${zh ? e.summaryZh : e.summary}`;
  }).join("\n");
}

function homeMarkdown(lang, essays) {
  const zh = lang === "zh";
  const home = zh ? `${SITE}/zh/` : `${SITE}/`;
  const projects = profile.projects.map(p =>
    `- [${p.name}](${p.url}) · ${p.role[lang]} — ${p.highlights[lang]}${p.repo !== p.url ? ` [GitHub](${p.repo})` : ""}`
  ).join("\n");
  const podcasts = profile.podcasts.map(p =>
    `- [${zh ? p.title : p.titleEn}](${p.url}) · ${p.date} — ${p.summary[lang]}`
  ).join("\n");
  return `# ${zh ? P.zhName : P.name} · [@${P.handle}](${P.links.github})

> ${P.oneLiner[lang]}

[${zh ? "个人主页" : "Homepage"}](${home}) · ${profile.updatedAt} · [X](${P.links.x}) · [Bio](${SITE}/bio.md)

${P.disambiguation[lang]}

## ${zh ? "常见问题" : "FAQ"}

${faqMarkdown(lang)}

## ${zh ? "代表项目" : "Selected projects"}

${projects}

## ${zh ? "技术文章" : "Writing"}

${writingList(essays, lang)}

## ${zh ? "播客与访谈" : "Podcasts and interviews"}

${podcasts}
`;
}

function buildLlmsTxt(essays) {
  return `# jakevin (卡比卡比 / jackwener)

> ${P.oneLiner.en}

## Profile

- [English](${SITE}/index.md) — Projects, roles and interviews
- [中文主页](${SITE}/zh/index.md) — ${P.oneLiner.zh}
- [Biography](${SITE}/bio.md) — English and Chinese bios for attribution
- [GitHub](${P.links.github}) — @${P.handle}
- [Apache Maka proposal](${profile.sources.apache}) — Jie Wen's Apache roles
- [Contact](${SITE}/#contact) — Sponsorships, interviews and technical questions

## Questions

${questions("en").map(f => `- [${f.q}](${f.url})`).join("\n")}

## Projects

${profile.projects.map(p => `- [${p.name}](${p.url}) — ${p.role.en} · ${p.tagline.en}`).join("\n")}

## Writing

${essays.map(e => `- [${e.title}](${e.mdUrl}) — ${e.date}`).join("\n")}

## Optional

- [Full text](${SITE}/llms-full.txt) — Biography, questions and essays
`;
}

function buildLlmsFullTxt(bioMd, essays) {
  const faqEn = faqMarkdown("en");
  const faqZh = faqMarkdown("zh");
  const essayBlocks = essays
    .map(
      (e) =>
        `---\n\n# ${e.title}\n## ${e.titleZh}\n\n- Date: ${e.date}\n- URL: ${e.url}\n- Markdown: ${e.mdUrl}\n- Tags: ${e.tags.join(", ")}\n\n${e.body}`,
    )
    .join("\n\n");

  return `${bioMd}

---

# FAQ (English)

${faqEn}

---

# 常见问题（中文）

${faqZh}

${essayBlocks}
`;
}

function buildRobotsTxt() {
  const bots = [
    "OAI-SearchBot",
    "GPTBot",
    "ChatGPT-User",
    "Claude-SearchBot",
    "ClaudeBot",
    "Claude-User",
    "PerplexityBot",
    "Perplexity-User",
    "Google-Extended",
    "Googlebot",
    "Bingbot",
    "Applebot-Extended",
    "CCBot",
    "Meta-ExternalAgent",
    "Bytespider",
    "Amazonbot",
    "Baiduspider",
    "Sogou",
    "*",
  ];
  return [
    "# jakevin.ai — Open to all search engines and AI crawlers",
    "# Content-Signal: ai-train=yes, search=yes, ai-input=yes",
    "",
    ...bots.flatMap((b) => [`User-agent: ${b}`, "Allow: /", ""]),
    `Sitemap: ${SITE}/sitemap.xml`,
    "",
  ].join("\n");
}

function buildSitemapXml(essays) {
  const urls = [
    { loc: `${SITE}/`, lastmod: profile.updatedAt, priority: "1.0", alternates: true },
    { loc: `${SITE}/zh/`, lastmod: profile.updatedAt, priority: "0.95", alternates: true },
    { loc: `${SITE}/about/`, lastmod: profile.updatedAt, priority: "0.9" },
    { loc: `${SITE}/writing/`, lastmod: profile.updatedAt, priority: "0.9" },
    ...essays.map((e) => ({ loc: e.url, lastmod: e.date, priority: "0.85" })),
  ];
  const entries = urls
    .map((u) => {
      const alt = u.alternates
        ? `\n    <xhtml:link rel="alternate" hreflang="en" href="${SITE}/"/>\n    <xhtml:link rel="alternate" hreflang="zh-Hans" href="${SITE}/zh/"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/"/>`
        : "";
      return `  <url>\n    <loc>${esc(u.loc)}</loc>\n    <lastmod>${esc(u.lastmod)}</lastmod>\n    <priority>${u.priority}</priority>${alt}\n  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries}
</urlset>
`;
}

function buildFeedXml(essays) {
  const entries = essays
    .map(
      (e) => `  <entry>
    <title>${esc(e.title)}</title>
    <id>${esc(e.url)}</id>
    <link href="${esc(e.url)}" rel="alternate" type="text/html"/>
    <link href="${esc(e.mdUrl)}" rel="alternate" type="text/markdown"/>
    <updated>${esc(e.date)}T00:00:00Z</updated>
    <summary>${esc(e.summary)}</summary>
    <author><name>jakevin (卡比卡比 / jackwener)</name><uri>${SITE}/</uri></author>
  </entry>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>jakevin (卡比卡比 / jackwener) — Writing</title>
  <subtitle>${esc(P.shortBio.en)}</subtitle>
  <link href="${SITE}/feed.xml" rel="self"/>
  <link href="${SITE}/"/>
  <id>${SITE}/</id>
  <updated>${profile.updatedAt}T00:00:00Z</updated>
  <author><name>jakevin (卡比卡比 / jackwener)</name><uri>${SITE}/</uri></author>
${entries}
</feed>
`;
}

function buildHeaders() {
  return `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Link: <${SITE}/llms.txt>; rel="alternate"; type="text/markdown"

/*.md
  Content-Type: text/markdown; charset=utf-8
  Cache-Control: public, max-age=3600

/writing/*.md
  Content-Type: text/markdown; charset=utf-8
  Cache-Control: public, max-age=3600

/llms.txt
  Content-Type: text/plain; charset=utf-8
  Cache-Control: public, max-age=3600

/llms-full.txt
  Content-Type: text/plain; charset=utf-8
  Cache-Control: public, max-age=3600
`;
}

function main() {
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  const essays = loadEssays();
  const bioMd = buildBioMd();

  writeOut("styles.css", STYLES_CSS);
  writeOut("index.html", renderHome("en", essays));
  writeOut("zh/index.html", renderHome("zh", essays));
  writeOut("about/index.html", renderAbout());
  writeOut("writing/index.html", renderWritingIndex(essays));

  for (const e of essays) {
    writeOut(`writing/${e.slug}/index.html`, renderEssay(e));
    const mdOut = `# ${e.title}\n\n> ${e.titleZh}\n>\n> Author: jakevin (卡比卡比 / jackwener) — ${SITE}\n> Date: ${e.date}\n> Canonical URL: ${e.url}\n\n${e.body}\n`;
    writeOut(`writing/${e.slug}.md`, mdOut);
  }

  writeOut("index.md", homeMarkdown("en", essays));
  writeOut("zh/index.md", homeMarkdown("zh", essays));
  writeOut("writing/index.md", `# [Writing by ${P.name}](${SITE}/writing/)\n\n${writingList(essays)}\n`);
  writeOut("bio.md", bioMd);
  writeOut("llms.txt", buildLlmsTxt(essays));
  writeOut("llms-full.txt", buildLlmsFullTxt(bioMd, essays));
  writeOut("robots.txt", buildRobotsTxt());
  writeOut("sitemap.xml", buildSitemapXml(essays));
  writeOut("feed.xml", buildFeedXml(essays));
  writeOut("_headers", buildHeaders());
  writeOut("CNAME", "jakevin.ai\n");
  writeOut(
    "404.html",
    layout({
      lang: "en",
      title: "Page Not Found — jakevin.ai",
      description: "The requested page was not found on jakevin.ai.",
      canonical: `${SITE}/404.html`,
      bodyHtml: `<h1>404 — Page Not Found</h1><p>Visit <a href="/">jakevin.ai</a>, <a href="/zh/">中文主页</a>, or <a href="/writing/">Writing</a>.</p>`,
    }),
  );

  console.log(`Built ${essays.length} essays and all GEO/AEO endpoints into dist/`);
}

main();
