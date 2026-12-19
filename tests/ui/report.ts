// Writes .artifacts/ui/report.md: every number the checks measured, next to its budget, and what moves.
// Paste it into the PR as evidence. Factory-owned.
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

export default class UiReport implements Reporter {
  private numbers: string[] = [];
  private motion: string[] = [];

  onTestEnd(test: TestCase, result: TestResult) {
    const check = test.title.split(':')[0];
    for (const a of result.attachments) {
      if (!a.body) continue;
      if (a.name === 'ui-metrics') {
        for (const m of JSON.parse(a.body.toString())) {
          this.numbers.push(`| ${check} | ${m.name} | ${m.value}${m.unit} | ${m.budget}${m.unit} | ${m.value > m.budget ? '**over**' : 'ok'} |`);
        }
      }
      if (a.name === 'ui-motion') {
        for (const m of JSON.parse(a.body.toString())) this.motion.push(`| ${check.replace(/^motion /, '')} | ${m.who} | ${m.props} | ${m.ms}ms${m.loops ? ', loops' : ''} | ${m.role} |`);
      }
    }
  }

  onEnd() {
    if (!this.numbers.length && !this.motion.length) return;
    const lines = ['# UI measurements', '', '| Check | Measure | Value | Budget | |', '|---|---|---|---|---|', ...this.numbers.sort()];
    if (this.motion.length) lines.push('', '## What moves', '', '| Route | Element | Animates | Longest | Role |', '|---|---|---|---|---|', ...this.motion.sort());
    mkdirSync('.artifacts/ui', { recursive: true });
    writeFileSync('.artifacts/ui/report.md', lines.join('\n') + '\n');
    console.log('\nui-check: measurements written to .artifacts/ui/report.md');
  }
}
