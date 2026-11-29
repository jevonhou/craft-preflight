import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { classifyFont, scanFonts } from '../skills/preflight-fonts/scripts/scan-fonts.mjs';
import { contrastRatio, parseCssColor, scanVisual } from '../skills/preflight-visual/scripts/scan-visual.mjs';

const fontsScript = fileURLToPath(new URL('../skills/preflight-fonts/scripts/scan-fonts.mjs', import.meta.url));
const visualScript = fileURLToPath(new URL('../skills/preflight-visual/scripts/scan-visual.mjs', import.meta.url));

function fixture(t, files) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'craft-preflight-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [file, source] of Object.entries(files)) {
    const filename = path.join(root, file);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, source);
  }
  return root;
}

test('scan-fonts classifies open, verify, restricted, unknown, web system fonts, CDN, and local binaries accurately', (t) => {
  const root = fixture(t, {
    'LICENSE': 'MIT License for application source code',
    'styles/main.css': [
      '/* font-family: "Gotham", "Microsoft YaHei"; */',
      '@font-face {',
      '  font-weight: 400;',
      '  font-family: "PingFang SC";',
      '  src: url("/fonts/pf.woff2");',
      '}',
      '@font-face { font-family: "Inter"; src: url("/fonts/Gotham-Bold.woff2"); }',
      '.hero { font-family: "Proxima Nova", "Inter", sans-serif; }',
      '.body { font-family: "Inter", "Noto Sans SC", "PingFang SC", sans-serif; }',
      '.brand { font-family: "Alibaba PuHuiTi 3.0", "方正兰亭黑", "MysteryDisplay", sans-serif; }',
      '.tokens { font-family: var(--font-sans), system-ui, ui-sans-serif, sans-serif; }',
    ].join('\n'),
    'index.html': [
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600&amp;family=JetBrains+Mono&amp;display=swap" />',
      '<link rel="stylesheet" href="//use.typekit.net/abc1234.css" />',
      '<link rel="preload" href="https://cdn.example.com/custom.woff2" as="font" />',
      '<p style="font-family:Gotham">Intro</p>',
      '<p>Example prose: font-family: Gotham; should not trigger.</p>',
    ].join('\n'),
    'src/app.tsx': [
      "import { DM_Sans } from 'next/font/google';",
      "import '@fontsource-variable/inter';",
      'export const style = { fontFamily: "\\"Microsoft YaHei\\", sans-serif" };',
    ].join('\n'),
    'public/fonts/Inter-Regular.woff2': 'mock-font-binary-without-ofl',
    'public/fonts/MysteryCustom-Bold.ttf': 'mock-font-binary',
    'public/fonts/LICENSE-for-project.md': 'App source license, not font license',
    'public/fonts/PingFang-SC-Regular.woff2': 'mock-font-binary',
    'dist/ignored.css': '.ignored { font-family: "Gotham"; }',
  });

  const report = scanFonts(root);
  assert.equal(report.filesScanned, 3);
  assert.equal(report.fontFilesScanned, 3);
  assert.equal(report.truncated, false);
  assert.deepEqual(report.skippedBuildDirs, ['dist']);
  assert.deepEqual(
    report.summary.whitelistMatchedFonts,
    ['DM Sans', 'Inter', 'JetBrains Mono', 'Noto Sans SC', 'Plus Jakarta Sans'],
  );

  const byRule = (rule) => report.findings.filter((f) => f.rule === rule);
  // @font-face PingFang (line 4), @font-face src Gotham-Bold.woff2, Proxima Nova, 方正兰亭黑, inline style Gotham, PingFang-SC binary
  assert.equal(byRule('font-restricted-or-paid').length, 6);
  const ffPingFang = byRule('font-restricted-or-paid').find((f) => f.file === 'styles/main.css' && f.font === 'PingFang SC');
  assert.equal(ffPingFang.line, 4);

  // Web-only primary Microsoft YaHei -> medium system-font-web-notice (not blocking high)
  assert.equal(byRule('system-font-web-notice').length, 1);
  assert.equal(byRule('system-fallback-notice').length, 1);
  // Alibaba PuHuiTi 3.0 + Inter-Regular.woff2 lacking companion OFL.txt
  assert.equal(byRule('font-version-verify').length, 2);
  assert.equal(byRule('font-unknown').length, 1);
  // Irrelevant LICENSE-for-project.md must NOT downgrade MysteryCustom-Bold.ttf from high
  assert.equal(byRule('font-unverified-local-binary').length, 1);
  assert.equal(byRule('font-external-cdn-risk').length, 2);
});

test('scan-fonts catches CSS var() fallbacks, keyword font shorthand, multiline stacks, native Swift/Android/.ttc, and exact family names', (t) => {
  const root = fixture(t, {
    'styles/edge.css': [
      '@theme { --font-brand: Gotham, sans-serif; }',
      '.a { font: bold large/1.2 Gotham, sans-serif; }',
      '.b { font-family: var(--brand, Gotham), sans-serif; }',
      '.c { font-family: Inter,\n  Gotham, sans-serif; }',
      '.d { font-family: "FangSong", sans-serif; }',
      '.e { font-family: "system-ui", "PingFang SC", sans-serif; }',
      '.f { font-family: fangsong; }',
      '.g { font-family: "Fira Sans", "Noto Sans JP", sans-serif; }',
    ].join('\n'),
    'tailwind.config.js': `export default { theme: { 'fontFamily': { sans: ['Gotham'] } } };`,
    'tokens.json': `{ "fontFamily": "\\"Gotham\\", sans-serif" }`,
    'ios/View.swift': 'let f = Font.custom("Gotham", size: 16)',
    'android/res/values/styles.xml': '<resources><style name="App"><item name="android:fontFamily">Proxima Nova</item></style></resources>',
    'android/res/font/brand.ttc': 'mock-ttc-binary',
  });

  const report = scanFonts(root);
  // Whitelist-matched family names remain distinct (Fira Sans != Fira Code, Noto Sans JP != Noto Sans SC)
  assert.ok(report.summary.whitelistMatchedFonts.includes('Fira Sans'));
  assert.ok(!report.summary.whitelistMatchedFonts.includes('Fira Code'));
  assert.ok(report.summary.whitelistMatchedFonts.includes('Noto Sans JP'));
  assert.ok(!report.summary.whitelistMatchedFonts.includes('Noto Sans SC'));

  // 7 Gotham + 1 Proxima Nova + 1 unverified brand.ttc = 9 high
  const highFindings = report.findings.filter((f) => f.severity === 'high');
  assert.equal(highFindings.length, 9);
  assert.equal(report.fontFilesScanned, 1);

  // Quoted FangSong & PingFang SC after quoted "system-ui" in web CSS -> medium system-font-web-notice (not high)
  assert.equal(report.findings.filter((f) => f.rule === 'system-font-web-notice').length, 2);

  // License classification accuracy checks
  assert.equal(classifyFont('TsangerYuYangT').rule, 'font-version-verify');
  assert.equal(classifyFont('方正黑体').rule, 'font-version-verify');
  assert.equal(classifyFont('方正兰亭黑').rule, 'font-restricted-or-paid');
  assert.match(classifyFont('WenQuanYi Zen Hei').detail, /GPL-2\.0/);
  assert.equal(classifyFont('FangSong', { isEmbedded: true }).severity, 'high');
  assert.equal(classifyFont('fangsong', { isEmbedded: false, isQuoted: false }).tier, 'generic');
  assert.equal(classifyFont('Arial', { isEmbedded: false, isPrimary: true }).rule, 'system-font-web-notice');
  assert.equal(classifyFont('Menlo', { isEmbedded: false, isPrimary: false }).canonical, 'Menlo');
});

test('scan-fonts produces zero findings on clean OFL/Apache stacks with companion OFL.txt', (t) => {
  const root = fixture(t, {
    'tailwind.config.js': `export default {
      theme: {
        extend: {
          fontFamily: {
            sans: ['Inter', 'Noto Sans SC', 'system-ui', 'sans-serif'],
            mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
          },
        },
      },
    };`,
    'styles/app.css': [
      '@theme { --font-sans: "Plus Jakarta Sans", "Source Han Sans SC", sans-serif; }',
      '.editorial { font-family: "Newsreader", "LXGW WenKai", serif; }',
    ].join('\n'),
    'fonts/Inter-Variable.woff2': 'mock',
    'fonts/OFL.txt': 'SIL Open Font License 1.1',
  });

  const report = scanFonts(root);
  assert.equal(report.summary.totalFindings, 0);
  assert.ok(report.summary.whitelistMatchedFonts.includes('Inter'));
  assert.ok(report.summary.whitelistMatchedFonts.includes('LXGW WenKai'));
});

test('scan-fonts rejects empty OFL.txt placeholders and surfaces skipped build outputs unless --include-build is used', (t) => {
  const root = fixture(t, {
    'fonts/Inter-Regular.woff2': 'spoofed-binary',
    'fonts/OFL.txt': '',
    'dist/bundle.css': '.hero { font-family: "Gotham", sans-serif; }',
    'dist/Gotham-Bold.woff2': 'mock-font-binary',
  });

  const defaultReport = scanFonts(root);
  assert.deepEqual(defaultReport.skippedBuildDirs, ['dist']);
  assert.deepEqual(defaultReport.summary.whitelistMatchedFonts, []);
  assert.equal(defaultReport.findings.filter((f) => f.rule === 'font-version-verify').length, 1);
  assert.equal(defaultReport.findings.filter((f) => f.rule === 'font-restricted-or-paid').length, 0);

  const md = spawnSync(process.execPath, [fontsScript, root], { encoding: 'utf8' });
  assert.equal(md.status, 0);
  assert.match(md.stdout, /Whitelist-matched fonts/);
  assert.match(md.stdout, /Skipped nested build directory: `dist`/);

  const withBuild = scanFonts(root, { includeBuild: true });
  assert.deepEqual(withBuild.skippedBuildDirs, []);
  assert.equal(withBuild.findings.filter((f) => f.rule === 'font-restricted-or-paid').length, 2);

  const cliBuild = spawnSync(process.execPath, [fontsScript, root, '--include-build', '--strict'], { encoding: 'utf8' });
  assert.equal(cliBuild.status, 1);
});

test('scan-visual flags !important contrast, Vue/JSX alt edge cases, cn/style/sx contrast, hit targets, dark-mode gaps, and token sprawl', (t) => {
  const root = fixture(t, {
    'styles/page.css': [
      '.muted {',
      '  padding: 8px;',
      '  color: #111111;',
      '  color: #bbbbbb;',
      '  background-color: rgb(255, 255, 255);',
      '}',
      '.imp-ok { color: #111111 !important; color: #dddddd; background: #ffffff; }',
      '.imp-bad { color: #dddddd !important; color: #111111; background: #ffffff; }',
      '.washed { color: #cccccc; }',
      '.c1 { color: #111111; font-size: 11px; }',
      '.c2 { color: #222222; font-size: 13px; }',
      '.c3 { color: #333333; font-size: 15px; }',
      '.c4 { color: #444444; font-size: 17px; }',
      '.c5 { color: #555555; font-size: 19px; }',
      '.c6 { color: #666666; font-size: 21px; }',
      '.c7 { color: #777777; }',
      '.c8 { color: #888888; }',
      '.local-var { --text-color: #111111; }',
    ].join('\n'),
    'src/Card.vue': '<template><img :alt="desc" src="/ok-vue.png" /></template>',
    'src/Card.tsx': [
      'export function Card() {',
      '  const example = \'<img src="/demo.png">\';',
      '  return (',
      '    <div className="bg-white text-gray-900 dark:bg-cover dark:text-lg">',
      '      <img src="/cover.png" />',
      '      <img src="/undef.png" alt={undefined} />',
      '      <img {...{ src: "/inline-spread.png" }} />',
      '      <img {...{ alt: undefined }} src="/spread-undef.png" />',
      '      <img alt="Valid with spread" {...{ src: "/ok-spread.png" }} />',
      '      <img src="/decor.png" alt="" />',
      '      <p className={cn("text-gray-300 bg-white")}>cn low contrast</p>',
      '      <p style={{ color: "#dddddd", backgroundColor: "#ffffff" }}>inline low contrast</p>',
      '      <p sx={{ color: "#dddddd", bgcolor: "#ffffff" }}>mui sx low contrast</p>',
      '      <p className="text-black/20 bg-white">Alpha faint copy</p>',
      '      <p className="text-black bg-white dark:text-black dark:bg-black">Dark clash</p>',
      '      <p className="text-[24px] text-[#888888] bg-white">Large 24px passes 3:1</p>',
      '      <p className="text-xl font-semibold text-[#888888] bg-white">20px semibold needs 4.5:1</p>',
      '      <button className="w-4 h-4 min-w-[44px]">🚀 Launch</button>',
      '      <button className="size-7">Small 28px</button>',
      '      <button style={{ width: 20, height: 20, minWidth: 1 }}>Tiny inline</button>',
      '      <span className="badge">✨ New</span>',
      '      <p>Plain prose paragraph with 🎉 should not trigger UI chrome emoji warning.</p>',
      '    </div>',
      '  );',
      '}',
    ].join('\n'),
  });

  const report = scanVisual(root);
  const byRule = (rule) => report.findings.filter((f) => f.rule === rule);

  assert.equal(report.summary.darkModeDetected, true);

  // CSS cascade + !important: .muted (line 4) and .imp-bad (line 8) flag high; .imp-ok does NOT
  const cssHigh = byRule('low-contrast-text').filter((f) => f.file === 'styles/page.css' && f.severity === 'high');
  assert.deepEqual(cssHigh.map((f) => f.line), [4, 8]);

  // Total low-contrast-text: .muted, .imp-bad, .washed, cn, inline style, mui sx, text-black/20, dark clash, text-xl semibold = 9
  assert.equal(byRule('low-contrast-text').length, 9);
  // img-missing-alt: /cover.png, /undef.png, /inline-spread.png, /spread-undef.png (Vue :alt & explicit alt+spread pass)
  assert.equal(byRule('img-missing-alt').length, 4);
  assert.equal(byRule('emoji-as-ui-icon').length, 2);
  assert.equal(byRule('small-hit-target').length, 3);
  assert.ok(byRule('dark-mode-gap').some((f) => f.line === 4 && f.detail.includes('bg-white') && f.detail.includes('text-gray-900')));
  assert.equal(byRule('hardcoded-design-tokens').length, 2);
});

test('scan-visual respects Tailwind v4 @theme inline tokens and custom color overrides', (t) => {
  const root = fixture(t, {
    'styles/theme.css': [
      '@theme inline {',
      '  --color-gray-300: #111111;',
      '  --color-gray-900: #dddddd;',
      '  --text-body: 15px;',
      '}',
    ].join('\n'),
    'src/App.tsx': [
      'export function App() {',
      '  return (',
      '    <div>',
      '      <p className="text-gray-300 bg-white">Now dark #111 on white -> passes</p>',
      '      <p className="text-gray-900 bg-white">Now light #ddd on white -> fails</p>',
      '    </div>',
      '  );',
      '}',
    ].join('\n'),
  });

  const report = scanVisual(root);
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].rule, 'low-contrast-text');
  assert.match(report.findings[0].detail, /text-gray-900/);
});

test('scan-visual handles prototype property names safely and scans large comments / @import data URLs in linear time', (t) => {
  const bigCss = [
    `/* ${'x'.repeat(32768)} */`,
    `@import url("data:text/css;base64,${'A'.repeat(32768)}");`,
    '.a::before { content: "color:constructor;"; background: white; }',
  ].join('\n');
  const root = fixture(t, { 'styles/edge.css': bigCss });

  const start = performance.now();
  const report = scanVisual(root);
  const elapsedMs = performance.now() - start;

  assert.equal(report.summary.totalFindings, 0);
  assert.ok(elapsedMs < 200, `Expected linear-time scan (<200ms), got ${elapsedMs.toFixed(1)}ms`);
});

test('scan-visual stays quiet on clean high-contrast, accessible, token-driven UI and light-only sites', (t) => {
  const root = fixture(t, {
    'styles/tokens.css': [
      ':root { --color-ink: #111214; --color-surface: #f8f9fa; --font-size-body: 15px; }',
      '/* .ignored { color: #cccccc; background: #ffffff; } */',
      '.card { color: #111214; background: #ffffff; }',
      '.hero-title { color: #767676; background: #ffffff; font-size: 28px; }',
    ].join('\n'),
    'src/Clean.tsx': [
      'export function Clean({ imgProps }: any) {',
      '  return (',
      '    <section className="bg-white text-zinc-900">',
      '      <img src="/logo.svg" alt="Brand logo" />',
      '      <img {...imgProps} />',
      '      <button className="h-11 px-4 text-white bg-zinc-900">Deploy</button>',
      '      <button className="w-6 h-6 min-w-[44px] min-h-[44px]" aria-label="Close"><svg /></button>',
      '    </section>',
      '  );',
      '}',
    ].join('\n'),
  });

  const report = scanVisual(root);
  assert.equal(report.summary.darkModeDetected, false);
  assert.equal(report.summary.totalFindings, 0);
});

test('WCAG color parser & contrastRatio math match W3C reference values', () => {
  assert.deepEqual(parseCssColor('#fff'), [255, 255, 255]);
  assert.deepEqual(parseCssColor('rgb(17, 18, 20)'), [17, 18, 20]);
  assert.deepEqual(parseCssColor('hsl(0, 0%, 0%)'), [0, 0, 0]);
  assert.equal(parseCssColor('constructor'), null);
  assert.equal(Math.round(contrastRatio([0, 0, 0], [255, 255, 255])), 21);
  assert.ok(contrastRatio(parseCssColor('#767676'), parseCssColor('#ffffff')) >= 4.5);
  assert.ok(contrastRatio(parseCssColor('#999999'), parseCssColor('#ffffff')) < 3.0);
});

test('CLI executes properly via symlinked skill paths, flushes large JSON reports, and fails strict on truncation', (t) => {
  // Verify symlinked execution (mirrors README global skill installation)
  const linkDir = fixture(t, {});
  const linkedFontsSkill = path.join(linkDir, 'preflight-fonts');
  const linkedVisualSkill = path.join(linkDir, 'preflight-visual');
  fs.symlinkSync(path.resolve(path.dirname(fontsScript), '..'), linkedFontsSkill);
  fs.symlinkSync(path.resolve(path.dirname(visualScript), '..'), linkedVisualSkill);

  const symFontsCli = path.join(linkedFontsSkill, 'scripts', 'scan-fonts.mjs');
  const symVisualCli = path.join(linkedVisualSkill, 'scripts', 'scan-visual.mjs');

  const helpFonts = spawnSync(process.execPath, [symFontsCli, '--help'], { encoding: 'utf8' });
  assert.equal(helpFonts.status, 0);
  assert.match(helpFonts.stdout, /Usage: node scan-fonts\.mjs/);

  const badDirVisual = spawnSync(process.execPath, [symVisualCli, path.join(linkDir, 'does-not-exist')], { encoding: 'utf8' });
  assert.equal(badDirVisual.status, 2);
  assert.match(badDirVisual.stderr, /Not a directory/);

  // Large report > 64KB pipe buffer
  const large = fixture(t, {
    'many-fonts.css': Array.from({ length: 1200 }, (_, i) => `.f${i} { font-family: "Gotham", sans-serif; }`).join('\n'),
    'many-imgs.html': Array.from({ length: 1200 }, (_, i) => `<img src="/img-${i}.png">`).join('\n'),
  });

  const fontLarge = spawnSync(process.execPath, [symFontsCli, large, '--json', '--strict'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  assert.equal(fontLarge.status, 1);
  assert.equal(JSON.parse(fontLarge.stdout).summary.bySeverity.high, 1200);

  const visualLarge = spawnSync(process.execPath, [symVisualCli, large, '--json', '--strict'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  assert.equal(visualLarge.status, 1);
  assert.equal(JSON.parse(visualLarge.stdout).summary.bySeverity.high, 1200);

  // Truncation under --max-files 1 must fail --strict instead of silently passing
  const partial = fixture(t, {
    'a-clean.css': '.ok { font-family: "Inter", sans-serif; color: #111111; background: #ffffff; }',
    'z-dirty.css': '.bad { font-family: "Gotham", sans-serif; color: #cccccc; background: #ffffff; }',
  });
  const fontTrunc = spawnSync(process.execPath, [symFontsCli, partial, '--json', '--strict', '--max-files', '1'], { encoding: 'utf8' });
  assert.equal(fontTrunc.status, 1);
  assert.equal(JSON.parse(fontTrunc.stdout).truncated, true);

  const visualTrunc = spawnSync(process.execPath, [symVisualCli, partial, '--json', '--strict', '--max-files', '1'], { encoding: 'utf8' });
  assert.equal(visualTrunc.status, 1);
  assert.equal(JSON.parse(visualTrunc.stdout).truncated, true);
});
