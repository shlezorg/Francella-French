// Renders the SAMPLE A1 worksheet to PDF with headless Chrome.
//   node scripts/media/make_worksheet.mjs [path-to-chrome]
// Output: demo/media/a1-introductions/worksheet.pdf
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const chrome = process.argv[2] || process.env.CHROME_PATH || '/usr/bin/google-chrome';
const font = (f) => `data:font/woff2;base64,${readFileSync(`assets/fonts/${f}`).toString('base64')}`;

const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><style>
@font-face{font-family:F;src:url(${font('fraunces-latin.woff2')});font-weight:400 700}
@font-face{font-family:F;font-style:italic;src:url(${font('fraunces-italic-latin.woff2')})}
@font-face{font-family:I;src:url(${font('inter-latin.woff2')});font-weight:400 700}
@page{size:A4;margin:16mm 16mm 18mm 22mm}
body{font:11pt/1.55 I,sans-serif;color:#15233f}
h1{font:600 24pt/1.1 F,serif;margin:0 0 4pt} h2{font:600 13pt F,serif;margin:16pt 0 6pt;color:#b4233a}
.top{display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid #15233f;padding-bottom:6pt;margin-bottom:10pt}
.badge{font-size:8pt;letter-spacing:.08em;text-transform:uppercase;border:1px dashed #d9a54a;color:#8a5300;padding:2pt 6pt;border-radius:3pt}
.line{border-bottom:1px solid #c9b996;height:22pt}
.fr{font-family:F,serif;font-style:italic}
table{border-collapse:collapse;width:100%} td{border:1px solid #e4dac6;padding:6pt;vertical-align:top}
.muted{color:#4a5670;font-size:9.5pt}
</style></head><body>
<div class="top"><div><div class="muted">Françella French Academy · A1 Beginner</div><h1>Je me présente</h1></div><span class="badge">Sample worksheet</span></div>
<p class="muted">Nom : ____________________ &nbsp; Date : ____________</p>
<h2>1. Associez (match)</h2>
<table><tr><td class="fr">Je m'appelle…</td><td>a. I live in…</td></tr><tr><td class="fr">J'ai … ans.</td><td>b. Nice to meet you.</td></tr>
<tr><td class="fr">J'habite à…</td><td>c. My name is…</td></tr><tr><td class="fr">Enchanté(e) !</td><td>d. I am … years old.</td></tr></table>
<h2>2. Complétez</h2>
<p>a) Je ________ appelle Nimali. &nbsp; b) J'ai quatorze ________. &nbsp; c) J'habite ________ Colombo.<br>d) Je ________ anglais et un peu français.</p>
<h2>3. Masculin ou féminin ?</h2>
<p>Paul dit : « Enchant______ ! » &nbsp;&nbsp; Amaya dit : « Enchant______ ! »</p>
<h2>4. À vous ! Write four sentences about yourself.</h2>
<div class="line"></div><div class="line"></div><div class="line"></div><div class="line"></div>
<h2>5. Posez la question (ask the question)</h2>
<p>a) What's your name? ______________________________<br>b) How old are you? ______________________________<br>c) Where do you live? ______________________________</p>
<p class="muted" style="margin-top:18pt">Answers: 1 c, d, a, b · 2 m', ans, à, parle · 3 é, ée · 5 Comment tu t'appelles ? / Tu as quel âge ? / Tu habites où ?</p>
</body></html>`;

const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({ path: 'demo/media/a1-introductions/worksheet.pdf', format: 'A4', printBackground: true });
await browser.close();
console.log('demo/media/a1-introductions/worksheet.pdf');
