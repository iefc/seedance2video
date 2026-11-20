import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const build = spawn(process.execPath, [resolve(root, 'scripts/build.mjs'), '--watch'], { cwd: root, stdio: 'inherit' });
const server = spawn(process.execPath, ['--watch', 'server/index.mjs'], { cwd: root, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    build.kill('SIGTERM');
    server.kill('SIGTERM');
    process.exit(0);
  });
}
