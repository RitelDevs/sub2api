import { ago } from '../fixtures.mjs'

const groups = [['主站通用', 'openai', 'gpt-6.1-terra'], ['Claude 专线', 'anthropic', 'claude-opus-5-6']].map(([name, platform, model_id], i) => ({
  id: i + 10, name, platform, items: Array.from({ length: 5 }, (_, index) => ({
    id: 100 + i * 10 + index, group_id: i + 10, model_id, generated_at: ago(12 + index * 30),
    reasoning_effort: index % 2 ? 'medium' : 'high', latency_ms: 5100 + index * 340,
  })),
}))
const imageModel = 'gemini-3-pro-image-preview'
const jobs = ['completed', 'running', 'failed'].map((status, index) => ({
  id: `batch_demo_${index}`, task_name: ['夏日海报', '山间日落', '产品插图'][index], object: 'batch', status,
  model: imageModel, provider: 'gemini_api', item_count: 2, success_count: [2, 1, 0][index], fail_count: index === 2 ? 2 : 0,
  created_at: Math.floor(Date.now() / 1000) - 3600 * (index + 1), estimated_cost: .16, actual_cost: [.16, null, 0][index], hold_amount: .16,
}))
export default ({ path, method, response, query }) => {
  if (path === '/pelican-showcase') return { enabled: true, api_enabled: true, max_items: 20, retention_days: 7, groups }
  if (path.startsWith('/pelican-showcase/items/')) {
    const item = groups.flatMap(group => group.items).find(row => row.id === Number(path.split('/').pop()))
    if (!item) return { __status: 404 }
    return { ...item, response_text: `<!doctype html><html><body style="margin:0"><svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg"><rect width="400" height="300" fill="${['mistyrose', 'lavender', 'honeydew'][item.id % 3]}"/><circle cx="${90 + (item.id % 5) * 54}" cy="75" r="39" fill="orange"/><ellipse cx="200" cy="185" rx="92" ry="48" fill="white"/><path d="M225 182Q280 150 244 87" fill="none" stroke="white" stroke-width="36"/><circle cx="244" cy="87" r="23" fill="white"/><circle cx="250" cy="82" r="4"/><path d="M254 92H360Q260 151 254 92" fill="coral"/></svg></body></html>` }
  }
  if (method !== 'GET' || !path.startsWith('/v1/images/batches')) return
  const suffix = path.slice('/v1/images/batches'.length)
  const job = jobs.find(row => suffix === `/${row.id}` || suffix === `/${row.id}/items`)
  let data
  if (!suffix) data = { object: 'list', data: jobs.filter(row => !query.get('status') || query.get('status') === row.status), has_more: false }
  else if (suffix === '/models') data = { object: 'list', data: [{ id: imageModel, object: 'model', provider: 'gemini_api' }] }
  else if (job && suffix.endsWith('/items')) data = { object: 'list', data: ['海岸线', '夕阳'].map((prompt_preview, i) => ({ custom_id: `img_${i}`, prompt_preview, status: i < job.success_count ? 'succeeded' : job.status, image_count: i < job.success_count ? 1 : 0 })), has_more: false }
  else if (job) data = job
  else return { __status: 404 }
  response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(data))
}
