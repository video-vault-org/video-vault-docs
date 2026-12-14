# VideoVault – Documentation website

Product presentation and security architecture for [video-vault.de](https://video-vault.de), in German and English.

## Build and test

Requires Node.js 22 or later. The build and tests use only Node.js built-ins; no npm packages need to be installed.

```sh
npm test
npm run build
```

Publish **only `dist/`**, which contains these static, independently readable pages:

| German              | English             |
|---------------------|---------------------|
| `/de/`              | `/en/`              |
| `/de/sicherheit.html` | `/en/security.html` |
| `/de/impressum.html` | `/en/imprint.html` |
| `/de/datenschutz.html` | `/en/privacy.html` |

Each page contains its own language's complete text, localized title and description, canonical URL, reciprocal `hreflang` links and Open Graph metadata. Language selection uses ordinary links and works without JavaScript. The security page additionally preserves section anchors when switching languages. Pages do not redirect based on browser language.

`dist/sitemap.xml` lists the eight canonical pages; `dist/robots.txt` points crawlers to it. The Open Graph image is the existing VideoVault logo in `assets/og-logo-compact.png` (715 × 715 pixels, optimized PNG under 200 KB). The distinct image filename avoids reusing the previous image URL. Image URLs are absolute HTTPS URLs.

For a local preview:

```sh
python3 -m http.server 8080 --directory dist
```

Open `http://localhost:8080/de/` or `http://localhost:8080/en/`. This simple server does not apply Amplify's HTTP redirect rules; the two legacy HTML files also contain fallback redirects.

## Editing content

- Edit `index.html` for the product presentation and `SECURITY-ARCHITECTURE.html` for the security architecture. Both remain bilingual, standalone source documents with their existing language switches.
- Edit `de/impressum.html`, `en/imprint.html`, `de/datenschutz.html` and `en/privacy.html` for the language-specific legal notice and privacy policy. These source pages each contain one language and switch languages using ordinary links, including offline. These cover the documentation website and public demo, explicitly excluding the application as software and independently hosted instances. All published pages link to the localized legal pages in their footer.
- Keep German and English content consistent. Preserve the source language containers used by the build.
- Edit `styles.css` and `assets/` for shared styling and images.
- SEO titles, descriptions and the production origin (`https://video-vault.de`) are defined in `scripts/build.mjs`. Update redirect domains too if the public domain changes.
- Run tests and rebuild after edits. Do not edit `dist/` manually; it is regenerated and excluded from Git.

## Release RSS feed

Subscribe to the RSS 2.0 feed in your preferred language:

- German: **https://video-vault.de/de/rss.xml**
- English: **https://video-vault.de/en/rss.xml**

Both feeds announce updates and new VideoVault releases. Home pages provide an accessible subscription dialog with a feed address, clipboard action and sharing on supported devices; the direct XML link remains usable without JavaScript. Each published page includes RSS autodiscovery metadata for its own language; the home pages also provide visible subscription links. The bilingual source documents expose both feeds in their metadata. The build copies `de/rss.xml` and `en/rss.xml` unchanged to their respective language folders in `dist/`; no backend or external feed service is needed.

To publish an update:

1. Add a corresponding new `<item>` at the top of the channel in both `de/rss.xml` and `en/rss.xml`. Use only the respective language in each feed, link the item to its GitHub Release, and include the release version, date and Docker image link in its HTML description.
2. Assign a new stable `<guid isPermaLink="false">` that is unique within each feed (for example `urn:uuid:...`) and set `<pubDate>` to the actual publication time in RFC 822 format, such as `Sat, 12 Dec 2026 00:00:00 GMT`. Keep the GUID and publication date unchanged for edits to the same item; use a new item for a new announcement.
3. Update `<lastBuildDate>` in each affected feed when its content changes. Keep earlier items so readers can find previous announcements. Escape XML special characters outside CDATA; HTML descriptions belong inside CDATA and must not contain the CDATA terminator.
4. Run `npm test` and rebuild/deploy. A new application release does not create an RSS item automatically; add the editorial announcement explicitly.

After deployment, verify `/de/rss.xml` and `/en/rss.xml` return their respective XML feeds rather than HTML or a redirect to a language page.

## AWS Amplify Hosting

Connect this repository and branch to Amplify Hosting. The included `amplify.yml` runs tests, builds the site and publishes `dist/`. Use Node.js 22 or newer in the Amplify build environment. No backend or runtime server is required.

**One-time hosting setup:** open the app's **Hosting → Rewrites and redirects** settings, open the JSON editor and import `amplify-redirects.json`. These rules are configured separately from the build specification: committing `amplify.yml` alone does not install them. Remove any previous SPA catch-all rewrite to `/index.html`; it would turn unknown URLs into successful HTML responses. Review existing custom rules before replacing them.

Alternatively, with AWS CLI credentials authorized to update the Amplify app:

```sh
aws amplify update-app --app-id YOUR_APP_ID --custom-rules file://amplify-redirects.json
```

The JSON defines permanent HTTP 301 redirects from `/` and `/index.html` to `/de/`, and from `/SECURITY-ARCHITECTURE.html` to `/de/sicherheit.html`. It also normalizes explicit `index.html` and slash-less language URLs. Existing English security section fragments are carried through the redirect and resolved to the English page by the small navigation script. Unknown paths use `404.html` with status 404 instead of an SPA fallback.

Configure the custom domain `video-vault.de` and HTTPS in Amplify. If `www.video-vault.de` is attached too, the included domain rule permanently redirects it to the non-www domain while preserving paths. DNS and certificates must cover both names for that redirect to be reachable.

After deployment, verify the redirects and publicly accessible `robots.txt`, `sitemap.xml` and `/assets/og-logo-compact.png`. You can then submit `https://video-vault.de/sitemap.xml` to Google Search Console. Search indexing and link-preview refreshes are controlled by the respective crawlers and are not immediate.

## Maintaining the legal information

The operator supplied the identity/contact details, Frankfurt (`eu-central-1`) hosting region, disabled operator-configurable access logs, mailbox.org external alias, and deletion of resolved email enquiries. Do not invent hosting retention periods or assert that all processing stays in Germany: Amplify uses a global CDN. Verify the AWS contracting entity, current data processing terms, international transfer safeguards and provider retention information for the actual account when reviewing the notice. Disabled access logs do not establish that AWS performs no operational or security processing. Update both languages if hosting, logging, email, tracking or demo storage changes. The privacy policy covers the static demo's language/theme storage and service-worker caches; do not copy it unchanged into independently hosted application instances.

Canonical language-specific paths are `/de/sicherheit.html`, `/en/security.html`, `/de/impressum.html`, `/en/imprint.html`, `/de/datenschutz.html`, `/en/privacy.html`, `/de/rss.xml` and `/en/rss.xml`. Previous published file names redirect directly to these paths. Re-import the updated `amplify-redirects.json` in Amplify Hosting after deployment; repository changes alone do not update console redirect rules.
