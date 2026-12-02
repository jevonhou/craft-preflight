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

const oflGrant = [
  'SIL OPEN FONT LICENSE Version 1.1',
  'Permission is hereby granted, free of charge, to anyone obtaining a copy of the Font Software to use, study, copy, modify and redistribute it.',
].join('\n');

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
    'fonts/OFL.txt': oflGrant,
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

test('CLI executes properly via symlinked skill paths, flushes large JSON reports, and fails strict on truncation', async (t) => {
  await t.test('executes via symlinked skill directories', (linkTest) => {
    const linkDir = fixture(linkTest, {});
    const linkedFontsSkill = path.join(linkDir, 'preflight-fonts');
    const linkedVisualSkill = path.join(linkDir, 'preflight-visual');
    try {
      fs.symlinkSync(path.resolve(path.dirname(fontsScript), '..'), linkedFontsSkill, 'dir');
      fs.symlinkSync(path.resolve(path.dirname(visualScript), '..'), linkedVisualSkill, 'dir');
    } catch (error) {
      if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes(error.code)) throw error;
      linkTest.skip(`Creating directory symlinks requires Windows privileges (${error.code}).`);
      return;
    }

    const symFontsCli = path.join(linkedFontsSkill, 'scripts', 'scan-fonts.mjs');
    const symVisualCli = path.join(linkedVisualSkill, 'scripts', 'scan-visual.mjs');
    const helpFonts = spawnSync(process.execPath, [symFontsCli, '--help'], { encoding: 'utf8' });
    assert.equal(helpFonts.status, 0);
    assert.match(helpFonts.stdout, /Usage: node scan-fonts\.mjs/);

    const badDirVisual = spawnSync(process.execPath, [symVisualCli, path.join(linkDir, 'does-not-exist')], { encoding: 'utf8' });
    assert.equal(badDirVisual.status, 2);
    assert.match(badDirVisual.stderr, /Not a directory/);
  });

  // Large report > 64KB pipe buffer
  const large = fixture(t, {
    'many-fonts.css': Array.from({ length: 1200 }, (_, i) => `.f${i} { font-family: "Gotham", sans-serif; }`).join('\n'),
    'many-imgs.html': Array.from({ length: 1200 }, (_, i) => `<img src="/img-${i}.png">`).join('\n'),
  });

  const fontLarge = spawnSync(process.execPath, [fontsScript, large, '--json', '--strict'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  assert.equal(fontLarge.status, 1);
  assert.equal(JSON.parse(fontLarge.stdout).summary.bySeverity.high, 1200);

  const visualLarge = spawnSync(process.execPath, [visualScript, large, '--json', '--strict'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  assert.equal(visualLarge.status, 1);
  assert.equal(JSON.parse(visualLarge.stdout).summary.bySeverity.high, 1200);

  // Truncation under --max-files 1 must fail --strict instead of silently passing
  const partial = fixture(t, {
    'a-clean.css': '.ok { font-family: "Inter", sans-serif; color: #111111; background: #ffffff; }',
    'z-dirty.css': '.bad { font-family: "Gotham", sans-serif; color: #cccccc; background: #ffffff; }',
  });
  const fontTrunc = spawnSync(process.execPath, [fontsScript, partial, '--json', '--strict', '--max-files', '1'], { encoding: 'utf8' });
  assert.equal(fontTrunc.status, 1);
  assert.equal(JSON.parse(fontTrunc.stdout).truncated, true);

  const visualTrunc = spawnSync(process.execPath, [visualScript, partial, '--json', '--strict', '--max-files', '1'], { encoding: 'utf8' });
  assert.equal(visualTrunc.status, 1);
  assert.equal(JSON.parse(visualTrunc.stdout).truncated, true);
});

test('bundled font verification requires an affirmative font grant and checks the entire license for restrictions', (t) => {
  const mit = 'Permission is hereby granted, free of charge, to anyone obtaining a copy of this software to deal in it without restriction.';
  const cases = {
    'app-mit': [`MIT License for application source code\n${mit}\nFont files are documented separately.`, false],
    'app-font-picker': [`MIT License (font picker application source only).\n${mit}\nBundled font files are excluded.`, false],
    'app-font-picker-title': [`MIT License (font picker application)\n${mit}`, false],
    'app-apache': ['Apache License\nVersion 2.0\nEach Contributor hereby grants to You a perpetual copyright license to reproduce and distribute the Work.', false],
    'font-jargon': ['Font Software and Reserved Font Name. See the distributor for details.', false],
    'header-only': ['SIL OPEN FONT LICENSE Version 1.1', false],
    ...Object.fromEntries([
      'Personal use only', 'For personal use', 'Non-commercial', 'noncommercial',
      'Commercial use prohibited', 'No commercial use', 'Not for commercial use', 'Trial only', 'Demo only',
      'Use in apps requires a separate license', 'Obtain a separate commercial license',
      'Bundled font files are excluded', 'Fonts are excluded', 'This agreement excludes font files',
    ].map((restriction, i) => [`restriction-${i}`, [`Mystery Font\n${oflGrant}\n${' '.repeat(4100)}\n${restriction}.`, false]])),
    'ofl': [oflGrant, true],
    'ofl-other-family': [`Copyright 2024 The Inter Project Authors\n${oflGrant}`, true],
    'ofl-similar-family': [`Mystery Sans is licensed under the SIL Open Font License.\n${oflGrant}`, true],
    'ofl-names-family': [`Copyright 2024 The Mystery Project Authors (https://example.test/mystery)\n${oflGrant}`, true, true],
    'ofl-covers-family': [`This license covers the Mystery font.\n${oflGrant}`, true, true],
    'font-mit': [`MIT license for the bundled fonts\n${mit}`, true],
    'font-apache': ['These fonts are licensed under the Apache License, Version 2.0.', true],
    'ufl': ['Ubuntu Font Licence Version 1.0\nPermission is hereby granted, free of charge, to propagate the Font Software.', true],
    'ipa': ['IPA Font License Agreement v1.0\nThe Licensor grants to the Recipient a license to use the Licensed Program for commercial or non-commercial purposes.', true],
  };
  const root = fixture(t, Object.fromEntries(Object.entries(cases).flatMap(([folder, [license]]) => [
    [`${folder}/LICENSE.txt`, license],
    [`${folder}/Inter.woff2`, 'mock'],
    [`${folder}/Mystery.ttf`, 'mock'],
  ])));
  const findings = new Map(scanFonts(root).findings.map(({ file, rule, severity }) => [file, [rule, severity]]));
  for (const [folder, [, valid, coversMystery]] of Object.entries(cases)) {
    assert.deepEqual(findings.get(`${folder}/Inter.woff2`), valid ? undefined : ['font-version-verify', 'medium'], folder);
    assert.deepEqual(findings.get(`${folder}/Mystery.ttf`), coversMystery
      ? ['font-unknown', 'medium'] : ['font-unverified-local-binary', 'high'], folder);
  }
});

test('LXGW Neo XiHei and its Chinese alias require IPA review independently of LXGW WenKai', (t) => {
  const root = fixture(t, {
    'fonts/LXGWNeoXiHei-Regular.ttf': 'mock',
    'fonts/LICENSE.md': oflGrant,
    'fonts.css': '.title { font-family: "霞鹜新晰黑", "LXGW WenKai", serif; }',
  });
  const { findings, summary } = scanFonts(root);
  assert.deepEqual(summary.whitelistMatchedFonts, ['LXGW WenKai']);
  assert.deepEqual(findings.map(({ font, rule }) => [font, rule]), [
    ['LXGWNeoXiHei', 'font-version-verify'],
    ['霞鹜新晰黑', 'font-version-verify'],
  ]);
  for (const { detail } of findings) {
    assert.match(detail, /IPA Font License 1\.0.*commercial use.*Articles 2 and 3.*embedding/);
  }
});

test('font scanning preserves markup URLs and ignores quoted declarations and template comments', (t) => {
  const root = fixture(t, {
    'page.html': [
      '<p>// documentation example</p><link href=//use.typekit.net/example.css>',
      `<div title='example style="font-family: Gotham"'>No style</div>`,
      '<script>// <link href=//fast.fonts.net/commented.css>\n</script>',
    ].join('\n'),
    'card.vue': '<template><p>// docs</p><link href=//p.typekit.net/example.css></template>',
    'card.svelte': '<p>// docs</p><link href=//cloud.typography.com/example.css>',
    'layout.xml': '<layout>// docs <link href=//fast.fonts.net/real.css /></layout>',
    'style.css': '.hint::before { content: "font-family: Gotham; --font-display: Gotham;"; font-family: "Inter"; }',
    'style.scss': '// font-family: Proxima Nova;\n.real { font-family: "DM Sans"; }',
    'styled.ts': [
      "const example = 'fontFamily: \"Gotham\"';",
      'const style = css`/* font-family: Gotham; */ content: "font-family: Gotham;"; font-family: JetBrains Mono;`;',
    ].join('\n'),
  });
  const { findings, summary } = scanFonts(root);
  assert.deepEqual(summary.whitelistMatchedFonts, ['DM Sans', 'Inter', 'JetBrains Mono']);
  assert.deepEqual(findings.map(({ file, rule }) => [file, rule]), [
    ['card.svelte', 'font-external-cdn-risk'],
    ['card.vue', 'font-external-cdn-risk'],
    ['layout.xml', 'font-external-cdn-risk'],
    ['page.html', 'font-external-cdn-risk'],
  ]);
});

test('Vue and Svelte style bindings report real fontFamily declarations', (t) => {
  const root = fixture(t, {
    'card.vue': [
      `<div :style="{ fontFamily: 'Gotham' }">Title</div>`,
      `<div v-bind:style="{ fontFamily: 'Inter' }">Clean</div>`,
      `<div title="{ fontFamily: 'Gotham' }">Example</div>`,
    ].join('\n'),
    'card.svelte': [
      `<div style={{ fontFamily: 'Proxima Nova' }}>Title</div>`,
      `<div style={ { /* fontFamily: 'Gotham' */ fontFamily: 'Inter' } }>Clean</div>`,
      `<div title={ { fontFamily: 'Proxima Nova' } }>Example</div>`,
    ].join('\n'),
  });
  const { findings, summary } = scanFonts(root);
  assert.deepEqual(summary.whitelistMatchedFonts, ['Inter']);
  assert.deepEqual(findings.map(({ file, line, font, severity }) => [file, line, font, severity]), [
    ['card.svelte', 1, 'Proxima Nova', 'high'],
    ['card.vue', 1, 'Gotham', 'high'],
  ]);
});

test('native line comments and CSS template interpolations cannot introduce font findings', (t) => {
  const root = fixture(t, {
    ...Object.fromEntries(['swift', 'kt', 'kts', 'dart', 'java', 'm', 'mm'].map((ext) => [
      `comment.${ext}`,
      '// fontFamily = "Proxima Nova"; https://use.typekit.net/comment.css',
    ])),
    'View.swift': '// let titleFont = Font.custom("Gotham", size: 16)\nlet titleFont = Font.custom("Inter", size: 16)',
    'View.kt': '// val fontFamily = "Gotham"\nval fontFamily = "DM Sans"',
    'View.dart': '// TextStyle(fontFamily: "Gotham");\nTextStyle(fontFamily: "JetBrains Mono");',
    'styled.ts': [
      'const style = css`${(() => {',
      '  // font-family: Gotham; }',
      '  /* --font-display: Proxima Nova; } */',
      '  return `ignored ${{ label: "}" }.label}`;',
      '})()} .real { font-family: Roboto; }`;',
    ].join('\n'),
  });
  const { findings, summary } = scanFonts(root);
  assert.deepEqual(findings, []);
  assert.deepEqual(summary.whitelistMatchedFonts, ['DM Sans', 'Inter', 'JetBrains Mono', 'Roboto']);
});

test('Tailwind font stacks support static strings, arrays, and --font-display', (t) => {
  const root = fixture(t, {
    'tailwind.config.js': "export default { theme: { fontFamily: { sans: 'Gotham, sans-serif', mono: ['JetBrains Mono', 'monospace'] } } };",
    'theme.css': '@theme { --font-display: "Proxima Nova", serif; --font-sans: Inter, sans-serif; }\n@font-face { font-family: Inter; font-display: swap; }',
  });
  const { findings, summary } = scanFonts(root);
  assert.deepEqual(summary.whitelistMatchedFonts, ['Inter', 'JetBrains Mono']);
  assert.deepEqual(findings.map(({ font, rule }) => [font, rule]), [
    ['Gotham', 'font-restricted-or-paid'],
    ['Proxima Nova', 'font-restricted-or-paid'],
  ]);
});

test('visual markup checks honor JS strings, template text, comments and top-level attributes', (t) => {
  const root = fixture(t, {
    'page.html': [
      '<p>// documentation example</p><img src="/informative.png">',
      '<img src="/photo.png" alt="Photo" title="Example alt={undefined}">',
      '<img src="/other.png" title="Example alt=present">',
      '<p title="Example <button class=\'size-6\'>🚀</button>">Prose</p>',
      '<!-- <img src="/comment.png"><button class="size-6">🚀</button> -->',
      '<script>const example = \'Example: <img src="/demo.png"><button class="size-6">🚀</button>\';</script>',
    ].join('\n'),
    'view.tsx': [
      'const example = \'Example: <img src="/demo.png"><button class="size-6">🚀</button>\';',
      '// <img src="/comment.png"><button class="size-6">🚀</button>',
      'export const View = () => <>',
      '  {/* <img src="/comment.png"/> */}',
      '  <img alt="Photo" title={{ nested: { alt: undefined } }} />',
      '  <img title={{ nested: { alt: "Example" } }} />',
      '  <button className="size-6" title={"🚀"}>Don\'t // stop</button>',
      '  {active && <img src="/real.png" />}',
      '</>;',
      'const comparison = left<Example>right;',
      'const escapedQuote = /"/;',
      'const exampleAgain = \'Example: <img src="/demo.png">\';',
    ].join('\n'),
    'view.ts': 'export const example = "Example: <img src=\'/demo.png\'><button>🚀</button>";',
    'view.js': [
      'export const example = `Example: <img src="/demo.png"><button>🚀</button>`;',
      'export const render = () => /* real element */ <img src="/real.png" />;',
    ].join('\n'),
  });
  const { findings } = scanVisual(root);
  assert.deepEqual(findings.map(({ file, line, rule }) => [file, line, rule]), [
    ['page.html', 1, 'img-missing-alt'],
    ['page.html', 3, 'img-missing-alt'],
    ['view.js', 2, 'img-missing-alt'],
    ['view.tsx', 6, 'img-missing-alt'],
    ['view.tsx', 7, 'small-hit-target'],
    ['view.tsx', 8, 'img-missing-alt'],
  ]);
});

test("JSX inside attribute expressions is audited without contributing the enclosing element's text", (t) => {
  const root = fixture(t, {
    'view.tsx': [
      'export const View = () => <>',
      '  <Card cover={<img src="/cover.png" />} />',
      '  <Card cover={ok ? <Frame content={<img src="/nested.png" />} /> : "<img src=\'/example.png\'/>"} />',
      '  <Card {...{ cover: <img src="/decorative.png" alt="" /> }} />',
      '  <button><Card icon={<span>Don\'t 🚀</span>} />Send</button>',
      '  <Card cover={<button>🚀 Send</button>} />',
      '</>;',
    ].join('\n'),
  });
  assert.deepEqual(scanVisual(root).findings.map(({ line, rule }) => [line, rule]), [
    [2, 'img-missing-alt'],
    [3, 'img-missing-alt'],
    [6, 'emoji-as-ui-icon'],
  ]);
});

test('image alt shorthand and null bindings follow the Svelte and Vue template syntax', (t) => {
  const root = fixture(t, {
    'card.svelte': [
      '<p>// docs</p><img src="/photo.png" {alt}>',
      '<img src="/missing.png" title="{alt}">',
      '<img src="/also-missing.png" {title}>',
    ].join('\n'),
    'card.vue': [
      '<template>',
      '<p>// docs</p><img src="/photo.png" :alt="description">',
      '<img src="/decorative.png" alt="">',
      ...[':alt', 'v-bind:alt'].flatMap((binding) => ['null', 'undefined'].map((value) => `<img ${binding}="${value}">`)),
      '<img v-bind:alt="message">',
      '</template>',
    ].join('\n'),
  });
  assert.deepEqual(scanVisual(root).findings.map(({ file, line, rule }) => [file, line, rule]), [
    ...[2, 3].map((line) => ['card.svelte', line, 'img-missing-alt']),
    ...[4, 5, 6, 7].map((line) => ['card.vue', line, 'img-missing-alt']),
  ]);
});

test('null, undefined and false alt bindings are audited after comments are stripped', (t) => {
  const root = fixture(t, {
    'card.vue': [
      '<img :alt="/* placeholder */ null">',
      '<img v-bind:alt="// placeholder\nundefined">',
      '<img :alt="false /* placeholder */">',
      `<img :alt="'null /* literal text */'">`,
    ].join('\n'),
    'card.tsx': [
      'export const Card = () => <>',
      '  <img alt={/* placeholder */ null} />',
      '  <img alt={// placeholder',
      '    undefined} />',
      '  <img alt={false /* placeholder */} />',
      '  <img alt={"null /* literal text */"} />',
      '</>;',
    ].join('\n'),
  });
  assert.deepEqual(scanVisual(root).findings.map(({ file, line, rule }) => [file, line, rule]), [
    ...[2, 3, 5].map((line) => ['card.tsx', line, 'img-missing-alt']),
    ...[1, 2, 4].map((line) => ['card.vue', line, 'img-missing-alt']),
  ]);
});

test('inline contrast parses top-level declarations, cascade and only supported font sizes', (t) => {
  const root = fixture(t, {
    'page.html': [
      '<p style="color: #999; background: rgb(240, 240, 240)">Flag RGB</p>',
      '<p style="color: #000 !important; color: #fff; background: #fff">Important foreground passes</p>',
      '<p style="color: #000; background-color: #000 !important; background: #fff">Important background fails</p>',
      '<p style="color: #888; background: white; font-size: 20px; font-weight: 700; font-weight: 400">Normal weight</p>',
      '<p style="color: #888; background: white; font-size: 20px; font-weight: 700 !important; font-weight: 400">Bold passes</p>',
      ...['24%', '24vw', '24ch', '24', '24pxx'].map((size) => `<p style="color: #888; background: white; font-size: ${size}">Unknown size</p>`),
      ...['24px', '1.5rem', '1.5em', '18pt'].map((size) => `<p style="color: #888; background: white; font-size: ${size}">Large text passes</p>`),
      '<p style="color: #888; background: white; font-size: 12px ! important; font-size: 24px">Important size fails</p>',
      '<p style="content: \'hello; color: white;\'; color: black; background: white">String passes</p>',
    ].join('\n'),
    'page.tsx': [
      'export const Page = () => <>',
      '<p style={{ color: "rgb(136, 136, 136)", backgroundColor: "white", fontSize: 24 }}>Large text passes</p>',
      '<p style={{ color: "#888", backgroundColor: "white", fontSize: "24" }}>String size is unknown</p>',
      '<p style={{ color: "black", "--text": "another, color: white", backgroundColor: "white" }}>String passes</p>',
      '<p sx={{ color: "#888", bgcolor: "white", fontSize: 20, fontWeight: 700, /* reset weight */ fontWeight: 400 }}>Normal weight</p>',
      '</>;',
    ].join('\n'),
  });
  const { findings } = scanVisual(root);
  assert.deepEqual(findings.map(({ file, line, rule, severity }) => [file, line, rule, severity]), [
    ...[1, 3, 4, 6, 7, 8, 9, 10, 15].map((line) => ['page.html', line, 'low-contrast-text', 'high']),
    ...[3, 5].map((line) => ['page.tsx', line, 'low-contrast-text', 'high']),
  ]);
  assert.match(findings[0].detail, /rgb\(240, 240, 240\)/);
});

test('contrast cascade skips invalid colors and expands font shorthand in declaration order', (t) => {
  const root = fixture(t, {
    'page.html': [
      '<p style="color: #fff; background: #fff; color: 123 !important">Invalid foreground</p>',
      '<p style="color: #fff; background-color: #fff; background-color: bogus">Invalid background</p>',
      '<p style="color: #fff; background: #fff; color: var(--ink)">Unresolved valid override</p>',
      '<p style="color: #888; background: #fff; font-size: 24px; font: 14px sans-serif">Shorthand reduces size</p>',
      '<p style="color: #888; background: #fff; font-weight: 700; font: 20px sans-serif">Shorthand resets weight</p>',
      '<p style="color: #888; background: #fff; font: italic 700 20px / 1.25 sans-serif">Shorthand sets bold</p>',
      '<p style="color: #888; background: #fff; font-size: 24px !important; font: 14px sans-serif">Important longhand wins</p>',
      '<p style="color: #888; background: #fff; font: 14px sans-serif !important; font-size: 24px">Important shorthand wins</p>',
      '<p style="color: #888; background: #fff; font-size: 24px; font: 14px">Invalid shorthand is ignored</p>',
    ].join('\n'),
    'styles.css': '.test { color: #fff; background: #fff; color: 123; }',
  });
  const { findings } = scanVisual(root);
  assert.deepEqual(findings.map(({ file, line, severity }) => [file, line, severity]), [
    ...[1, 2, 4, 5, 8].map((line) => ['page.html', line, 'high']),
    ['styles.css', 1, 'high'],
  ]);
  assert.match(findings[0].detail, /\b1\.00:1\b/);
});

test('Tailwind overrides resolve known colors and invalidate both shaded and unshaded defaults for unknowns', (t) => {
  const root = fixture(t, {
    'theme.css': [
      '@theme {',
      '  --color-gray-300: #ddd; --color-gray-300: oklch(0 0 0);',
      '  --color-slate-300: var(--missing);',
      '  --color-gray-900: var(--ink);',
      '  --color-white: rgb(0, 0, 0);',
      '  --color-black: var(--unresolved);',
      '  --color-mid-blue-300: var(--missing, hsl(0, 0%, 95%));',
      '}',
      ':root { --ink: var(--light); --light: #ddd; }',
    ].join('\n'),
    'page.html': [
      '<p class="text-gray-300 bg-[#fff]">Unknown OKLCH</p>',
      '<p class="text-slate-300 bg-[#fff]">Unknown var</p>',
      '<p class="text-gray-900 bg-[#fff]">Resolved alias fails</p>',
      '<p class="text-[#000] bg-white">White overridden to black fails</p>',
      '<p class="text-black bg-[#000]">Black overridden to unknown</p>',
      '<p class="text-mid-blue-300 bg-[#fff]">Resolved fallback fails</p>',
      '<p class="text-[#fff] bg-white dark:text-black dark:bg-white">Unknown dark color replaces base white</p>',
      '<p class="text-gray-900 text-gray-300 bg-[#fff]">Unknown foreground overrides earlier utility</p>',
    ].join('\n'),
  });
  const contrast = scanVisual(root).findings.filter(({ rule }) => rule === 'low-contrast-text');
  assert.deepEqual(contrast.map(({ line, severity }) => [line, severity]), [[3, 'high'], [4, 'high'], [6, 'high']]);
});

test('Tailwind wildcard resets clear only their namespace and explicit root colors win', (t) => {
  const page = [
    '<p class="text-[#111827] bg-gray-900">Removed default or earlier gray</p>',
    '<p class="text-[#fff] bg-gray-300">Restored gray</p>',
    '<p class="text-[#000] bg-white">Root overrides theme white</p>',
    '<p class="text-[#0f172a] bg-slate-900">Slate default</p>',
    '<p class="text-[#000] bg-brand">Root overrides unshaded custom color</p>',
  ].join('\n');
  for (const [reset, expected] of [['--color-*', [2, 3, 5]], ['--color-gray-*', [2, 3, 4, 5]]]) {
    const root = fixture(t, {
      'page.html': page,
      'theme.css': [
        ':root { --color-white: var(--surface); --surface: #000; --color-brand: #000; }',
        '@theme { --color-gray-900: #111827; }',
        `@theme { ${reset}: initial; --color-gray-300: #fff; --color-white: #fff; --color-brand: #fff; }`,
      ].join('\n'),
    });
    const contrast = scanVisual(root).findings.filter(({ rule }) => rule === 'low-contrast-text');
    assert.deepEqual(contrast.map(({ line, severity }) => [line, severity]), expected.map((line) => [line, 'high']), reset);
  }
});

test('nested stylesheet blocks retain parent declarations without inheriting child declarations', (t) => {
  const root = fixture(t, {
    'styles.scss': [
      '.parent {',
      '  color: #888;',
      '  &:hover { color: #000; background: #fff; }',
      '  background: #fff;',
      '}',
      '.clean {',
      '  color: #000;',
      '  .child { color: #999; background: #fff; }',
      '  background: #fff;',
      '}',
    ].join('\n'),
  });
  const findings = scanVisual(root).findings.map(({ line, rule }) => [line, rule]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(findings, [[2, 'low-contrast-text'], [8, 'low-contrast-text']]);
});

test('dark Tailwind typography overrides size and weight independently', (t) => {
  const root = fixture(t, {
    'page.html': [
      '<p class="text-[#888] bg-white text-2xl dark:text-sm dark:bg-white">Dark size fails</p>',
      '<p class="text-[#888] bg-white text-sm dark:text-2xl">Base size fails</p>',
      '<p class="text-[#888] bg-white text-xl font-bold dark:font-normal">Dark weight fails</p>',
      '<p class="text-[#888] bg-white text-xl font-normal dark:font-bold">Base weight fails</p>',
      '<p class="text-[#888] bg-white text-2xl dark:font-normal dark:bg-white">Large in both modes passes</p>',
      '<p class="text-[#888] bg-white text-2xl dark:!text-sm dark:text-2xl">Dark important v3 size fails</p>',
      '<p class="text-[#888] bg-white text-xl font-bold dark:font-normal! dark:font-bold">Dark important v4 weight fails</p>',
      '<p class="text-[#888] bg-white text-2xl dark:text-sm!">Dark important v4 size fails</p>',
      '<p class="text-[#888] bg-white text-xl font-bold dark:!font-normal">Dark important v3 weight fails</p>',
    ].join('\n'),
  });
  const contrast = scanVisual(root).findings.filter(({ rule }) => rule === 'low-contrast-text');
  assert.deepEqual(contrast.map(({ line, detail }) => [line, detail.startsWith('Dark-mode')]), [
    [1, true], [2, false], [3, true], [4, false], [6, true], [7, true], [8, true], [9, true],
  ]);
});

test('UI emoji findings preserve flags, keycaps and complete ZWJ sequences while ignoring VS15', (t) => {
  const root = fixture(t, {
    'page.html': '<button>🇨🇳 1️⃣ 👩🏽‍💻</button>\n<span class="badge">#⃣</span>\n<a href="/">↗︎ © 1 # *</a>',
  });
  const { findings } = scanVisual(root);
  assert.deepEqual(findings.map(({ line, rule, detail }) => [line, rule, /\((.*?)\)/.exec(detail)?.[1]]), [
    [1, 'emoji-as-ui-icon', '🇨🇳 1️⃣ 👩🏽‍💻'],
    [2, 'emoji-as-ui-icon', '#⃣'],
  ]);
});

test('fixed border-box hit targets still need adequate dimensions despite padding', (t) => {
  const root = fixture(t, {
    'page.html': [
      '<button class="size-6 p-3 box-border">Explicit border box</button>',
      '<button class="w-6 h-6 px-3 py-3">Default border box</button>',
      '<button class="size-6 p-3 min-w-8 min-h-[32px]">Adequate minima</button>',
      '<button class="size-6 p-3 min-w-8">Only width exempted</button>',
      '<button class="size-6 p-3 box-content">Content box grows</button>',
      '<button class="size-6 px-3 box-content">Only width grows</button>',
      '<button class="size-6 p-6 box-border">Padding exceeds the declared dimensions</button>',
      '<button class="size-6 p-6">Default border box has the same floor</button>',
      '<button class="size-6 pl-6 pr-3 pt-1 pb-6 box-border">Width meets the floor, height does not</button>',
    ].join('\n'),
  });
  const { findings } = scanVisual(root);
  assert.deepEqual(findings.map(({ line, rule, detail }) => [line, rule, /\((.*?)\)/.exec(detail)?.[1]]), [
    [1, 'small-hit-target', 'width:24px, height:24px'],
    [2, 'small-hit-target', 'width:24px, height:24px'],
    [4, 'small-hit-target', 'height:24px'],
    [6, 'small-hit-target', 'height:24px'],
    [9, 'small-hit-target', 'height:28px'],
  ]);
});

test('scan-visual flags bare unstyled status/alert regions at low severity without false positives', (t) => {
  const root = fixture(t, {
    'Banner.tsx': [
      'const P = ({ children }: { children: string }) => <p>{children}</p>;',
      'export function Banner({ msg, props }: { msg: string; props: Record<string, unknown> }) {',
      '  return (',
      '    <>',
      '      <div role="status">{/* show */ msg}{/* end */}</div>',
      '      <p role={"alert"}>{msg}</p>',
      '      <div role={`status`} hidden={false}>{msg}</div>',
      '      <div role="status">{/* only comment */}</div>',
      '      <div role="status"></div>',
      '      <div role="status" />',
      '      <P role="status">Custom component</P>',
      '      <div role="status" className="sr-only">{msg}</div>',
      '      <div role="alert" style={{ padding: 8 }}>{msg}</div>',
      '      <div role="status" {...props}>{msg}</div>',
      '      <div role="status" data-slot="banner">{msg}</div>',
      '      <div role="status" hidden>{msg}</div>',
      '      <div role="status" aria-hidden={"true"}>{msg}</div>',
      '    </>',
      '  );',
      '}',
    ].join('\n'),
    'App.vue': [
      '<template>',
      '  <div :role="\'status\'">{{ msg }}</div>',
      '  <div role="alert">Scoped alert styled</div>',
      '  <div role="status" v-bind="{ class: \'p-4\' }">{{ msg }}</div>',
      '  <p role="status" :id="\'banner\'">Styled via bound id</p>',
      '  <div role="status" :hidden="true">{{ msg }}</div>',
      '  <div role="status" :aria-hidden="true">{{ msg }}</div>',
      '</template>',
      '<style scoped>[role="alert"] { padding: 8px; }</style>',
    ].join('\n'),
    'Card.svelte': [
      '<script>let style = "padding: 8px";</script>',
      '<div role="status" {style}>Saved</div>',
      '<div role="alert">Scoped alert in Card.svelte</div>',
      '<style>[role="alert"] { padding: 8px; }</style>',
    ].join('\n'),
    'Other.svelte': '<div role="alert">Unstyled alert in neighbor</div>',
    'page.html': '<style>:global([role="status"]) { padding: 8px; }</style><div role="status" hidden="until-found">Hidden HTML</div>',
    'styles.css': [
      '.scoped-only [role="status"] { padding: 8px; }',
      '@media print { [role="status"] { padding: 8px; } }',
      '@supports not (display: block) { [role="status"] { padding: 8px; } }',
      ':not(.a, [role="status"], .b) { padding: 8px; }',
      '[data-label="a,[role=status],b"] { padding: 8px; }',
      '[role="STATUS"] { padding: 8px; }',
      '[role="status"] { @debug "; @apply p-2"; }',
    ].join('\n'),
  });
  const report = scanVisual(root);
  const hits = report.findings.filter(({ rule }) => rule === 'unstyled-status-region');
  assert.deepEqual(hits.map(({ file, line, severity }) => [file, line, severity]), [
    ['App.vue', 2, 'low'],
    ['Banner.tsx', 5, 'low'],
    ['Banner.tsx', 6, 'low'],
    ['Banner.tsx', 7, 'low'],
    ['Other.svelte', 1, 'low'],
  ]);
  const strictCli = spawnSync(process.execPath, [visualScript, root, '--strict', '--json'], { encoding: 'utf8' });
  assert.equal(strictCli.status, 0, strictCli.stderr);

  const styledByCss = fixture(t, {
    'styles.css': '@layer components { [role="status"] { @apply block p-2; } }\n[role="ALERT" i] { padding: 8px; }',
    'page.html': '<div role="status">Saved</div>\n<div role="alert">Warn</div>\n<p role="alert">Also styled</p>',
  });
  assert.deepEqual(scanVisual(styledByCss).findings.filter(({ rule }) => rule === 'unstyled-status-region'), []);
});
