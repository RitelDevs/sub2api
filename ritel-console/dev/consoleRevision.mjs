import { execFileSync } from 'node:child_process'
import { existsSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'

// Select the tree once per revision. A missing file in ritel-console must
// never fall through to the Ranxi mirror at the same revision.
export function consoleRevision(repo, revision) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
  const commit = git('rev-parse', '--verify', '--end-of-options', `${revision}^{commit}`)
  const directory = git('ls-tree', '--name-only', commit, '--', 'ritel-console') || 'frontend'
  return { commit, directory }
}

// Historical evidence uses archived source but the installed console toolchain.
export function archiveConsole(repo, revision, output) {
  const { commit, directory } = consoleRevision(repo, revision)
  const input = execFileSync('git', ['archive', commit, directory], { cwd: repo, maxBuffer: 128 * 1024 * 1024 })
  execFileSync('tar', ['-x', '-C', output], { input })
  const front = join(output, directory)
  symlinkSync(join(repo, 'ritel-console/node_modules'), join(front, 'node_modules'), 'dir')
  // These previews bypass vite.config.ts, including its brand stylesheet plugin.
  const brand = existsSync(join(front, 'src/brand/tokens.css'))
    ? ['fonts', 'shapes', 'tokens'].map(name => `import '/src/brand/${name}.css'`).join('; ') + '; '
    : ''
  return { commit, directory, front, brand }
}
