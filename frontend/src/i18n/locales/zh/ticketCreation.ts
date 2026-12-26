// The error details dialog can open a ticket without leaving the usage page.
export default {
  title: "网站工单",
  bannedNotice:
    "你无法提问或回复，仍可查看工单。如需帮助，请通过其他渠道联系。",
  tempBannedNotice: "因多次违规，提问和回复将在 {time} 恢复。你仍可查看工单。",
  form: {
    title: "开始提问",
    category: "分类",
    categoryPlaceholder: "选择分类",
    subject: "问题",
    subjectPlaceholder: "用一句话概括问题",
    body: "详细情况",
    bodyPlaceholder: "什么时候发生的？看到了什么报错？",
    secretWarning: "不要在工单里填写 API Key 原文、密码或验证码。",
    counter: "{count}/{max}",
    submit: "提交工单",
    submitting: "提交中…",
    openCount: "未关闭 {count} / {max}",
    openLimitReached: "已达 {max} 张上限，请先关闭已解决的工单。",
    created: "工单已提交",
  },
  attachments: {
    add: "添加图片",
    limits: "最多 {max} 张，每张 {size}",
    paste: "可粘贴或拖放",
    hint: "支持点选、Ctrl+V 粘贴、拖放；每条最多 {max} 张，单张不超过 {size}",
    uploading: "上传中",
    failed: "上传失败",
    remove: "删除这张图片",
    loading: "加载中",
    typeOnly: "只能添加 PNG、JPEG、GIF 或 WebP 图片",
    tooLarge: "图片太大了，单张不能超过 {size}",
    tooMany: "每条消息最多附 {max} 张图片",
  },
  errors: {
    SUPPORT_TICKET_DISABLED: "网站工单没有开启",
    SUPPORT_TICKET_ATTACHMENT_NOT_FOUND: "图片不存在或已被删除",
    SUPPORT_TICKET_ATTACHMENT_TYPE_INVALID:
      "只能上传 PNG、JPEG、GIF 或 WebP 图片",
    SUPPORT_TICKET_ATTACHMENT_TOO_LARGE: "图片太大了，单张不能超过 {max_mb}MB",
    SUPPORT_TICKET_ATTACHMENT_TOO_MANY: "每条消息最多附 {max} 张图片",
    SUPPORT_TICKET_ATTACHMENT_INVALID: "有一张图片已失效，请删掉后重新添加",
    SUPPORT_TICKET_ATTACHMENT_BOUND: "已发送的图片不能删除",
    SUPPORT_TICKET_ATTACHMENT_QUOTA: "图片上传太频繁或用量已达上限，请稍后再试",
    SUPPORT_TICKET_ATTACHMENT_UNAVAILABLE: "这台服务器暂时不能上传图片",
    SUPPORT_TICKET_NOT_FOUND: "工单不存在或已被删除",
    SUPPORT_TICKET_CLOSED: "工单已关闭，请先重新打开",
    SUPPORT_TICKET_NOT_CLOSED: "只有已关闭的工单可以重新打开",
    SUPPORT_TICKET_TOO_MANY_OPEN:
      "未关闭的工单最多 {max} 张，请先关闭已解决的工单",
    SUPPORT_TICKET_TOO_FAST: "发送太快了，1 分钟内最多发 {max} 条消息",
    SUPPORT_TICKET_DAILY_LIMIT: "24 小时内最多提交 {max} 张工单",
    SUPPORT_TICKET_FULL: "这张工单的消息已达 {max} 条上限，请提交新的工单",
    SUPPORT_TICKET_TITLE_REQUIRED: "请填写标题",
    SUPPORT_TICKET_TITLE_TOO_LONG:
      "内容过长，请精简后重新提交（上限 {max} 字符）",
    SUPPORT_TICKET_BODY_REQUIRED: "请填写内容",
    SUPPORT_TICKET_BODY_TOO_LONG:
      "内容过长，请精简后重新提交（上限 {max} 字符）",
    SUPPORT_TICKET_TOO_MANY_PENDING:
      "您已连续发送多条消息，请等待管理员回复后再补充",
    SUPPORT_TICKET_TEMP_BANNED:
      "您因多次违规提交已被临时禁止提交工单，将于 {temp_banned_until} 自动恢复",
    SUPPORT_TICKET_CATEGORY_INVALID: "请选择分类",
    SUPPORT_TICKET_STATUS_INVALID: "状态不正确",
    SUPPORT_TICKET_BANNED:
      "您的工单提交权限已被停用，如有问题请通过其他渠道联系",
    SUPPORT_TICKET_ACCOUNT_TOO_NEW:
      "账号注册满 {min_account_age_days} 天后可提交工单",
    SUPPORT_TICKET_RECHARGE_TOO_LOW:
      "累计充值满 {min_total_recharge} 元后可提交工单，当前累计 {total_recharged} 元",
    SUPPORT_TICKET_USER_NOT_FOUND: "用户不存在",
    SUPPORT_TICKET_AI_REVIEW_NOT_CONFIGURED:
      "AI 预审未开启或未完成配置（系统设置 → 功能 → 网站工单）",
  },
  actionFailed: "操作失败",
};
