// Draws the link preview image (web/media/og-card.png, 1200 x 630) from the overview's own picture and styles, so both look the same.
// No network. Needs Playwright (see PLAYWRIGHT_DIR).   node scripts/make-og-card.mjs   Then raise ?v= in web/index.html: sites keep old previews.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(`${process.env.PLAYWRIGHT_DIR ?? `${process.env.HOME}/hybrid-pq-signer-media`}/package.json`)('playwright');
const web = new URL('../web/', import.meta.url), html = readFileSync(new URL('index.html', web), 'utf8'), css = readFileSync(new URL('style.css', web), 'utf8');
const scene = html.match(/<div id="scene"[\s\S]*?(<svg[\s\S]*?<\/svg>)/)[1], logo = html.match(/class="brand"[\s\S]*?(<svg[\s\S]*?<\/svg>)/)[1];
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
await p.route('**/*', (r) => r.abort());
await p.setContent(`<style>${css}
body { width: 1200px; height: 630px; overflow: hidden; background: var(--sky); position: relative; }
.og-top { position: absolute; left: 60px; top: 46px; display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 700; } .og-top svg { width: 46px; height: 46px; }
.og-h { position: absolute; left: 60px; top: 172px; margin: 0; font-size: 58px; line-height: 1.12; letter-spacing: -.035em; } .og-h em { font-style: normal; background: linear-gradient(transparent 50%, var(--mark) 50%, var(--mark) 90%, transparent 90%); box-decoration-break: clone; -webkit-box-decoration-break: clone; padding: 0 .12em; margin-left: -.12em; }
.og-foot { position: absolute; left: 60px; bottom: 48px; margin: 0; font-size: 27px; color: #2b3a5c; } #scene { position: absolute; right: 14px; top: 98px; width: 575px; } #scene text { font-size: 22px; } #scene .q { font-size: 28px; }
#sc-coin1 { opacity: 1; transform: translate(424px, 138px); }</style>
<div class="og-top">${logo}Stellar Agent Treasury</div><h1 class="og-h">One treasury.<br>Multiple AI agents.<br><em>One enforceable<br>budget.</em></h1><p class="og-foot">Stellar testnet, unaudited</p>
<div id="scene" class="scene" data-light="yes">${scene}</div>`);
await p.evaluate(() => { document.getElementById('sc-left').textContent = '$10 left'; document.getElementById('sc-fill').style.transform = `scaleX(${10 / 12})`; }); await p.waitForTimeout(400);
await p.screenshot({ path: new URL('media/og-card.png', web).pathname }); await b.close(); console.log('web/media/og-card.png');
