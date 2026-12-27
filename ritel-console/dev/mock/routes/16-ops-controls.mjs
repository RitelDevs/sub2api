import { ago, groups, noise } from '../fixtures.mjs'

const accounts = ['Astra 主账号','Astra 备用','Terra 中转']
const policy = { control_enabled: true, revision: 1, mode: 'approve_each', halted: false, group_id: 10, accounts: [{ account_id: 401, capacity_domain: 'primary' }], min_healthy_accounts: 1, min_total_concurrency: 5, min_concurrency: 2, max_concurrency: 20, max_step_percent: 10, daily_action_limit: 4, cooldown_seconds: 600, observation_seconds: 300, evidence_max_age_seconds: 900, min_samples: 10, error_rate_threshold: .1, rollback_error_rate_delta: .05, auto_actions: [], max_pause_seconds: 300 }
const fallback = [], probes = []
function diagnosis(id, minutes) {
  return { id, status: 'completed', created_at: ago(minutes+1), finished_at: ago(minutes), group_id: 10, window: { start: ago(minutes+16), end: ago(minutes+1) }, evidence: [{id:'capacity-1',source:'account_capacity',status:'ok',collected_at:ago(minutes+1),metrics:{inflight:6,concurrency:10}}], result: { summary:'主站通用组有 4 个空闲并发位，最近 15 分钟未出现容量错误。', findings: [], proposals: [], limitations: [] } }
}
const runs = [diagnosis('run-2',18),diagnosis('run-1',75)]
function ai({path,method,body,query}) {
  switch (path.slice('/admin/ops/ai/'.length)) {
    case 'status': return { enabled:true,configured:true,running:false,mode:'observe',group_id:10,window_minutes:15,min_interval_seconds:300,automatic_interval_seconds:0,daily_run_limit:24,last_run_at:runs[0].created_at }
    case 'runs': case 'investigations':
      if (method === 'POST') { runs.unshift(diagnosis(`run-${runs.length+1}`,0)); return runs[0] }
      return { items:runs,total:runs.length }
    case 'policy': if (method === 'PUT') Object.assign(policy, body, { revision:policy.revision+1 }); return policy
    case 'halt': policy.halted = true; policy.revision++; return policy
    case 'actions': case 'incidents': return {items:[],total:0}
    case 'probes':
      if (method === 'POST') { probes.unshift({ ...body,id:String(probes.length+1),status:'passed',created_at:ago(0),finished_at:ago(0),expires_at:ago(-15),target_revision:1,owner_revision:1,reason_code:'' }); return probes[0] }
      return { items:probes,total:probes.length }
    case 'fallback-policy': {
      if (method === 'GET') return {items:fallback,control_enabled:true}
      const saved = {...body,id:body.id || fallback.length+1,revision:body.revision+1}
      fallback[saved.id-1] = saved
      return saved
    }
    case 'foundation': {
      const group = groups.find(g => g.id === Number(query.get('group_id'))) || groups[0]
      const scope = {group_id:group.id,model:query.get('model'),window_start:query.get('start_time'),window_end:query.get('end_time')}
      const candidates = accounts.map((name,i) => ({account_id:401+i,name,platform:group.platform,type:i===2?'apikey':'oauth',revision:1,schedulable:i!==2,model_supported:true,config_eligible:i!==2,backup_eligible:i===2,reasons:i===2?['scheduling_off']:[],group_ids:[group.id]}))
      return { schema_version:1, evidence_id:'capacity-1', observed_at:ago(0), scope, group_name:group.name, platform:group.platform, sources:{sla:'ok',requests:'ok',scheduling:'ok'}, sla_scope:'group',sla:{sla:.998,request_count_sla:500,error_count_sla:1},capacity_errors:0,usage_rows:499,eligible_count:2,requests:[],candidates,limitations:[] }
    }
    default: return runs.find(r => path.endsWith('/runs/'+r.id))
  }
}

const tasks = []
const nodes = ['东京','新加坡','法兰克福'].map((name,i) => ({id:`edge-${i+1}`,name,role:i?'gateway':'full',region:['JP','SG','DE'][i],stale:false,telemetry:{ version:'2.30.1',worker_version:'2.30.1',ready:true,health:true,traffic_control:true,maintenance:false,active_requests:12-i*3,http_ms:32+i*18,process_cpu_percent:15+i*6,process_memory_bytes:(650+i*350)*2**20,disk_free_bytes:80*2**30,disk_total_bytes:120*2**30,receive_bytes_per_second:4*2**20,send_bytes_per_second:8*2**20,database:{ok:true,ms:5+i},redis:{ok:true,ms:2+i},traffic:{requests:12340-i*799,errors:2,qps:25,available:true,truncated:false} }}))
function cluster({path,method,body}) {
  const at = Math.floor(Date.now()/1000)
  if (path.endsWith('/releases')) return [{version:'2.31.0',published_at:ago(360)},{version:'2.30.1',published_at:ago(7000)}]
  if (path.endsWith('/tasks') && method === 'POST') {
    const task = { ...body, state:'complete',cancel_requested:false,created_at:at,updated_at:at,steps:[] }
    if (body.kind === 'schema_preview') task.schema_plan = {pending:[],preview_match:true}
    for (const n of nodes.filter(n => body.node_ids.includes(n.id))) {
      if (['drain','resume'].includes(body.kind)) { n.telemetry.maintenance = body.kind === 'drain'; n.telemetry.ready = !n.telemetry.maintenance; n.telemetry.active_requests = 0 }
      if (['upgrade','force_upgrade'].includes(body.kind)) n.telemetry.version = body.version
      if (body.kind === 'sync_workers') n.telemetry.worker_version = body.version
    }
    tasks.unshift(task); return task
  }
  for (const n of nodes) n.telemetry.sampled_at = at
  const history = Array.from({length:24},(_,i) => ({at:at-(23-i)*60,nodes:Object.fromEntries(nodes.map((n,j) => [n.id,{http_ms:n.telemetry.http_ms+noise(i+j)*12}]))}))
  return { configured:true,routing_enabled:true,worker_management:true,migration_write_enabled:true,supports_inline_migration_preview:true,site_id:'east-01',drain_timeout_seconds:300,nodes,tasks,history }
}
const plugins = ['长连接传输','区域分流'].map((name,i) => {
  const id = i+1, version = '1.2.0', plugin_key = ['demo.stream','demo.regions'][i], capability = {id:'openai.oauth.outbound_transport.v1',platform:'openai',account_type:'oauth'}
  const requires = { sub2api:'>=2.29',plugin_protocol:1,transport_api:1,ui_bridge:1 }
  return { id,name,plugin_key,version,author:'Demo',description:'',manifest:{schema_version:1,id:plugin_key,name,version,requires,capabilities:[capability],ui:{entrypoint:'index.html'}},signature_status:'trusted',state:i?'disabled':'enabled',runtime_healthy:!i,runtime_message:'',last_error:'',binary_sha256:'',installed_at:ago(1440),updated_at:ago(30),bindings:[{id,plugin_id:id,capability:capability.id,platform:'openai',account_type:'oauth',enabled:!i,rollout_percent:i?20:80}],compatibility:{...requires,compatible:true,tested:true,status:'compatible',message:'',current_sub2api_version:'2.30.1',required_sub2api_version:requires.sub2api,recommended_sub2api_version:'2.30.1'} }
})
export default ctx => {
  const {path,body,method,response} = ctx
  if (path.startsWith('/admin/ops/ai/')) return ai(ctx)
  if (path.startsWith('/admin/system/load-balancer')) return cluster(ctx)
  if (path === '/admin/plugins') return plugins
  if (path === '/admin/plugins/upload') return {__status:422,message:'本地演示不安装插件包'}
  if (path === '/mock/plugin-panel') return void response.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end('<!doctype html><html lang="zh"><meta name="color-scheme" content="light dark"><title>演示插件</title><style>body{font:16px/1.6 system-ui;padding:1em}label{display:block;margin-block:1em}</style><strong>演示插件</strong><label><input type="checkbox" checked> 启用连接复用</label><label>请求超时（秒） <input type="number" value="60" min="1" max="600"></label><p>修改仅供预览，关闭后重置。</p></html>')
  const match = path.match(/^\/admin\/plugins\/(\d+)(?:\/(.+))?$/)
  if (!match) return
  const p = plugins.find(p => p.id === Number(match[1]))
  if (!p) return {__status:404}
  if (method === 'DELETE') { plugins.splice(plugins.indexOf(p),1); return {} }
  switch (match[2]) {
    case 'enable': case 'disable': {
      const enabled = match[2] === 'enable'
      p.state = enabled?'enabled':'disabled'; p.runtime_healthy = enabled; p.bindings[0].enabled = enabled
      if (enabled) p.bindings[0].rollout_percent = body.rollout_percent
      return p
    }
    case 'ui-session': return {url:'/api/v1/mock/plugin-panel',bridge_token:'demo',ui_bridge_version:1,expires_at:ago(-5)}
    case 'test': return { success:true,message:'连接正常',latency_ms:45 }
    case 'status': return { healthy:p.runtime_healthy,message:'' }
    case 'config': return body ?? {}
  }
}
