// 自定义页直接读取正文，不能包成普通 API 的 JSON 响应。
const articles = {
  handbook: `# 接入手册

## 创建 API 密钥

打开[密钥管理](/keys)，选择分组并创建密钥。复制后请妥善保管，避免写进公开仓库。

## 配置客户端

在客户端选择兼容 OpenAI 的接口，填入以下服务地址和刚刚创建的密钥。

\`\`\`text
https://api.ritel.si/v1
\`\`\`

## 检查连接

发送一条简短消息，然后打开[用量记录](/usage?view=records)核对模型和费用。

| 返回码 | 如何处理 |
| --- | --- |
| 401 | 检查密钥是否完整、有效 |
| 429 | 降低请求频率后再试 |`,
  'handbook.en': `# Getting started

## Create an API key

Open [API keys](/keys), choose a group and create a key. Keep it private.

## Connect your client

Enter your key and this base URL in an OpenAI-compatible client.

\`\`\`text
https://api.ritel.si/v1
\`\`\`

## Check the connection

Send a short message and check the request in [usage records](/usage?view=records).`,
  'handbook.zh-Hant-HK': `# 接入手冊

## 建立 API 金鑰

開啟[金鑰管理](/keys)，選擇群組並建立金鑰。複製後請妥善保管。

## 設定用戶端

在相容 OpenAI 的用戶端填入金鑰及以下服務地址。

\`\`\`text
https://api.ritel.si/v1
\`\`\`

## 檢查連線

傳送簡短訊息，然後開啟[用量記錄](/usage?view=records)核對費用。`,
}

export default ({ path, method, response, query }) => {
  if (method !== 'GET' || !path.startsWith('/pages/')) return
  const slug = path.slice('/pages/'.length)
  if (Object.hasOwn(articles, slug)) {
    response.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8' }).end(articles[slug])
  } else if (slug === 'demo-board') {
    const labels = query.get('lang') === 'en' ? ['Service status', 'Chat', 'Images', 'Billing', 'Operational']
      : query.get('lang') === 'zh-Hant-HK' ? ['服務狀態', '對話', '圖片生成', '帳務', '正常']
        : ['服务状态', '对话', '图片生成', '账务', '正常']
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html>
      <meta name="color-scheme" content="${query.get('theme') === 'dark' ? 'dark' : 'light'}">
      <title>${labels[0]}</title><style>body{background:transparent;font:16px system-ui;padding:16px}h2{margin:0 0 32px}p{display:flex;justify-content:space-between;padding:18px;background:color-mix(in srgb,currentColor 6%,transparent);border-radius:20px;margin:4px 0}</style>
      <h2>${labels[0]}</h2>${labels.slice(1,4).map(label => `<p>${label}<strong>✓ ${labels[4]}</strong></p>`).join('')}`)
  }
}
