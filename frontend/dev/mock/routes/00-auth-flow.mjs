// A missing pending session must fail. A successful empty OAuth response
// means the identity was bound to an existing account.
export default ({ path, method, response, body }) => {
  if (method !== 'POST') return
  if (path === '/auth/oauth/pending/exchange') {
    response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ code: 400, message: '登录会话已过期，请重新登录。' }))
    return
  }
  if (path === '/auth/validate-promo-code') return body?.code === 'WELCOME' ? { valid: true, bonus_amount: 5 } : { valid: false, error_code: 'PROMO_CODE_NOT_FOUND' }
  if (path === '/auth/validate-invitation-code') return { valid: body?.code === 'INVITE' }
}
