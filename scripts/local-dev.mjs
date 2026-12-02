import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

// Запускаем локальный API-сервер (проверка ключа из .env и маршруты /api/*)
const apiServer = spawn(process.execPath, ['scripts/local-api-server.mjs'], {
  stdio: 'inherit'
});

// Передаём дополнительные аргументы CLI (например, --open из `npm run dev`) в Angular dev-server
const extraArgs = process.argv.slice(2);
const ngBin = resolve(process.cwd(), 'node_modules/@angular/cli/bin/ng.js');
const ngArgs = ['serve', '--proxy-config', 'proxy.conf.json', ...extraArgs];

const angularServer = existsSync(ngBin)
  ? spawn(process.execPath, [ngBin, ...ngArgs], { stdio: 'inherit' })
  : spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['ng', ...ngArgs], { stdio: 'inherit' });

function shutdown(signal = 'SIGTERM') {
  if (!apiServer.killed) apiServer.kill(signal);
  if (!angularServer.killed) angularServer.kill(signal);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

apiServer.on('exit', code => {
  if (code && code !== 0) {
    shutdown('SIGTERM');
    process.exit(code);
  }
});

angularServer.on('exit', code => {
  shutdown('SIGTERM');
  process.exit(code ?? 0);
});
