import fs from 'node:fs';
import path from 'node:path';

export function resolveScope(targetDirs) {
  const paths = Array.isArray(targetDirs) ? targetDirs : [targetDirs];
  const targets = [...new Set(paths.map((entry) => path.resolve(entry)))];
  if (!targets.length) throw new Error('At least one scan target is required');
  const inputs = targets.map((target) => {
    const stat = fs.statSync(target, { throwIfNoEntry: false });
    if (!stat?.isDirectory() && !stat?.isFile()) throw new Error(`Not a directory or file: ${target}`);
    return { target, directory: stat.isDirectory() };
  });

  // Use one base for finding paths, even when sibling targets contain identically named files.
  let base = inputs[0].directory ? targets[0] : path.dirname(targets[0]);
  for (const target of targets.slice(1)) {
    while (base !== path.dirname(base)) {
      const relative = path.relative(base, target);
      if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`)) break;
      base = path.dirname(base);
    }
  }
  return { targets, inputs, base };
}

export function* uniqueSourceFiles(inputs, extensions, walkDir) {
  const seen = new Set();
  for (const { target, directory } of inputs) {
    if (!directory && !extensions.has(path.extname(target).toLowerCase())) continue;
    const files = directory ? walkDir(target) : [target];
    // Nested symlinks are not followed by walkDir. Resolve aliases only at the roots.
    const realTarget = inputs.length > 1 ? fs.realpathSync(target) : target;
    for (const file of files) {
      if (inputs.length > 1) {
        const key = path.join(realTarget, path.relative(target, file));
        if (seen.has(key)) continue;
        seen.add(key);
      }
      yield file;
    }
  }
}

export function formatMarkdown(report) {
  const { target, filesScanned, skippedByMaxFiles, truncated, summary, findings } = report;
  const lines = [
    '# Visual Preflight Scan',
    '',
    ...(report.targets
      ? ['Targets:', ...report.targets.map((entry) => `- \`${entry}\``), '', `Path base: ${target}`]
      : [`Target: ${target}`]),
    `Files scanned: ${filesScanned}${truncated ? ` (TRUNCATED: ${skippedByMaxFiles} files skipped due to --max-files limit)` : ''} | Dark mode detected: ${summary.darkModeDetected ? 'yes' : 'no'}`,
    ...(summary.warning ? [`**Warning: ${summary.warning}**`] : []),
    '',
    '| Rule | Findings |',
    '| :--- | ---: |',
    `| Total (high: ${summary.bySeverity.high}, medium: ${summary.bySeverity.medium}, low: ${summary.bySeverity.low}) | ${summary.totalFindings} |`,
  ];
  for (const [rule, count] of Object.entries(summary.byRule)) {
    lines.push(`| ${rule} | ${count} |`);
  }
  for (const [rule, count] of Object.entries(summary.byRule)) {
    lines.push('', `## ${rule}`);
    const list = findings.filter((item) => item.rule === rule);
    for (const item of list.slice(0, 25)) {
      const loc = item.line ? `${item.file}:${item.line}` : item.file;
      lines.push(`- [${item.severity}] \`${loc}\` — ${item.detail}`);
    }
    if (count > 25) lines.push(`- ...and ${count - 25} more.`);
  }
  return `${lines.join('\n')}\n`;
}

export function parseCli(argv) {
  const opts = { targets: [], json: false, strict: false, maxFiles: 2000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--strict') opts.strict = true;
    else if (arg === '--max-files') {
      const parsed = Number(argv[i + 1]);
      if (!Number.isInteger(parsed) || parsed < 1) throw new Error('--max-files requires a positive integer');
      opts.maxFiles = parsed;
      i += 1;
    } else if (arg === '-h' || arg === '--help') {
      process.stdout.write('Usage: node scan-visual.mjs [target-path ...] [--json] [--strict] [--max-files N]\n');
      return null;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      opts.targets.push(arg);
    }
  }
  if (!opts.targets.length) opts.targets.push('.');
  return opts;
}
