import { groups, keys, paged } from '../fixtures.mjs'

// 限定管理员按组选择的演示密钥和缓存测试的合成请求。
const cacheKeys = groups.map(group => ({ ...keys[0], id: 9800+group.id, name: `${group.name} · 缓存验证`, user_id: 1, key: `sk-demo-cache-${group.id}`, group, group_id: group.id, group_ids: [group.id] }))
const bills = new Map()
let serial = 0
export default ({ role, path, method, query, body, response }) => {
  if (role === 'admin' && method === 'GET') {
    if (path === '/keys' && query.get('status') === 'active' && query.get('group_id') && query.get('page_size') === '100') return paged(cacheKeys.filter(k => k.group_id === Number(query.get('group_id'))), query)
    const key = cacheKeys.find(k => path === `/keys/${k.id}`)
    if (key) return key
    const bill = bills.get(query.get('request_id'))
    if (path === '/admin/usage' && bill && query.get('user_id') === '1') return paged([{ ...bill, api_key_id: Number(query.get('api_key_id')), group_id: Number(query.get('api_key_id'))-9800 }], query)
  }
  if (method !== 'POST' || !['/v1/responses','/v1/chat/completions','/v1/messages'].includes(path)) return
  const round = JSON.stringify(body).match(/Round (\d+)\. Reply with only CACHE_OK/)
  if (!round) return
  const read = round[1] === '1' ? 0 : 4096, id = `mock-cache-${++serial}`, model = body.model
  const usage = { input_tokens: 4200, output_tokens: 3, input_tokens_details: { cached_tokens: read } }
  const events = path === '/v1/responses'
    ? [{type:'response.output_text.delta',delta:'CACHE_OK'},{type:'response.completed',response:{model,status:'completed',usage}}]
    : path === '/v1/messages'
      ? [{type:'message_start',message:{model,usage:{input_tokens:4200-read,cache_read_input_tokens:read,cache_creation_input_tokens:0}}},{type:'content_block_delta',delta:{text:'CACHE_OK'}},{type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:3}},{type:'message_stop'}]
      : [{model,choices:[{delta:{content:'CACHE_OK'},finish_reason:'stop'}],usage:{prompt_tokens:4200,completion_tokens:3,prompt_tokens_details:{cached_tokens:read}}},'[DONE]']
  const request_id = `client:${id}`, input_cost = (4200-read)*.000001, cache_read_cost = read*.0000001, total_cost = input_cost+cache_read_cost+.000012
  bills.set(request_id, {id:serial,request_id,user_id:1,account_id:401,model,input_tokens:4200-read,output_tokens:3,cache_creation_tokens:0,cache_read_tokens:read,input_cost,output_cost:.000012,cache_read_cost,cache_creation_cost:0,rate_multiplier:1,total_cost,actual_cost:total_cost,first_token_ms:84,duration_ms:160})
  if (bills.size > 120) bills.delete(bills.keys().next().value)
  response.writeHead(200,{'content-type':'text/event-stream','x-client-request-id':id})
  response.end(events.map(event => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join(''))
}
