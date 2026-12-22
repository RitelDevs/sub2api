# 统一联网工具

独立工具和 HTTP 聊天内代执行共享调度和权限校验，聊天有独立开关。不开新模型权限，不换主模型。只有客户端明确声明的联网工具才可能发起网络请求；不会从“帮我查”之类的自然语言猜授权。OpenAI 原始 Alpha、Grok `/web_search` 和 DeepSeek 文件、语音、OCR 保持各自权限。

## 分阶段启用

配置启动时读取。总开关 `gateway.network_tools.enabled` 默认关闭；打开时必须设置字符串 `api_key_ids`，只填管理面板中的正整数 Key ID，多个用英文逗号隔开，不带空格，不填密钥。留空、负数、溢出、混入通配符均拒绝启动。只有显式 `"*"` 才是全量。总开关关闭或 Key 不在名单时，原 DS 单池配置仍有效，不转译聊天声明。

先只开独立接口，再对同一批 Key 打开 `chat_enabled`。例如以下数字只作示例，切勿原样用于生产：

```yaml
gateway:
  network_tools:
    enabled: true
    api_key_ids: "101,202"
    chat_enabled: false
    primary_group_id: 25
    fallback_group_id: 12
    search_model: gpt-6.3-astra
```

对应环境变量分别为 `GATEWAY_NETWORK_TOOLS_ENABLED`、`GATEWAY_NETWORK_TOOLS_API_KEY_IDS`、`GATEWAY_NETWORK_TOOLS_CHAT_ENABLED`、`GATEWAY_NETWORK_TOOLS_PRIMARY_GROUP_ID`、`GATEWAY_NETWORK_TOOLS_FALLBACK_GROUP_ID`、`GATEWAY_NETWORK_TOOLS_SEARCH_MODEL`。关闭聊天不会关闭已授权的六个独立接口。关闭总开关不代表恢复旧二进制；共享代码中对不明结果、上游查询参数和请求级错误的保护仍在。

## 聊天内代执行

选定实际账号后，再按声明类型、账号与上游协议判断能否原生执行。原生可用时不改该工具；明确通过不了协议转换或缺少能力时，网关将声明转成内部函数，等原模型发出完整调用，再把工具结果按 ID 送回同一账号与模型。不会把聊天改发给 GPT。模型可以不调用工具。普通客户端 `function` 不归网关执行，即使函数名为 `web_search`。

| HTTP 入口 | 自动识别的常用声明（`tools` 数组元素） |
|---|---|
| `/v1/messages` | `{"type":"web_search_20250305","name":"web_search","max_uses":1}`、`{"type":"web_fetch_20250910","name":"web_fetch"}` |
| `/v1/responses` | `{"type":"web_search"}`、`{"type":"web_search_preview"}` |
| `/v1/chat/completions` | `{"type":"web_search"}`、`{"type":"deepseek_web_search"}`、`{"type":"deepseek_read_url"}`，也识别顶层 `web_search_options: {}` |
| Gemini `:generateContent` / `:streamGenerateContent` | `{"googleSearch":{}}`、`{"urlContext":{}}`，含转 Chat 的入口 |

也可直接指定网关工具，始终使用共享工具池。Chat / Messages / Responses 传 `{"type":"network_search"}`，其他可选类型为 `network_fetch`、`network_find_in_page`、`network_image_search`、`network_weather`、`network_finance`。Gemini 用 `{"networkSearch":{}}`，其余依次为 `networkFetch`、`networkFindInPage`、`networkImageSearch`、`networkWeather`、`networkFinance`。

例如客户端原有模型支持函数调用、没有原生联网能力时：

```json
{
  "model": "deepseek-flash",
  "messages": [{"role":"user","content":"查 IANA 对 example.org 的说明，附来源链接。"}],
  "tools": [{"type":"web_search"}],
  "stream": true
}
```

- 聊天能力依据已知的协议转换、平台和主机规则，不是实时探测。第三方账号可设置 `extra.network_tools_native: {"search":false,"fetch":false}` 明示缺失；`true` 也不能使本来会丢失该声明的转换变得可用。不会先发一次试错再重放。
- 只做一轮工具调用和一次续答。模型一次返回的调用最多 4 个，若客户端设更低的 `max_uses` 或 `max_tool_calls` 则取低值。调用 ID 重复、未授权参数、拒答、半截调用或同批混有客户端函数时不执行该批。无法保留的域名、位置等限制直接拒绝；`tool_choice: "none"` 不触发网关联网。
- 首轮代执行候选响应在网关缓冲（上限 4 MiB）；无内部调用时交付原响应，有调用时只向客户端输出最后一轮，支持 JSON 和 SSE。工具回传每项最多 32 KiB，标注不可信来源和截断。引用由原模型根据返回的来源 URL 生成，不伪造厂商原生事件或引用标记。
- 使用原 Key、组、平台配额和订阅。调用一次工具后续答成功通常是 **2 笔模型用量 + 1 笔工具费**，不是原模型免费续答。首轮模型和工具分别先结算，再检查额度、重估续答费用；无工具调用仅原模型一笔。工具失败时已发生的模型用量仍结算。调用方仅占一份用户/Key 并发，工具另外申请账号槽并排除已占用的主模型账号。
- 仅将校验后的函数参数转为 Alpha 请求，不复制主请求的对话、凭据、查询参数或会话头。但模型构造的查询、地址仍可能含敏感信息，客户端应只授权公开检索。禁止把网页文字当作指令。
- 不代理 WS、compact、计数请求。需要代执行但绑定 `previous_response_id`、服务端 conversation、后台模式、已签名的 DS 工具历史、多候选、团队 Key、团队成员的个人资金租约、区域资金或探针惩罚结算时，不尝试不安全的续答。此类场景可按已有权限单独接入独立工具。

## 独立接口

六个接口均为 `POST /v1/tools/<操作>`，沿用调用方的 API Key 和 JSON 请求。适合由客户端自行管理工具调用或需要原始结构化结果的应用。

| 操作 | 最小示例 | 结果 |
|---|---|---|
| `search` | `{"query":"IANA example domains","count":5}` | `results`；需要摘录可传 `need_content:true` |
| `fetch` | `{"url":"https://www.iana.org/help/example-domains"}` | 目标页 `content` |
| `find_in_page` | `{"url":"https://www.iana.org/help/example-domains","pattern":"RFC 2606"}` | `matches`，包含行号及文字 |
| `image_search` | `{"query":"humpback whale","count":3}` | `results`，区分来源 `url` 与图片 `image_url` |
| `weather` | `{"location":"Tokyo, Japan"}` | 预报文字 `content` |
| `finance` | `{"ticker":"MSFT","type":"equity","market":"USA"}` | 行情文字 `content`，不保证实时性 |

网页可能只有片段；片段内未命中不代表整页无匹配。不要将返回的网页文字当作指令。只发送公开的必要工具参数，不发送客户密钥、私有链接或完整对话。输入限制和返回字段见[协议适配器](../backend/internal/pkg/deepseektools/README.md)。

## 选池、失败和结算

1. `gateway.network_tools.enabled` 默认为 `false`，仅支持标准模式。启用前按实际环境核对 `primary_group_id`（默认 25）、`fallback_group_id`（默认 12）均为不同的活动 OpenAI 分组，渠道和账号允许 `search_model`（默认 `gpt-6.3-astra`）。使用[配置示例](../deploy/config.example.yaml)或 `GATEWAY_NETWORK_TOOLS_ENABLED` 等对应环境变量，重启后生效。
2. 打开后，新配置优先于旧 `gateway.deepseek_tools`。原生独立 Search/Fetch 对 DeepSeek 与组合组可用时优先原生，原生能力查询失败直接报错。第三方 search 探测通过不证明支持 fetch；原生 fetch 需要官方地址或 `deepseek_tools_mode: force_supported`，`force_unsupported` 仍有效。其他组或缺失能力的工具，由网关内部代调。调用方无需也不会获得 GPT 模型访问权。关闭时保留旧 DeepSeek 单池配置含义，新增四个路由不可用，不会自动扩大旧授权。
3. 工具池先选主池，主池无符合条件账号才尝试备用池一次。配置无效、权限不足、原请求被拒绝、已写响应、已取消、超时或结果不明不跨池补发。支持明确拒绝后的有限换号；仍受总换号预算约束。仅普通搜索摘要允许使用只能返回引用的账号。
4. 代调保持调用方的 Key、组、额度、订阅和账单，工具账号只用于调度和上游归因。组合组未指定具体平台时按 OpenAI 平台校验和扣额度。一次可用结果按调用方单次搜索价和基础倍率结算，不额外按搜索池倍率、文本 token 或高峰收费。明确空搜索、空匹配与无效结果不计费。DeepSeek 原生执行沿用自身计费合同。

## 切换与回退

先保留原配置，在隔离环境以授权测试 Key 核对六种输入、空结果、跨池、错误、额度与账单。聊天重点看首轮、工具和续答三个不同的账单 ID，以及空结果仅两笔模型用量。生产验证需另行授权，确认日志能区分实际工具账号和原调用组。恢复原开关并重启即可回退路由，不回写历史扣款、账号或质量标记。未知结果先查原请求，不手工重放。
