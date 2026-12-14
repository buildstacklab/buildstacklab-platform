import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function findTests(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...findTests(full));
    } else if (entry.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results.sort();
}

const files = findTests('src');
for (const file of files) {
  execFileSync('npx', ['tsx', file], { stdio: 'inherit' });
}
console.log(`\n✓ Passed ${files.length} frontend test suites.`);
