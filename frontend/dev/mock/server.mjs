// 本地模拟后端：不连真实服务，也能把每个页面走一遍。
//   node dev/mock/server.mjs                                  （端口 8911）
//   VITE_DEV_PROXY_TARGET=http://127.0.0.1:8911 vite --port 3100
// 登录令牌写成 mock-admin 或 mock-user 决定身份。routes/ 里的文件改完即生效。
import { createServer } from 'node:http'
import { readdir, stat } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const port = Number(process.argv[2]) || 8911
const directory = join(import.meta.dirname, 'routes')
const missing = new Map()

async function routes() {
  const names = (await readdir(directory)).filter(name => name.endsWith('.mjs')).sort()
  return Promise.all(names.map(async name => {
    const file = join(directory, name)
    return (await import(`${pathToFileURL(file)}?v=${(await stat(file)).mtimeMs}`)).default
  }))
}

const reply = (response, status, body, headers = {}) => response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers }).end(typeof body === 'string' ? body : JSON.stringify(body))

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://mock')
  if (url.pathname === '/__missing') return reply(response, 200, Object.fromEntries(missing))
  let raw = ''
  for await (const chunk of request) raw += chunk
  let body
  try { body = raw ? JSON.parse(raw) : undefined } catch { body = raw }
  const token = request.headers.authorization?.replace(/^Bearer /, '')
  const context = {
    method: request.method, path: url.pathname.replace(/^\/api\/v1/, ''), query: url.searchParams, body, response,
    role: token === 'mock-admin' ? 'admin' : token === 'mock-supplier' ? 'supplier' : token ? 'user' : 'public',
  }
  try {
    for (const route of await routes()) {
      const data = await route(context)
      if (response.writableEnded) return
      if (data === undefined) continue
      if (data && data.__status) return reply(response, data.__status, { code: data.__status, message: data.message ?? 'mock error' })
      return reply(response, 200, { code: 0, message: 'success', data })
    }
  } catch (error) {
    console.error(url.pathname, error)
    return reply(response, 500, { code: 500, message: String(error) })
  }
  missing.set(`${request.method} ${context.path}`, (missing.get(`${request.method} ${context.path}`) ?? 0) + 1)
  // 没写的接口按空列表回，页面至少能显示空状态。
  reply(response, 200, { code: 0, message: 'success', data: request.method === 'GET' ? { items: [], total: 0, page: 1, page_size: 20, pages: 0 } : {} })
}).listen(port, '127.0.0.1', () => console.log(`mock http://127.0.0.1:${port}`))
