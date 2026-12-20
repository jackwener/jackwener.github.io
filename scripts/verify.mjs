import fs from "node:fs";
import path from "node:path";

const DIST = path.resolve(import.meta.dirname, "..", "dist");
const errors = [];

function assert(cond, msg) {
  if (!cond) errors.push(msg);
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const requiredFiles = [
  "index.html",
  "zh/index.html",
  "about/index.html",
  "writing/index.html",
  "index.md",
  "zh/index.md",
  "writing/index.md",
  "bio.md",
  "llms.txt",
  "llms-full.txt",
  "robots.txt",
  "sitemap.xml",
  "feed.xml",
  "_headers",
  "CNAME",
  "styles.css",
  "404.html",
];

for (const f of requiredFiles) {
  assert(fs.existsSync(path.join(DIST, f)), `Missing required output file: ${f}`);
}

// Isolation guardrail: never cross-link OpenCLI with unrelated independent CLI repos
const forbiddenTerms = ["twitter-cli", "xiaohongshu-cli", "bilibili-cli", "xhs-cli", "boss-cli", "wx-cli"];

const allFiles = walk(DIST);
const site = "https://jakevin.ai";
const sitemap = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8");
const indexed = new Set([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]));
let jsonLdCount = 0;

for (const file of allFiles) {
  const rel = path.relative(DIST, file);
  const content = fs.readFileSync(file, "utf8");

  for (const term of forbiddenTerms) {
    assert(!content.toLowerCase().includes(term), `Cross-project leakage "${term}" in ${rel}`);
  }

  if (file.endsWith(".html")) {
    const canonical = site + "/" + rel.replace(/index\.html$/, "");
    const ids = [...content.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    assert(ids.length === new Set(ids).size, `Duplicate anchor in ${rel}`);
    assert(content.includes(`<link rel="canonical" href="${canonical}">`), `Wrong canonical in ${rel}`);
    if (rel === "404.html") {
      assert(content.includes('content="noindex, follow"') && !indexed.has(canonical), "404 must be noindex");
    } else {
      assert(indexed.delete(canonical), `Missing sitemap entry for ${rel}`);
      assert(content.includes('href="/llms.txt"'), `Missing discovery link in ${rel}`);
      const md = content.match(/<link rel="alternate" type="text\/markdown" href="([^"]+)"/)?.[1];
      assert(md?.startsWith(site + "/") && fs.existsSync(path.join(DIST, md.slice(site.length))),
        `Missing Markdown alternate in ${rel}`);
    }
    assert(/<title>.+<\/title>/.test(content), `Missing <title> in ${rel}`);
    assert(/<meta name="description" content=".+">/.test(content), `Missing meta description in ${rel}`);

    const ldMatches = [...content.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    if (rel !== "404.html") {
      assert(ldMatches.length >= 1, `Missing JSON-LD in ${rel}`);
    }
    for (const m of ldMatches) {
      try {
        const parsed = JSON.parse(m[1]);
        assert(parsed["@context"] === "https://schema.org", `Invalid @context in ${rel}`);
        if (["index.html", "zh/index.html"].includes(rel)) {
          const graph = parsed["@graph"];
          const person = graph.find(n => n["@type"] === "Person");
          const page = graph.find(n => n["@type"] === "ProfilePage");
          const questions = graph.find(n => n["@type"] === "FAQPage")?.mainEntity ?? [];
          assert(person?.["@id"] === site + "/#person" && page?.mainEntity["@id"] === person["@id"],
            `Inconsistent author in ${rel}`);
          const markdown = fs.readFileSync(file.replace(/\.html$/, ".md"), "utf8");
          const main = content.split("<main")[1].split("</main>")[0];
          assert(questions.length > 0, `Missing questions in ${rel}`);
          for (const q of questions) {
            const id = new URL(q.url).hash.slice(1);
            assert(ids.includes(id) && q.url === canonical + "#" + id && markdown.includes(q.url),
              `Broken question permalink in ${rel}: ${id}`);
            for (const value of [q.name, q.acceptedAnswer.text]) {
              const html = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
              assert(main.includes(html) && markdown.includes(value), `Answer mismatch in ${rel}: ${id}`);
            }
          }
        }
        jsonLdCount += Array.isArray(parsed["@graph"]) ? parsed["@graph"].length : 1;
      } catch (e) {
        errors.push(`Invalid JSON-LD JSON in ${rel}: ${e.message}`);
      }
    }

    // Verify every local href resolves in dist/
    for (const hm of content.matchAll(/href="(\/[^"#?]*)"/g)) {
      const target = hm[1];
      const candidates = target.endsWith("/")
        ? [path.join(DIST, target, "index.html")]
        : [path.join(DIST, target), path.join(DIST, target, "index.html")];
      assert(candidates.some((c) => fs.existsSync(c)), `Broken internal link "${target}" in ${rel}`);
    }
  }
}

assert(!indexed.size, `Unmatched sitemap URLs: ${[...indexed]}`);
// Check robots.txt allows AI crawlers
const robots = fs.readFileSync(path.join(DIST, "robots.txt"), "utf8");
assert(robots.includes(`Sitemap: ${site}/sitemap.xml`), "Missing sitemap in robots.txt");
for (const bot of ["OAI-SearchBot", "GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "Bytespider"]) {
  assert(robots.includes(`User-agent: ${bot}`), `robots.txt missing explicit Allow for ${bot}`);
}
assert(!/Disallow:\s*\//i.test(robots), "robots.txt must not Disallow: /");

// Check sitemap.xml & llms.txt consistency
assert(sitemap.includes("https://jakevin.ai/zh/"), "sitemap.xml missing /zh/");
assert(sitemap.includes("https://jakevin.ai/about/"), "sitemap.xml missing /about/");
assert(sitemap.includes("https://jakevin.ai/writing/log-first-agent-runtime/"), "sitemap.xml missing essays");

const llms = fs.readFileSync(path.join(DIST, "llms.txt"), "utf8");
const llmsFull = fs.readFileSync(path.join(DIST, "llms-full.txt"), "utf8");
assert(llms.includes("https://jakevin.ai/bio.md"), "llms.txt missing bio.md");
assert(llmsFull.length > 8000, `llms-full.txt unexpectedly short (${llmsFull.length} chars)`);

if (errors.length) {
  console.error("VERIFICATION FAILED:\n- " + errors.join("\n- "));
  process.exit(1);
}

console.log(
  `VERIFIED OK: ${allFiles.length} files, ${jsonLdCount} JSON-LD graph nodes, 0 broken links, 0 cross-project leaks.`,
);
