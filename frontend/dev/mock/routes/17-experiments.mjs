import { ago, models } from '../fixtures.mjs'

const tasks = Array.from({length:44}, (_,i) => {
  const split = i<12?'screen':'confirm', category = ['constraints','coding','long_context','tools'][i%4]
  const family = ['数列推理','查询去重','文档检索','记录核对'][i%4]
  const prompt = [`依次加 3，从 ${i} 开始，第 5 个数是多少？`,'写出查询不同订单编号的 SQL。','找出文档中最早的日期。','读取记录并核对状态。'][i%4]
  return {id:`${split}-${i+1}`,category,family,split,prompt,max_turns:1}
})
const runs = []
function create(input) {
  const selected = tasks.filter(t => input.task_ids.includes(t.id))
  const routes = input.routes.map(r => ({ ...r,account_name:['Astra 主账号','Astra 备用','Terra 中转'][r.account_id-401] ?? `#${r.account_id}`,mapped_model:input.model }))
  const spec = { suite_version:'demo-v1',model:input.model,reasoning_effort:input.reasoning_effort,repetitions:input.repetitions,timeout_seconds:input.timeout_seconds,planned_max_calls:routes.length*(1+selected.length*input.repetitions),routes,tasks:selected }
  const run = { id:runs.length+1,name:input.name,status:'draft',max_calls:input.max_calls,reserved_calls:0,created_at:ago(0),stop_reason:'',spec }
  runs.unshift(run)
  return run
}
function finish(run) {
  run.reserved_calls = Math.min(run.max_calls,run.spec.planned_max_calls)
  run.status = run.reserved_calls < run.spec.planned_max_calls ? 'budget_exhausted':'completed'
  run.finished_at = ago(0)
}
finish(create({name:'主站通道对比',model:models[0],routes:[{account_id:401,channel:'native_http'},{account_id:403,channel:'native_ws'}],task_ids:[tasks[0].id,tasks[1].id],reasoning_effort:'high',timeout_seconds:90,repetitions:1,max_calls:12}))
function report(run) {
  const attempts = [], {spec} = run
  const trials = Array.from({length:spec.repetitions},(_,i) => spec.tasks.map(task => ({task,repetition:i+1}))).flat()
  for (const {task,repetition} of [{task:null,repetition:0},...trials]) {
    for (const [route_index,route] of spec.routes.entries()) {
      if (attempts.length >= run.reserved_calls) break
      const passed = !(route_index && task?.category === 'coding')
      const diagnostic = { code:'ok',http_status:200,actual_channel:route.channel,response_model:spec.model,effective_effort:spec.reasoning_effort,duration_ms:840+attempts.length*120,identity_stable:true,usage:{input_tokens:128,output_tokens:32},cost_usd:.003,cost_incomplete:false }
      attempts.push({sequence:attempts.length+1,phase:task?'task':'eligibility',route_index,task_id:task?.id || '',repetition,turn:1,status:'completed',started_at:run.created_at,answer:task?.category==='coding'?(passed?'SELECT DISTINCT id FROM orders':'SELECT id FROM orders'):'12',grade:task?{passed,score:Number(passed),reason:passed?'符合要求':'未去重'}:undefined,diagnostic})
    }
  }
  const routes = spec.routes.map((_,route_index) => {
    const items = attempts.filter(a => a.route_index === route_index), calls = items.length
    const graded_tasks = items.filter(a => a.grade).length, passed_tasks = items.filter(a => a.grade?.passed).length
    return { route_index,eligibility:calls?'verified':'untested',calls,completed_calls:calls,protocol_failures:0,unknown_calls:0,graded_tasks,passed_tasks,mean_score:graded_tasks?passed_tasks/graded_tasks:null,cost_usd:calls*.003,cost_incomplete:false }
  })
  const comparisons = routes.slice(1).flatMap(r => {
    if (!r.graded_tasks || r.graded_tasks !== routes[0].graded_tasks) return []
    return [{left:0,right:r.route_index,paired_tasks:r.graded_tasks,excluded_tasks:0,left_mean:routes[0].mean_score,right_mean:r.mean_score,mean_difference:r.mean_score-routes[0].mean_score}]
  })
  return { run,routes,attempts,comparisons,preflight:routes.map(r => ({route_index:r.route_index,available:true,reason:'configuration_available',catalog:spec.model})) }
}
export default ({path,method,query,body}) => {
  if (path === '/admin/controlled-experiments/catalog') return { version:'demo-v1',seed:1,tasks }
  if (path === '/admin/controlled-experiments') return method==='POST'?create(body):runs.filter(r => !Number(query.get('before_id')) || r.id<Number(query.get('before_id')))
  const match = path.match(/^\/admin\/controlled-experiments\/(\d+)(?:\/(start|stop))?$/)
  if (!match) return
  const run = runs.find(r => r.id===Number(match[1]))
  if (!run) return {__status:404}
  if (method==='POST' && match[2]==='start') finish(run)
  if (method==='POST' && match[2]==='stop') run.status='cancelled'
  return report(run)
}
