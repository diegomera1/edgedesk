import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const command = process.argv[2]
const wrangler = join('node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler')
const env = { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false' }
const testing = command === 'test'
mkdirSync('.local', { recursive: true })
mkdirSync('dist', { recursive: true })
if (!existsSync('.dev.vars')) {
  writeFileSync('.dev.vars', `OIDC_DEMO_SECRET=${randomBytes(48).toString('hex')}\n`, {
    mode: 0o600,
    flag: 'wx',
  })
}
const state = testing ? mkdtempSync('.local/browser-') : '.local/state'
const local = ['--local', '--persist-to', state]
function run(args) {
  execFileSync(wrangler, args, { env, stdio: 'inherit' })
}
if (command === 'setup' || testing) {
  run(['d1', 'migrations', 'apply', 'DB', '--force', ...local])
  run(['d1', 'execute', 'DB', '--file', './scripts/fixtures.sql', '--yes', ...local])
}
if (command === 'dev' || testing) {
  if (!testing && !existsSync('dist/index.html'))
    throw new Error('Run npm run build before starting the local Worker.')
  const server = spawn(
    wrangler,
    [
      'dev',
      ...local,
      '--ip',
      '127.0.0.1',
      '--port',
      testing ? '6412' : '6212',
      '--inspector-port',
      testing ? '9512' : '9412',
      '--no-show-interactive-dev-session',
    ],
    { env, stdio: 'inherit' },
  )
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal))
  server.on('exit', (code) => {
    if (testing && state.startsWith('.local/browser-')) rmSync(state, { recursive: true, force: true })
    process.exitCode = code ?? 0
  })
}
