// Claude Code PostToolUse hook: formats and lints the file that was just edited.
// Reads the hook payload (JSON) from stdin; never blocks the edit.
import { execFileSync } from 'node:child_process'
import { relative } from 'node:path'

let input = ''
for await (const chunk of process.stdin) input += chunk
const file = JSON.parse(input || '{}')?.tool_input?.file_path
if (!file) process.exit(0)

const rel = relative(process.cwd(), file)
if (rel.startsWith('..') || /node_modules|\.nuxt|\.output/.test(rel)) process.exit(0)

const run = (cmd, args) => {
  try {
    execFileSync(cmd, args, { stdio: 'ignore', shell: process.platform === 'win32' })
  } catch {
    // Lint problems are reported by `npm run lint`; the hook only auto-fixes.
  }
}

if (/\.(ts|mts|mjs|js|vue|json|scss|css|md|yml|yaml)$/.test(rel)) run('npx', ['prettier', '--write', rel])
if (/\.(ts|mts|mjs|js|vue)$/.test(rel)) run('npx', ['eslint', '--fix', rel])
if (/\.(scss|vue)$/.test(rel)) run('npx', ['stylelint', '--fix', rel])
