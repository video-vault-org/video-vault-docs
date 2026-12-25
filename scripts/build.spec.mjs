import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from './build.mjs';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = 'https://video-vault.de';
const files = {
  de: { security: 'sicherheit.html', imprint: 'impressum.html', privacy: 'datenschutz.html' },
  en: { security: 'security.html', imprint: 'imprint.html', privacy: 'privacy.html' }
};
const paths = ['de', 'en'].flatMap((language) => [`/${language}/`, ...Object.values(files[language]).map((file) => `/${language}/${file}`)]);
let root;
let output;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'vault-docs-seo-'));
  for (const name of ['index.html', 'SECURITY-ARCHITECTURE.html', 'de', 'en', 'language.js', 'styles.css', 'favicon.ico', 'security-navigation.js', 'rss-subscribe.js', 'assets'])
    await cp(join(project, name), join(root, name), { recursive: true });
  output = join(root, 'dist');
  await build({ root });
});

after(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

const filename = function (path) {
  return join(output, path.endsWith('/') ? `${path}index.html` : path);
};

const attribute = function (html, selector, name) {
  const tag = html.match(selector)?.[0];
  assert(tag, String(selector));
  return tag.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1];
};

test('publishes one complete language per URL with descriptive language-specific metadata and reciprocal alternates', async () => {
  for (const path of paths) {
    const html = await readFile(filename(path), { encoding: 'utf8' });
    const language = path.split('/')[1];
    const other = language === 'de' ? 'en' : 'de';
    assert.match(html, new RegExp(`<html lang="${language}"`));
    assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
    assert.equal(attribute(html, /<link\b[^>]*rel="canonical"[^>]*>/, 'href'), origin + path);
    for (const value of ['de', 'en', 'x-default']) {
      const destination = paths[(value === 'en' ? 4 : 0) + (paths.indexOf(path) % 4)];
      assert.equal(attribute(html, new RegExp(`<link\\b(?![^>]*type="application/rss\\+xml")[^>]*hreflang="${value}"[^>]*>`), 'href'), origin + destination);
    }
    assert(!html.includes(`id="panel-${other}"`));
    assert(!html.includes(`id="${other}"`));
    assert(!html.includes('role="tabpanel"'));
    assert(!html.includes('role="tablist"'));
    assert(!html.includes('navigator.language'));
    assert(!html.includes('src="language.js"'));
    assert.match(html, /<title>VideoVault/);
    if (path.endsWith(files[language].imprint)) assert.match(html, language === 'de' ? /<title>.*Impressum/ : /<title>.*Legal notice/);
    else if (path.endsWith(files[language].privacy)) assert.match(html, language === 'de' ? /<title>.*Datenschutzerklärung/ : /<title>.*Privacy policy/);
    else assert.match(html, language === 'de' ? /<title>VideoVault.*(?:Verschlüssel|verschlüssel)/ : /<title>VideoVault.*(?:Encrypted|Encryption)/);
    const description = attribute(html, /<meta\b[^>]*name="description"[^>]*>/, 'content');
    assert(description.length > 60);
    assert(!description.includes('Deutsch / English'));
    assert.equal((html.match(/<meta\b[^>]*name="description"/g) ?? []).length, 1);
    assert.match(html, new RegExp(`hreflang="${other}"`));
    assert(!/<(?:main|div)[^>]*\shidden(?:\s|>)/.test(html));
    if (path.endsWith(files[language].security)) {
      assert.match(html, language === 'de' ? /Zum Löschen deines eigenen Kontos/ : /Deleting your own account requires/);
      assert.equal((html.match(/<svg\b/g) ?? []).length, 4);
    } else if (path.endsWith('/')) {
      assert(!html.includes('Coming soon'));
      assert(!html.includes('coming-soon'));
      assert(html.includes('href="https://github.com/video-vault-org/video-vault-webapp/releases"'));
      assert(html.includes('href="https://hub.docker.com/r/johanna1988/videovault"'));
      assert(html.includes(`0.2.2 <strong>${language === 'de' ? 'Jetzt verfügbar' : 'Available now'}</strong>`));
      assert.match(html, /https:\/\/demo\.video-vault\.de/);
      assert(html.includes(`href="${files[language].security}"`));
    }
  }
});

test('adds complete static Open Graph tags and real, absolute image dimensions on all published pages', async () => {
  const image = await readFile(join(output, 'assets/og-logo-compact.png'));
  assert(image.length < 200_000, 'OG image must stay under 200 KB for lightweight link previews');
  for (const path of paths) {
    const html = await readFile(filename(path), { encoding: 'utf8' });
    const value = (property) => attribute(html, new RegExp(`<meta\\b[^>]*property="og:${property}"[^>]*>`), 'content');
    assert.equal(value('type'), 'website');
    assert.equal(value('site_name'), 'VideoVault');
    assert.equal(value('url'), origin + path);
    assert.equal(value('image'), `${origin}/assets/og-logo-compact.png`);
    assert.equal(value('image:type'), 'image/png');
    assert.equal(Number(value('image:width')), image.readUInt32BE(16));
    assert.equal(Number(value('image:height')), image.readUInt32BE(20));
    assert(image.readUInt32BE(16) >= 200);
    assert(value('image:alt').length > 0);
    assert.equal(value('description'), attribute(html, /<meta\b[^>]*name="description"[^>]*>/, 'content'));
    assert.equal(value('title'), html.match(/<title>(.*?)<\/title>/)[1]);
    assert.equal(value('locale'), path.startsWith('/de/') ? 'de_DE' : 'en_US');
  }
});

test('keeps all local navigation, section anchors, screenshots, styles and favicons resolvable', async () => {
  for (const path of paths) {
    const html = await readFile(filename(path), { encoding: 'utf8' });
    for (const match of html.matchAll(/\b(?:href|src|srcset)="([^"]+)"/g)) {
      const target = new URL(match[1], origin + path);
      if (target.origin !== origin) continue;
      const destination = filename(target.pathname);
      assert((await stat(destination)).isFile(), `${path}: ${match[1]}`);
      if (target.hash) {
        const content = await readFile(destination, { encoding: 'utf8' });
        assert(content.includes(`id="${target.hash.slice(1)}"`), `${path}: missing ${match[1]}`);
      }
    }
  }
});

test('publishes separate German and English RSS feeds and links each page to its own language', async () => {
  for (const language of ['de', 'en']) {
    const other = language === 'de' ? 'en' : 'de';
    const name = `${language}/rss.xml`;
    const feed = await readFile(join(output, name), { encoding: 'utf8' });
    assert.equal(feed, await readFile(join(project, name), { encoding: 'utf8' }));
    assert.match(feed, /<rss version="2\.0"/);
    assert(feed.includes(`<language>${language}</language>`));
    assert(feed.includes(`<atom:link href="${origin}/${name}" rel="self" type="application/rss+xml"`));
    const items = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((match) => match[1]);
    const releases = {
      '0.2.2': 'Sun, 20 Dec 2026 21:03:43 GMT',
      '0.2.1': 'Fri, 18 Dec 2026 09:47:01 GMT',
      '0.2.0': 'Fri, 18 Dec 2026 08:21:03 GMT',
      '0.1.1': 'Sun, 13 Dec 2026 01:18:08 GMT',
      '0.1.0': 'Fri, 11 Dec 2026 18:06:44 GMT'
    };
    assert.deepEqual(items.map((item) => item.match(/<title>VideoVault ([^<]+)<\/title>/)?.[1]), Object.keys(releases));
    const identifiers = new Set();
    for (const item of items) {
      const identifier = item.match(/<guid isPermaLink="false">([^<]+)<\/guid>/)?.[1];
      assert(identifier && !identifiers.has(identifier), 'Feed items need unique stable identifiers');
      identifiers.add(identifier);
      assert(Number.isFinite(Date.parse(item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1])));
      assert(item.includes(`lang="${language}"`));
      assert(!item.includes(`lang="${other}"`));
      const version = item.match(/<title>VideoVault ([^<]+)<\/title>/)[1];
      const github = `https://github.com/video-vault-org/video-vault-webapp/releases/tag/v${version}`;
      const docker = `https://hub.docker.com/r/johanna1988/videovault/tags?name=${version}`;
      assert(item.includes(`<link>${github}</link>`));
      assert(item.includes(`href="${github}"`));
      assert(item.includes(`href="${docker}"`));
      assert(item.includes(`johanna1988/videovault:${version}`));
      assert(item.includes(`<pubDate>${releases[version]}</pubDate>`));
    }
    for (const path of paths.filter((path) => path.startsWith(`/${language}/`))) {
      const html = await readFile(filename(path), { encoding: 'utf8' });
      assert.equal((html.match(/<link\b[^>]*type="application\/rss\+xml"[^>]*>/g) ?? []).length, 1);
      assert.equal(attribute(html, /<link\b[^>]*type="application\/rss\+xml"[^>]*>/, 'href'), `${origin}/${name}`);
      assert(!html.includes(`${origin}/${other}/rss.xml`));
      if (path.endsWith('/')) {
        assert(html.includes('href="rss.xml"'));
        assert.match(html, language === 'de' ? /RSS-Release-Feed informiert über Updates/ : /RSS release feed announces updates/);
      } else if (path.endsWith(files[language].security)) {
        const chapter = html.match(new RegExp(`<section id="${language}-feed"[\\s\\S]*?</section>`))?.[0];
        assert(chapter);
        assert.match(chapter, language === 'de' ? /Verantwortungsvoller Betrieb/ : /Responsible operation/);
        assert(!chapter.includes('rss.xml'));
        assert(!chapter.includes('CVE-'));
      }
    }
  }
  for (const old of ['rss.xml', 'rss-de.xml', 'rss-en.xml']) await assert.rejects(stat(join(output, old)), { code: 'ENOENT' });
});

test('home pages link directly to responsible operation and provide localized RSS dialogs with a no-JavaScript fallback', async () => {
  for (const language of ['de', 'en']) {
    const html = await readFile(join(output, language, 'index.html'), { encoding: 'utf8' });
    const other = language === 'de' ? 'en' : 'de';
    assert(html.includes(`href="${files[language].security}#${language}-feed"`));
    assert.match(html, language === 'de' ? /„Verantwortungsvoller Betrieb“ der Sicherheitsarchitektur-Dokumentation/ : /“Responsible operation” chapter of the security architecture documentation/);
    assert(html.includes(`data-rss-subscribe="${language}-rss-dialog" hidden`));
    assert(!html.includes(`id="${other}-rss-dialog"`));
    assert(html.includes(`aria-labelledby="${language}-rss-title"`));
    assert(html.includes(`value="https://video-vault.de/${language}/rss.xml"`));
    assert(html.includes('data-rss-share hidden'));
    assert(html.includes('data-rss-status role="status"'));
    assert(html.includes('<script src="../rss-subscribe.js" defer></script>'));
    assert(html.includes('href="rss.xml"'));
  }
  assert.equal(await readFile(join(output, 'rss-subscribe.js'), { encoding: 'utf8' }), await readFile(join(project, 'rss-subscribe.js'), { encoding: 'utf8' }));
});

test('sitemap lists all eight canonical pages and robots.txt announces it', async () => {
  const sitemap = await readFile(join(output, 'sitemap.xml'), { encoding: 'utf8' });
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(urls.sort(), paths.map((path) => origin + path).sort());
  assert.equal(await readFile(join(output, 'robots.txt'), { encoding: 'utf8' }), `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
  for (const path of paths) assert(!/<meta[^>]*name="robots"[^>]*content="noindex/.test(await readFile(filename(path), { encoding: 'utf8' })));
  assert.match(await readFile(join(output, '404.html'), { encoding: 'utf8' }), /name="robots" content="noindex"/);
});

test('Amplify rules preserve old addresses, normalize duplicates and use a real 404 instead of an SPA fallback', async () => {
  const rules = JSON.parse(await readFile(join(project, 'amplify-redirects.json'), { encoding: 'utf8' }));
  assert.deepEqual(rules.at(-1), { source: '/<*>', target: '/404.html', status: '404', condition: null });
  for (const [source, target] of [
    ['/', '/de/'],
    ['/index.html', '/de/'],
    ['/SECURITY-ARCHITECTURE.html', '/de/sicherheit.html'],
    ['/IMPRINT.html', '/de/impressum.html'],
    ['/PRIVACY.html', '/de/datenschutz.html'],
    ['/de/index.html', '/de/'],
    ['/en/index.html', '/en/'],
    ['/de/security.html', '/de/sicherheit.html'],
    ['/de/imprint.html', '/de/impressum.html'],
    ['/de/privacy.html', '/de/datenschutz.html'],
    ['/rss-de.xml', '/de/rss.xml'],
    ['/rss-en.xml', '/en/rss.xml']
  ]) {
    assert(rules.some((rule) => rule.source === source && rule.target === target && rule.status === '301'));
  }
  for (const rule of rules) {
    assert.notEqual(rule.source, rule.target);
    assert.notEqual(rule.status, '200');
    if (rule.target.startsWith('/')) {
      assert((await stat(filename(rule.target))).isFile());
      assert(!rules.some((next) => next.source === rule.target && next.status === '301'), `Redirect chain: ${rule.source}`);
    }
  }
});

test('the security language switch preserves the selected section, including legacy English fragment links', async () => {
  const script = await readFile(join(output, 'security-navigation.js'), { encoding: 'utf8' });
  let href, replaced, listener;
  const context = {
    document: {
      documentElement: { lang: 'de' },
      querySelector: () => ({
        setAttribute: (_name, value) => {
          href = value;
        }
      })
    },
    location: {
      hash: '#de-login',
      replace: (value) => {
        replaced = value;
      }
    },
    window: {
      addEventListener: (_name, handler) => {
        listener = handler;
      }
    }
  };
  runInNewContext(script, context);
  assert.equal(href, '../en/security.html#en-login');
  context.location.hash = '#de-files';
  listener();
  assert.equal(href, '../en/security.html#en-files');
  context.location.hash = '#en-keys';
  listener();
  assert.equal(replaced, '../en/security.html#en-keys');
  context.document.documentElement.lang = 'en';
  context.location.hash = '#en-files';
  runInNewContext(script, { ...context });
  assert.equal(href, '../de/sicherheit.html#de-files');
  context.location.hash = '#de-login';
  listener();
  assert.equal(replaced, '../de/sicherheit.html#de-login');
});

test('links every published footer to localized legal pages and accurately scopes the privacy policy', async () => {
  for (const path of paths) {
    const html = await readFile(filename(path), { encoding: 'utf8' });
    const footer = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1];
    assert(footer);
    const language = path.split('/')[1];
    assert(footer.includes(`href="${files[language].imprint}"`));
    assert(footer.includes(`href="${files[language].privacy}"`));
    assert(footer.includes(path.startsWith('/de/') ? 'Impressum' : 'Legal notice'));
    assert(footer.includes(path.startsWith('/de/') ? 'Datenschutz' : 'Privacy'));
  }
  for (const language of ['de', 'en']) {
    const imprint = await readFile(filename(`/${language}/${files[language].imprint}`), { encoding: 'utf8' });
    const privacy = await readFile(filename(`/${language}/${files[language].privacy}`), { encoding: 'utf8' });
    for (const document of [imprint, privacy]) {
      for (const expected of ['Johanna Herrmann', 'Lahnstr. 8', '51105 Köln', 'mailto:info@video-vault.de', 'demo.video-vault.de'])
        assert(document.includes(expected));
    }
    assert.match(privacy, language === 'de' ? /gilt nicht für die VideoVault-WebApp an sich/ : /does not apply to the VideoVault web application itself/);
    assert.match(privacy, language === 'de' ? /Access Logs sind deaktiviert/ : /access logs are disabled/);
    for (const expected of ['mailbox.org', 'eu-central-1', 'videovault.demo.language', 'videovault.demo.theme', 'videovault-demo-'])
      assert(privacy.includes(expected));
    assert(!privacy.includes('noch zu ergänzen'));
    assert(!privacy.includes('remains to be added'));
  }
});

test('language-specific legal sources contain one language and work offline without JavaScript', async () => {
  for (const page of ['imprint', 'privacy']) {
    for (const language of ['de', 'en']) {
      const other = language === 'de' ? 'en' : 'de';
      const html = await readFile(join(project, language, files[language][page]), { encoding: 'utf8' });
      assert(html.includes(`<html lang="${language}">`));
      assert(html.includes(`id="${language}"`));
      assert(!html.includes(`id="${other}"`));
      assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
      assert(!html.includes('<script'));
      assert(!html.includes(' hidden'));
      assert(html.includes(`href="../${other}/${files[other][page]}"`));
      assert(html.includes(`href="${files[language].imprint}"`));
      assert(html.includes(`href="${files[language].privacy}"`));
      assert(!html.includes('href="IMPRINT.html"'));
      assert(!html.includes('href="PRIVACY.html"'));
    }
  }
});

test('the bilingual home source switches its legal footer targets along with the language', async () => {
  const script = await readFile(join(project, 'language.js'), { encoding: 'utf8' });
  const links = Object.fromEntries(
    ['security', 'imprint', 'privacy'].map((name) => [
      name,
      {
        setAttribute: function (name, value) {
          this[name] = value;
        }
      }
    ])
  );
  const context = {
    document: {
      documentElement: {},
      querySelectorAll: () => [],
      querySelector: (selector) => (selector.startsWith('[data-content-language=') ? null : links[selector.slice('[data-footer-'.length, -1)])
    },
    navigator: { language: 'de-DE' },
    location: { hash: '#en' },
    localStorage: { getItem: () => null, setItem: () => {} }
  };
  runInNewContext(script, context);
  assert.equal(links.imprint.href, 'en/imprint.html');
  assert.equal(links.privacy.href, 'en/privacy.html');
});

test('missing language source content fails without deleting the last successful build', async () => {
  const source = await readFile(join(root, 'index.html'), { encoding: 'utf8' });
  await writeFile(join(root, 'index.html'), source.replace('id="en"', 'id="missing"'), { encoding: 'utf8' });
  try {
    await assert.rejects(build({ root }), /Missing source element/);
    assert((await readFile(join(output, 'en/index.html'), { encoding: 'utf8' })).includes('<html lang="en"'));
  } finally {
    await writeFile(join(root, 'index.html'), source, { encoding: 'utf8' });
  }
});

test('keeps the local film and subtitles inert until playback is requested', async () => {
  for (const language of ['de', 'en']) {
    const html = await readFile(filename(`/${language}/`), { encoding: 'utf8' });
    const template = html.match(/<template>([\s\S]*?)<\/template>/)?.[1];
    assert(template?.includes('<video controls playsinline preload="none"'));
    assert(!html.replace(template, '').includes('<video'));
    assert(!html.includes('<iframe'));
    assert(html.includes('src="../assets/intro/player.js"'));
    assert(html.includes('srcset="../assets/intro/portrait.jpg"'));
    assert(html.includes(`href="../assets/intro/${language}.mp4"`));
    assert(template.includes(`src="../assets/intro/${language}-vertical.mp4"`));
    assert(template.includes(`src="../assets/intro/${language}.mp4"`));
    assert(template.includes(`srclang="${language}"`));
    assert(template.includes(`src="../assets/intro/${language}.vtt"`));
    const captions = await readFile(join(output, 'assets/intro', language + '.vtt'), { encoding: 'utf8' });
    assert.match(captions, /^WEBVTT/);
    assert(captions.includes(language === 'de' ? 'Deine Kontrolle.' : 'Your control.'));
  }
});
