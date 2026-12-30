import { spawn } from 'node:child_process';

function run(label, cmd, args) {
  const child = spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  child.on('exit', code => {
    if (code && code !== 0) {
      console.error(`[${label}] exited with code ${code}`);
    }
  });
  return child;
}

const backend = run('backend', 'npm', ['--prefix', 'backend', 'run', 'dev']);
const frontend = run('frontend', 'npm', ['--prefix', 'frontend', 'run', 'dev']);

function shutdown() {
  backend.kill('SIGINT');
  frontend.kill('SIGINT');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
