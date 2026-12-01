import { spawn } from 'node:child_process';

const apiServer = spawn(process.execPath, ['scripts/local-api-server.mjs'], {
  stdio: 'inherit'
});

const ngCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const angularServer = spawn(ngCommand, ['ng', 'serve', '--proxy-config', 'proxy.conf.json'], {
  stdio: 'inherit'
});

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
