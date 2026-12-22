// Static site for Vercel (and any static host): copies only what the browser app loads.
// dist/            ← web/ (index.html, app.js, lib.js, style.css, stellar-shim.js, vendor/)
// dist/sdk/src/    ← sdk/src/ (imported by the app as ../sdk/src/index.js, which resolves to /sdk/src/ from the site root)
// No dependencies, no network.
import { cpSync, rmSync, mkdirSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { buildInfo } from './version.mjs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const out = root + 'dist/';
rmSync(out, { recursive: true, force: true });
mkdirSync(out + 'sdk', { recursive: true });
cpSync(root + 'web', out, { recursive: true });
cpSync(root + 'sdk/src', out + 'sdk/src', { recursive: true });
copyFileSync(root + 'integrations/fystack-cloud/evidence.json', out + 'fystack-evidence.json');
copyFileSync(root + 'docs/v030/research-agent-script.json', out + 'recorded-run.json');
copyFileSync(root + 'docs/v030/agent-desk-model-run.json', out + 'agent-run.json');
// The treasury's replay plays the two-agent recording (agent-run/2) when there is one; the judge tour uses the same file; the playground keeps the v0.3 one.
if (existsSync(root + 'docs/full-orbit/agent-run-v5.json')) copyFileSync(root + 'docs/full-orbit/agent-run-v5.json', out + 'agent-run-2.json');
copyFileSync(root + 'docs/v030/bench-v8-testnet.json', out + 'bench-v8.json');
// The recorded contests for the last dollar: taken from the records, never written by hand (web/agent/races.js).
const { racesOf } = await import('../web/agent/races.js'), record = (f) => JSON.parse(readFileSync(`${root}docs/full-orbit/${f}`, 'utf8'));
writeFileSync(out + 'races.json', JSON.stringify({ races: racesOf([record('treasury-testnet.json'), record('races-testnet.json')]), check: record('races-check.json') }));
copyFileSync(root + 'LICENSE', out + 'LICENSE.txt');
// The page states exactly which source it was built from (version.json + git commit).
const info = buildInfo(), esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
writeFileSync(out + 'build.json', JSON.stringify(info, null, 2) + '\n');
for (const f of ['index.html', 'watch.html']) {
  const html = readFileSync(out + f, 'utf8')
    .replace(/(<[^>]*data-build="label"[^>]*>)[^<]*/g, (_, t) => t + esc(info.label))
    .replace(/(<[^>]*data-build="short"[^>]*>)[^<]*/g, (_, t) => t + esc(`v${info.version}${info.modified ? ' + changes' : ''}`))
    .replace(/(<[^>]*data-build="release"[^>]*>)[^<]*/g, (_, t) => t + esc(info.lastRelease))
    .replace(/href="[^"]*"(?= data-build-href="source")/g, `href="${info.sourceUrl}"`)
    .replace(/href="[^"]*"(?= data-build-href="release")/g, `href="${info.releaseUrl}"`)
    // link previews need an absolute address. Without a known site they are left out, never pointed at another site.
    .replace(/<meta [^>]*content="__SITE__[^"]*"[^>]*>\n?/g, (m) => (info.site ? m.replace('__SITE__', info.site) : ''));
  // documentation links open the same revision, not another branch
  writeFileSync(out + f, info.docsRef ? html.replace(/(github\.com\/kivancbeser\/hybrid-pq-signer\/blob\/)(?:main|exp\/v0\.3\.0)\//g, `$1${info.docsRef}/`) : html);
}
console.log('built', out, '·', info.label, '·', info.site ? `link previews for ${info.site}` : 'no site address, so no link preview image');
