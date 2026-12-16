import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { scanVisual } from '../skills/preflight-visual/scripts/scan-visual.mjs';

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

test('raw-error-code-leak blocks only bare JSX child properties, including optional chains', (t) => {
  const root = fixture(t, {
    'View.tsx': [
      'export const View = () => <>',
      '  <p>{error.code}</p>',
      '  <p>{err?.code}</p>',
      '  <p>{item.errorCode}</p>',
      '  <p>{state?.errorCode}</p>',
      '  <p>{/* direct */ error?.code}</p>',
      '  {active && <span>{err.code}</span>}',
      "  <p>{error.code === 'ERR_TIMEOUT' ? '超时' : '重试'}</p>",
      '  <p>{formatError(error.code)}</p>',
      '  <p>{messages[item.errorCode]}{order.code}</p>',
      '  <p data-code={error.code} title={item.errorCode} {...props} />',
      '  <code><b>{error.code}</b></code><pre>{err?.code}</pre>',
      '  {/* <p>{error.code}</p> */}',
      '</>;',
    ].join('\n'),
  });
  const cli = spawnSync(process.execPath, [visualScript, root, '--json', '--strict'], { encoding: 'utf8' });
  assert.equal(cli.status, 1, cli.stderr);
  const report = JSON.parse(cli.stdout);
  assert.deepEqual(report.findings.map(({ line, rule, severity }) => [line, rule, severity]),
    [2, 3, 4, 5, 6, 7].map((line) => [line, 'raw-error-code-leak', 'high']));
  assert.match(report.findings[0].detail, /error\.code/);
});

test('raw-error-code-leak prompts review of visible HTML and JSX literals without failing strict', (t) => {
  const suffixes = ['UNAVAILABLE', 'FAILED', 'FAILURE', 'TIMEOUT', 'DENIED', 'INVALID',
    'EXCEEDED', 'ERROR', 'REFUSED', 'REJECTED', 'EXPIRED', 'NOT_FOUND'];
  const root = fixture(t, {
    'page.html': [
      '<!-- ERR_TIMEOUT --><p data-ERR_TEST="ERR_TIMEOUT">OPENAI_API_KEY UTF_8 HTTP_200 API_KEY</p>',
      '<code><em>ERR_TIMEOUT</em></code><PRE>CODEX_MANAGED_EXEC_UNAVAILABLE</PRE>',
      '<script>const code = "ERR_TIMEOUT";</script><style>.ERR_TIMEOUT {}</style>',
      '<p>MY_ERR_EXAMPLE lower_TIMEOUT ERR_foo TASK_FAILED_LATER</p>',
      '<p>错误：ERR_42</p>',
      ...suffixes.map((suffix) => `<p><b>结果</b> TASK_${suffix}.</p>`),
    ].join('\n'),
    'view.jsx': [
      'const example = "<div>ERR_TIMEOUT</div>";',
      'export const View = () => <>',
      '  <p>CODEX_MANAGED_EXEC_UNAVAILABLE</p>',
      "  <p>{'ERR_TIMEOUT'}</p>",
      '  <p title="ERR_TIMEOUT" data-code={"ERR_EXAMPLE"}>OPENAI_API_KEY</p>',
      '  <code>CODEX_MANAGED_EXEC_UNAVAILABLE</code><pre><b>ERR_TIMEOUT</b></pre>',
      '  {/* ERR_TIMEOUT */}',
      '</>;',
    ].join('\n'),
  });
  const cli = spawnSync(process.execPath, [visualScript, root, '--strict', '--json'], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  const report = JSON.parse(cli.stdout);
  assert.deepEqual(report.summary.byRule, { 'raw-error-code-leak': suffixes.length + 3 });
  assert.deepEqual(report.findings.map(({ file, line, severity }) => [file, line, severity]), [
    ['page.html', 5, 'medium'],
    ...suffixes.map((_, index) => ['page.html', 6 + index, 'medium']),
    ['view.jsx', 3, 'medium'],
    ['view.jsx', 4, 'medium'],
  ]);
  assert.match(report.findings.at(-2).detail, /CODEX_MANAGED_EXEC_UNAVAILABLE/);
});

test('raw-error-code-leak recognizes direct notification arguments in executable script only', (t) => {
  const root = fixture(t, {
    'a.ts': [
      "toast.error('ERR_TIMEOUT');",
      'toast.error(err.code);',
      'toast.warning(state?.errorCode, { duration: 1000 });',
      'message.error(error?.code);',
      'notification.error("CODEX_MANAGED_EXEC_UNAVAILABLE");',
      'alert(`ERR_EXAMPLE`);',
      "console.error('ERR_TIMEOUT'); logger.error(err.code); logger.alert(error.code);",
      "throw new Error('ERR_TIMEOUT');",
      "enum Status { TIMEOUT = 'ERR_TIMEOUT' }",
      "const labels = { ERR_TIMEOUT: '超时', fallback: 'ERR_UNAVAILABLE' };",
      "toast.error(formatError(err.code)); alert(labels[error.code]);",
      "message.error(err.code === 'ERR_TIMEOUT' ? '超时' : '重试');",
      "toast.error('ERR_TIMEOUT' + description); toast.error(err.code || '重试');",
      "toast.error('OPENAI_API_KEY'); toast.error(order.code);",
      "const example = \"toast.error('ERR_TIMEOUT')\";",
      'const re = /toast.error(err.code)/;',
      "/* alert('ERR_TIMEOUT') */ // toast.error(err.code)",
    ].join('\n'),
    'b.js': 'alert(/* raw */ item.errorCode);',
    'c.jsx': 'const View = () => <button onClick={() => toast.error(error.code)}>Save</button>;',
    'd.tsx': [
      "const hint = <span title=\"alert(err.code)\">toast.error(err.code)</span>;",
      "const notify = () => toast.error('ERR_TIMEOUT');",
    ].join('\n'),
  });
  const report = scanVisual(root);
  assert.deepEqual(report.summary.byRule, { 'raw-error-code-leak': 9 });
  assert.deepEqual(report.findings.map(({ file, line, severity }) => [file, line, severity]), [
    ...[1, 2, 3, 4, 5, 6].map((line) => ['a.ts', line, 'high']),
    ['b.js', 1, 'high'], ['c.jsx', 1, 'high'], ['d.tsx', 2, 'high'],
  ]);
});

test('raw-error-code-leak keeps TSX generics, template expressions and identifier boundaries separate', (t) => {
  const root = fixture(t, {
    'view.tsx': [
      'const notify = <T extends object>(value: T) => alert(err.code);',
      'const labels = { timeout: "ERR_TIMEOUT" };',
      '自定义alert(err.code); mytoast.error(err.code);',
      'const example = `toast.error(err.code)`;',
      'const rendered = `${toast.error(error.code)}`;',
      'const view = <p>{记录.errorCode}{"错误：ERR_TIMEOUT"}</p>;',
      'const mapped = <p>{`错误：${formatError(error.code)}`}</p>;',
    ].join('\n'),
  });
  const report = scanVisual(path.join(root, 'view.tsx'));
  assert.equal(report.filesScanned, 1);
  assert.deepEqual(report.findings.map(({ file, line, rule, severity }) => [file, line, rule, severity]), [
    ['view.tsx', 1, 'raw-error-code-leak', 'high'],
    ['view.tsx', 5, 'raw-error-code-leak', 'high'],
    ['view.tsx', 6, 'raw-error-code-leak', 'high'],
    ['view.tsx', 6, 'raw-error-code-leak', 'medium'],
  ]);
});

test('raw-error-code-leak checks prompts in both ES and CommonJS modules', (t) => {
  const source = "toast.error(err.code);\nalert('ERR_TIMEOUT');";
  const root = fixture(t, { 'a.mjs': source, 'b.cjs': source });
  const cli = spawnSync(process.execPath, [visualScript, root, '--strict', '--json'], { encoding: 'utf8' });
  assert.equal(cli.status, 1, cli.stderr);
  const { findings } = JSON.parse(cli.stdout);
  assert.deepEqual(findings.map(({ file, line, rule, severity }) => [file, line, rule, severity]), [
    ['a.mjs', 1, 'raw-error-code-leak', 'high'],
    ['a.mjs', 2, 'raw-error-code-leak', 'high'],
    ['b.cjs', 1, 'raw-error-code-leak', 'high'],
    ['b.cjs', 2, 'raw-error-code-leak', 'high'],
  ]);
});

test('raw-error-code-leak scans inline scripts at their original lines without treating them as visible text', (t) => {
  const root = fixture(t, {
    'a.vue': '<template><p>Retry</p></template>\n<script setup>toast.error(error.code)</script>',
    'b.svelte': [
      '<script lang="ts">',
      '  const example = "toast.error(err.code)"; // alert("ERR_TIMEOUT")',
      '  const pattern = /alert(err.code)/;',
      '  alert("ERR_TIMEOUT");',
      '</script>',
    ].join('\n'),
    'c.html': [
      '<script>const label = "ERR_TIMEOUT"; /* toast.error(err.code) */</script>',
      '<SCRIPT type="module">',
      "  alert('ERR_EXAMPLE');",
      '</SCRIPT>',
      '<p>toast.error(err.code)</p>',
      '<p>ERR_TIMEOUT</p>',
    ].join('\n'),
    'd.htm': "<script>alert('ERR_TIMEOUT')</script><script>toast.error(err.code)</script>",
    'e.xml': "<script>alert('ERR_TIMEOUT')</script>",
  });
  const { findings } = scanVisual(root);
  assert.deepEqual(findings.map(({ file, line, severity, rule }) => [file, line, severity, rule]), [
    ['a.vue', 2, 'high', 'raw-error-code-leak'],
    ['b.svelte', 4, 'high', 'raw-error-code-leak'],
    ['c.html', 3, 'high', 'raw-error-code-leak'],
    ['c.html', 6, 'medium', 'raw-error-code-leak'],
    ['d.htm', 1, 'high', 'raw-error-code-leak'],
    ['d.htm', 1, 'high', 'raw-error-code-leak'],
  ]);
  assert.equal(findings[1].snippet, 'alert("ERR_TIMEOUT");');
  assert.match(findings[4].detail, /alert/);
  assert.match(findings[5].detail, /toast\.error/);
});

test('raw-error-code-leak distinguishes JSX components from native hidden and code elements', (t) => {
  const files = ['a.js', 'b.jsx', 'c.ts', 'd.tsx', 'e.mjs', 'f.cjs'];
  const source = [
    'const view = <>',
    '  <Title>{error.code}</Title>',
    '  <Title>CODEX_MANAGED_EXEC_UNAVAILABLE</Title>',
    '  <Code>{err.code}</Code><Pre>ERR_TIMEOUT</Pre>',
    '  <Script>ERR_TIMEOUT</Script><Style>{error.code}</Style>',
    '  <title>{error.code} ERR_TIMEOUT</title>',
    '  <code><Title>{error.code}</Title>ERR_TIMEOUT</code>',
    '  <pre>ERR_TIMEOUT</pre><script>{error.code}</script><style>ERR_TIMEOUT</style>',
    '  <Title><code>{error.code}</code>{error.code}</Title>',
    '</>;',
  ].join('\n');
  const root = fixture(t, Object.fromEntries(files.map((file) => [file, source])));
  for (const file of files) {
    const { findings } = scanVisual(path.join(root, file));
    assert.deepEqual(findings.map(({ line, severity }) => [line, severity]), [
      [2, 'high'], [3, 'medium'], [4, 'high'], [4, 'medium'], [5, 'medium'], [5, 'high'], [9, 'high'],
    ], file);
    assert.match(findings[0].detail, /error\.code/);
    assert.match(findings[1].detail, /CODEX_MANAGED_EXEC_UNAVAILABLE/);
  }
});

test('raw-error-code-leak keeps native tag exclusions case-insensitive in markup files', (t) => {
  const markup = [
    '<Title>ERR_TIMEOUT</TITLE><Code>ERR_TIMEOUT</code><PRE>ERR_TIMEOUT</Pre>',
    '<title>ERR_TIMEOUT</title><code>ERR_TIMEOUT</code><pre>ERR_TIMEOUT</pre>',
    '<STYLE>.ERR_TIMEOUT {}</style><SCRIPT>const value = "ERR_TIMEOUT"</script>',
  ].join('\n');
  const root = fixture(t, {
    'a.html': markup, 'b.htm': markup, 'c.vue': markup, 'd.svelte': markup,
  });
  assert.deepEqual(scanVisual(root).findings, []);
});

test('raw-error-code-leak ignores apparent JSX end tags in TypeScript strings and comments', (t) => {
  const root = fixture(t, {
    'types.ts': [
      'const value = <Title>response;',
      'const identity = <T>(input: T) => input; // </T>',
      'const label = "ERR_TIMEOUT";',
      'toast.error(error.code);',
      'const example = "<Title>ERR_TIMEOUT</Title>";',
    ].join('\n'),
  });
  assert.deepEqual(scanVisual(root).findings.map(({ file, line, rule, severity }) => [file, line, rule, severity]),
    [['types.ts', 4, 'raw-error-code-leak', 'high']]);
});

test('scan-visual keeps every CLI target, deduplicates overlaps and applies one file limit', (t) => {
  const root = fixture(t, {
    'one/nested/view.jsx': 'const View = () => <p>{error.code}</p>;',
    'two/view.jsx': 'const View = () => <p>ERR_TIMEOUT</p>;',
  });
  const one = path.join(root, 'one');
  const nested = path.join(one, 'nested');
  const two = path.join(root, 'two');
  const single = scanVisual(one);
  assert.deepEqual(scanVisual([one]), single);
  assert.equal(single.target, one);
  assert.equal('targets' in single, false);
  assert.equal(single.findings[0].file, 'nested/view.jsx');

  const cli = spawnSync(process.execPath, [visualScript, one, '--json', nested, '--strict', two], { encoding: 'utf8' });
  assert.equal(cli.status, 1, cli.stderr);
  const report = JSON.parse(cli.stdout);
  assert.deepEqual(report, scanVisual([one, nested, two]));
  assert.deepEqual(report.targets, [one, nested, two]);
  assert.equal(report.filesScanned, 2);
  assert.deepEqual(report.findings.map(({ file }) => file), ['one/nested/view.jsx', 'two/view.jsx']);
  const limited = scanVisual([one, nested, two, path.join(two, 'view.jsx')], { maxFiles: 1 });
  assert.equal(limited.filesScanned, 1);
  assert.equal(limited.skippedByMaxFiles, 1);
  assert.equal(limited.truncated, true);

  const md = spawnSync(process.execPath, [visualScript, one, two], { encoding: 'utf8' });
  assert.equal(md.status, 0, md.stderr);
  assert.ok(md.stdout.includes(one) && md.stdout.includes(two));
  const invalid = spawnSync(process.execPath, [visualScript, path.join(root, 'missing'), two], { encoding: 'utf8' });
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /missing/);
});

test('scan-visual fails strict on zero supported files with a diagnostic in both formats', (t) => {
  const root = fixture(t, {});
  const run = (...args) => spawnSync(process.execPath, [visualScript, root, ...args], { encoding: 'utf8' });
  const strict = run('--strict', '--json');
  assert.equal(strict.status, 1, strict.stderr);
  const report = JSON.parse(strict.stdout);
  assert.equal(report.filesScanned, 0);
  assert.equal(report.summary.totalFindings, 0);
  assert.match(report.summary.warning, /no supported frontend files/i);
  const md = run('--strict');
  assert.equal(md.status, 1, md.stderr);
  assert.ok(md.stdout.includes(report.summary.warning));
  const normal = run('--json');
  assert.equal(normal.status, 0, normal.stderr);
  assert.deepEqual(JSON.parse(normal.stdout), scanVisual(root));
  assert.equal('warning' in JSON.parse(normal.stdout).summary, false);
});
