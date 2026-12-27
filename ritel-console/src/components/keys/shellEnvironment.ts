import type { FileConfig } from './keyConnection'

/** Paste directly into the chosen terminal. A URL path may contain shell metacharacters. */
export function shellEnvironment(tab: string, variables: Record<string, string>): FileConfig {
  const powershell = tab === 'powershell' || tab === 'windows'
  const content = Object.entries(variables).map(([name, value]) => {
    if (tab === 'cmd') return `set "${name}=${value}"`
    // Keep the familiar syntax for simple keys and quote literal paths without expansion.
    const literal = /^[\w.:/+-]+$/.test(value) ? `"${value}"`
      : powershell ? `'${value.replace(/'/g, "''")}'` : `'${value.replace(/'/g, "'\\''")}'`
    return powershell ? `$env:${name}=${literal}` : `export ${name}=${literal}`
  }).join('\n')
  return { path: powershell ? 'PowerShell' : tab === 'cmd' ? 'Command Prompt' : 'Terminal', content }
}
