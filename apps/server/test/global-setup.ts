import { execSync } from 'node:child_process';
import '../src/env.js';

export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://req:req@localhost:5433/req_test';
  execSync('npx prisma migrate deploy', {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
