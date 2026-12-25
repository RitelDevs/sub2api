import {describe,expect,it} from 'vitest'
import { isUsageDetailChange, usageViewForQuery } from '@/router/usageNavigation'
import {parseUsageLocation,usageLocationQuery} from '../usageLocation'
const defaults = {start:'2026-10-17T00:00:00.000Z',end:'2026-10-18T00:00:00.000Z',pageSize:20}
describe('usage route schema',()=>{
  it('keeps old record links distinct from an unfiltered Spectrum visit', () => {
    expect(usageViewForQuery({}, false)).toBe('records')
    expect(usageViewForQuery({ appearance: 'prism', range: '7days' }, true)).toBe('analysis')
    expect(usageViewForQuery({ model: 'gpt-6' }, true)).toBe('records')
    expect(usageViewForQuery({ start_date: '2026-12-02', end_date: '2026-12-02' }, true)).toBe('records')
    expect(usageViewForQuery({ view: 'analysis', api_key_id: '9' }, true)).toBe('analysis')
  })

  it('preserves position only for detail navigation within the same request list', () => {
    const receipt = { view: 'records', api_key_id: '9', usage_id: '42' }
    expect(isUsageDetailChange(receipt, { api_key_id: '9' })).toBe(true)
    expect(isUsageDetailChange({ usage_id: '42' }, {})).toBe(false)
    expect(isUsageDetailChange(receipt, { view: 'analysis', api_key_id: '9' })).toBe(false)
    expect(isUsageDetailChange(receipt, { view: 'errors', api_key_id: '9' })).toBe(false)
    expect(isUsageDetailChange(receipt, { api_key_id: '9', model: 'gpt-6' })).toBe(false)
  })

  it('keeps failure and usage IDs in separate data sources and rejects malformed detail links', () => {
    const link = { tab: 'errors', usage_id: '32', error_id: '82' }
    const failure = parseUsageLocation(link, defaults)
    expect(failure).toMatchObject({ usageId: undefined, errorId: 82 })
    expect(usageLocationQuery(failure).error_id).toBe(82)
    expect(parseUsageLocation({ ...link, tab: 'usage' }, defaults)).toMatchObject({ usageId: 32, errorId: undefined })
    for (const error_id of ['0', '-8', '9.1', '9007199254740992', ['9', '7']]) {
      expect(parseUsageLocation({ ...link, error_id }, defaults).errorId).toBeUndefined()
    }
  })

  it('round-trips stream failure and session filters through a reload', () => {
    for (const category of ['transport_error', 'session_blocked', 'session_identity']) {
      const state = parseUsageLocation({status: 'errors', category, status_code: '200'}, defaults)
      expect(usageLocationQuery(state)).toMatchObject({tab: 'errors', category, status_code: 200})
    }
    expect(parseUsageLocation({tab: 'errors', status_code: '302'}, defaults).statusCode).toBeNull()
  })
  it('round-trips API guide links while retaining own key context',()=>{
    const state=parseUsageLocation({view:'records',tab:'api',api_key_id:'9'},defaults)
    expect(state.tab).toBe('api')
    expect(parseUsageLocation(Object.fromEntries(Object.entries(usageLocationQuery(state)).filter(([,value])=>value!=null).map(([key,value])=>[key,String(value)])),defaults)).toMatchObject({tab:'api',filters:{api_key_id:9}})
  })
  it('preserves key/model/date/pagination and uses canonical key instead of its legacy alias',()=>{
    const state = parseUsageLocation({view:'records',api_key_id:'9',key:'2',model:'gpt-6',start_date:'2026-10-10',end_date:'2026-10-12',page:'3',page_size:'50',sort_by:'model',sort_order:'asc'},defaults)
    expect(state.filters).toMatchObject({api_key_id:9,model:'gpt-6'})
    expect(usageLocationQuery(state)).toMatchObject({start_date:'2026-10-10',end_date:'2026-10-12',page:3,page_size:50,api_key_id:9})
    expect(usageLocationQuery(state)).not.toHaveProperty('key')
  })
  it('round-trips RFC3339Nano timestamps without converting them to milliseconds', () => {
    const dates = { start_date: '2026-11-03T05:24:12.123456789+08:00', end_date: '2026-11-03T06:24:12.123456+08:00' }
    expect(usageLocationQuery(parseUsageLocation(dates, defaults))).toMatchObject(dates)
  })
  it('opens failed deep links against the error data source without making completed a forced error filter',()=>{
    expect(parseUsageLocation({view:'errors'},defaults).tab).toBe('errors')
    expect(parseUsageLocation({view:'records',tab:'errors',status_code:'429',category:'rate_limit'},defaults)).toMatchObject({tab:'errors',statusCode:429,category:'rate_limit'})
    expect(parseUsageLocation({status:'completed'},defaults).tab).toBe('usage')
  })
  it('rejects invalid ranges, arrays, privileged IDs and unknown query context',()=>{
    const state=parseUsageLocation({api_key_id:['9','2'],key:'-2',start_date:'2026-02-31',end_date:'2026-03-01',page:'0',page_size:'100000',user_id:'9',account_id:'12',payment_id:'a',request_type:'evil',category:'secret',sort_by:'user_id'},defaults)
    expect(state).toMatchObject({start:defaults.start,end:defaults.end,page:1,pageSize:20,sortBy:'created_at',category:''})
    expect(state.filters.api_key_id).toBeUndefined()
    expect(usageLocationQuery(state)).not.toHaveProperty('user_id')
    expect(usageLocationQuery(state)).not.toHaveProperty('payment_id')
  })
  it('uses the legacy key alias and retains explicit zero balance billing and false compaction',()=>{
    const state=parseUsageLocation({key:'18',billing_type:'0',native_compaction_v2:'false'},defaults)
    expect(usageLocationQuery(state)).toMatchObject({api_key_id:18,billing_type:'0',native_compaction_v2:'false'})
  })
})
