# Responses 的自动有损可读续接

管理员开启现有 Beta 设置 `openai_409_omit_encrypted_history_enabled` 后，HTTP Responses 可以从可用的最新 user 任务、显式 instructions 或结构化任务摘要自动重建请求，省略不能迁移的旧 opaque 历史，并选择合格账号建立新的 upstream 会话。无需客户端确认、重开会话或重新输入。默认仍为 `false`；它与进程配置 `disable_encrypted_agent_owner_binding` 的完整密文跨账号尝试是两个独立选项。没有新增设置、迁移或公告 ID。

本次修复一个发送前仍返回 409 的缺口：历史省略冻结了 input 摘要，但后续 `normalizeOpenAIAPIKeyStoreFalseReasoningReplay` 会删除没有密文的 reasoning，`normalizeOpenAIResponsesReasoningContentReplay` 会删除可读 reasoning.content。最终 `prepareOpenAIAgentRecoveryAttempt` 检测到 input 变化并以 `wire_changed` 拒绝。

重建不再把最后一个 agent_message 的位置视为任务可恢复性的依据。现有可读任务在旧 opaque agent 之前也能继续；全部没有可读意图时返回明确的 422 缺失错误，不编造任务或返回假成功。空白 user 占位不覆盖此前任务；仅 system 通用指导和 agent 路由 envelope 不作为任务。较晚的完全 opaque user 任务不能借用此前不相关摘要。

### 当前 Codex 协作正文

刚收到的 `agent_message` 若以 `Message Type: NEW_TASK` 或 `Message Type: MESSAGE` 开头，必须区分 `Payload:` 之后的正文和路由信封。已确认且可用的原生归属仍可接收完整消息；只有需要有损重建时才检查能否保留正文。旧 user、通用 instructions、独立摘要、历史占位符、密文分片后的尾注和之前请求的 shadow 都不能替代当前加密正文。不解密、不猜测密文字段、不跨会话借用归属。

按原请求整轮识别，不能把每一条旧信封单独当作当前任务。推理、工具尾项、进度消息、空白 user 和独立环境块不会使新信封变成历史。当前组内任一此类加密信封没有可读正文，就停止省略。明确可读的新任务或已完成的回复之后，旧信封仍可按历史处理。当前可读协作正文保留来源，不标为旧指令；不得越过更新的图片或密文 user 借用先前任务。

拒绝重建时，未提交响应的 HTTP JSON 和 `stream:true` 请求返回 422 `encrypted_agent_recovery_readable_history_unsupported`，内部原因 `agent_payload_unreadable`，不向供应商发送空任务。若 SSE 已开始，只能发送失败终态，不能改写已发送的 HTTP 状态。已被省略的历史正文无法从占位符恢复，须从原会话保留的完整消息或客户端可读正文继续。不要据此重放历史工具。

旧 agent/reasoning/compaction 的可读内容仍带来源说明，已识别的密文标记为不可用；未知历史 reasoning 结构保留成可读 JSON，而不是作为可执行协议节点发出。工具参数、已完成结果和关联不能因此丢弃。previous_response_id / conversation 同时从 body、映射后的 forwardBody、选号参数和 recovery context 清除。已有异租户 response 归属和 store error 继续拒绝；只有无归属记录的旧指针才可在显式模式下丢弃，且仅使用调用者提供的可读意图。

最终发送仍精确校验 input，并新增 tools/schema、tool_choice、parallel_tool_calls 和有效 instructions 的摘要保护。原生 OAuth 在验证原快照后，仅派生 system 指导保留/提升、原生工具声明格式和保留名映射的预期快照；原快照不改写，普通 input 过滤器不能再次丢数据。最终 wire 必须匹配派生预期且无旧 provider pointer。

已完成 A/B 记录的账号差异和 pending/failed/conflict 分开处理。所有原 opaque item 都要扫描，重建后保留原 key 引用，在实际发送前再次读取交付屏障，不清除或覆写 A owner。新 B 输出继续先 reserve、成功下游写后 commit；拒绝和未知交付不能触发自动重放。沿用不含正文的 `openai.encrypted_history_409_omitted` 审计标识，不增加阻断客户端的通知。

## 当前实现与边界

以下描述 PR #834 的最终产品行为；具体提交是否通过动态验证，以该 PR 当前 head 的 Actions 和正文为准，不把测试代码存在或旧 head 成功当作当前验收。

| 场景 | 实现与验证边界 |
| --- | --- |
| 原生 API-key / OAuth HTTP JSON、SSE | 可读任务、结构摘要和 provider pointer 联合重建；最终发送检查任务、tools/schema、instructions 与交付屏障 |
| WebSocket HTTP bridge、原生共享/独占池和 passthrough | 只在当前轮尚未发送且原账号不再合格时重建并重新选号；已发送或交付不明的轮次不重放 |
| 后续请求只回带同一 opaque agent item | Beta 开启时可从之前成功交付的同任务 readable shadow 恢复；原始未知历史无可用记录时不编造 |
| 混合 A/B 历史、pending/failed/conflict、旧 owner 消失 | 逐项保留并在发送前复查屏障，旧记录不改写为新账号 |
| 模型/权限/额度/账号/并发、工具副作用 | 重新准入；完整工具调用与已完成结果保留，不自动重做外部工具 |
| 审核 | 恢复的任务和上下文在发送前重新接受提示词及所选上游审核；普通请求仍按既有提取规则。服务端恢复标记禁止正文进入审计持久队列、摘录或处罚证据 |
| 非 Beta 的完整密文 owner-binding opt-out | 独立路径；本 PR 不宣称修复 Issue #842 的普通元数据规范化矩阵 |
| 真实供应商兼容 | 既往维护报告记录了 `afa7dbd6f` 的 API-key HTTP response-pointer A→B 工具循环；不代表当前 head、OAuth、opaque-agent 或 WS 的真实供应商验收 |

Readable shadow 使用共享 Redis，按用户/API Key、分组、模型、会话和精确任务隔离。每个用户/API Key 总计最多 8 条，每条最多 64 KiB，TTL 最多 30 分钟；不回退到本地存储。它包含可读任务上下文，只有 Beta 开启时发布/恢复，管理员应将其纳入 Redis 的数据保留范围。投递 epoch 和原 owner 独立，失效、冲突、过期或存储不可用时不能借用旧任务。详见 [shadow 约束](future-readable-shadow.md)。

没有新增数据库迁移或设置。旧版不能消费新 shadow 的完整恢复语义；回退时关闭 Beta、排空在途请求及旧 WS 后按正常流程切换，不以清空 owner 记录恢复会话。此次源码合并本身不改变线上开关或部署版本。

## 远端验证

工作流 **Readable continuation 409 RED GREEN**（`readable-continuation-409.yml`）可由 PR 自动触发，也可由监督在发布候选分支后手动触发：

```bash
gh workflow run readable-continuation-409.yml --repo ranxi2001/sub2api --ref fix/agent409-readable-continuation
```

首次新增的 workflow 若尚未被默认分支索引，以 PR 自动触发为准。原 reasoning 工作流仍使用固定生产提交 `dbed7697aa56e76c6eb48c4914fa441496b67bdd` 的 omission 和相应生产调用者，保留候选测试；GREEN 保持干净候选树。两侧执行同一 `TestOpenAI409ReadableContinuationHTTP`，覆盖 18 个 JSON/SSE 场景。新的任务/指针/OAuth 工作流及已取得的旧源码业务 RED 见 [HTTP 重建 TDD](http-readable-task-rebuild-tdd.md)。后续每个候选均须重新取得对应 SHA 的 GREEN；测试存在、编译失败、no-tests、skip、panic/race 或旧版本成功都不算验收。

夹具只使用本地虚构 provider、隔离 Redis、虚构身份和内存账本工具。handler 的认证/计费依赖使用现有测试替身，不能据此声称验证了真实权限、余额或供应商协议。GREEN 另运行既有省略、完整性、当前任务、交付和权限保护的定向回归。所有动态执行仅限 Actions；本地仅做静态检查。
