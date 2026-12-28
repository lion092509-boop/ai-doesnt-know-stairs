/**
 * Runs after `vite build`. Writes one static page per place, category and question into dist/,
 * fills the home page's first HTML, and adds sitemap.xml and robots.txt.
 *
 * Canonical and og:image URLs must be absolute. The site address comes from, in order:
 *   SITE_URL, GITHUB_REPOSITORY (set by GitHub Actions), "homepage" in package.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

function resolveSiteUrl() {
  const { SITE_URL, GITHUB_REPOSITORY } = process.env;
  let url = SITE_URL;
  if (!url && GITHUB_REPOSITORY) {
    const [owner, repo] = GITHUB_REPOSITORY.split('/');
    url = `https://${owner.toLowerCase()}.github.io/${repo}/`;
  }
  url ||= JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8')).homepage;
  return url.endsWith('/') ? url : `${url}/`;
}

const siteUrl = resolveSiteUrl();
const vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

try {
  const { renderSite } = await vite.ssrLoadModule('/src/pages/renderSite.tsx');
  const { home, pages } = await renderSite(siteUrl);

  const css = fs.readFileSync(path.join(ROOT, 'src/pages/pages.css'), 'utf-8').replace(/\s*\n\s*/g, '');
  const indexPath = path.join(DIST, 'index.html');
  const index = fs.readFileSync(indexPath, 'utf-8');
  const fontLink = index.match(/<link[^>]*pretendard[^>]*>/s)?.[0] ?? '';

  for (const marker of ['<!--app-head-->', '<!--app-html-->']) {
    if (!index.includes(marker)) throw new Error(`index.html is missing ${marker}`);
  }
  fs.writeFileSync(
    indexPath,
    index.replace('<!--app-head-->', () => home.head).replace('<!--app-html-->', () => home.body)
  );

  for (const page of pages) {
    const dir = path.join(DIST, decodeURIComponent(page.path));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'index.html'),
      `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="${'../'.repeat(page.path.split('/').filter(Boolean).length)}icon.svg" />
    ${page.head}
    ${fontLink}
    <style>${css}</style>
  </head>
  <body>${page.body}</body>
</html>
`
    );
  }

  const urls = ['', ...pages.map((p) => p.path)];
  const audit = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/audit.json'), 'utf-8'));
  const lastmod = audit.generated_at.slice(0, 10);
  fs.writeFileSync(
    path.join(DIST, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${siteUrl}${u}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`
  );
  fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}sitemap.xml\n`);
  console.log(`[prerender] ${urls.length} pages for ${siteUrl}`);
} finally {
  await vite.close();
}
