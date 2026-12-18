import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

// Build on the target OS and architecture. Node's SEA builder embeds the
// current runtime, so no downloads or post-install scripts are needed at run time.
const output = process.platform === 'win32' ? 'build/wts.exe' : 'build/wts';
const main = 'build/wts.cjs';
mkdirSync('build', { recursive: true });
await build({
  entryPoints: ['src/index.ts'],
  outfile: main,
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'cjs',
  // ESM dependencies use this to locate optional resources on disk.
  define: { 'import.meta.url': 'executableURL' },
  banner: { js: 'const executableURL = require("node:url").pathToFileURL(process.execPath).href;' },
});

const config = { main, output, disableExperimentalSEAWarning: true };
writeFileSync('build/sea.json', JSON.stringify(config));
execFileSync(process.execPath, ['--build-sea=build/sea.json'], { stdio: 'inherit' });
if (process.platform === 'darwin') {
  execFileSync('codesign', ['--force', '--sign', '-', output], { stdio: 'inherit' });
}
