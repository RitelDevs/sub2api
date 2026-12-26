// The error details dialog can open a ticket without leaving the usage page.
export default {
  title: "Support Tickets",
  bannedNotice:
    "You can still read tickets, but posting is disabled. Contact us through another channel for help.",
  tempBannedNotice:
    "Posting is paused until {time} due to repeated violations. You can still read tickets.",
  form: {
    title: "Ask a question",
    category: "Category",
    categoryPlaceholder: "Choose a category",
    subject: "Subject",
    subjectPlaceholder: "Summarize the issue",
    body: "Details",
    bodyPlaceholder: "When did this happen? What error did you see?",
    secretWarning:
      "Never paste a full API key, a password or a verification code into a ticket.",
    counter: "{count}/{max}",
    submit: "Submit",
    submitting: "Submitting…",
    openCount: "{count} of {max} open",
    openLimitReached:
      "You have {max} open tickets. Close a resolved ticket to ask a new question.",
    created: "Ticket submitted",
  },
  attachments: {
    add: "Add image",
    limits: "Up to {max} images, {size} each",
    paste: "Paste or drop images",
    hint: "Click, Ctrl+V paste or drag & drop; up to {max} per message, {size} each",
    uploading: "Uploading",
    failed: "Failed",
    remove: "Remove this image",
    loading: "Loading",
    typeOnly: "Only PNG, JPEG, GIF or WebP images are allowed",
    tooLarge: "That image is too large; each file can be at most {size}",
    tooMany: "At most {max} images per message",
  },
  errors: {
    SUPPORT_TICKET_DISABLED: "Support tickets are turned off",
    SUPPORT_TICKET_ATTACHMENT_NOT_FOUND:
      "The image does not exist or was deleted",
    SUPPORT_TICKET_ATTACHMENT_TYPE_INVALID:
      "Only PNG, JPEG, GIF or WebP images can be uploaded",
    SUPPORT_TICKET_ATTACHMENT_TOO_LARGE:
      "That image is too large; each file can be at most {max_mb}MB",
    SUPPORT_TICKET_ATTACHMENT_TOO_MANY: "At most {max} images per message",
    SUPPORT_TICKET_ATTACHMENT_INVALID:
      "One image is no longer valid; remove it and add it again",
    SUPPORT_TICKET_ATTACHMENT_BOUND: "A sent image cannot be removed",
    SUPPORT_TICKET_ATTACHMENT_QUOTA:
      "Image uploads are too frequent or the storage limit is reached; try again later",
    SUPPORT_TICKET_ATTACHMENT_UNAVAILABLE:
      "Image uploads are unavailable on this server",
    SUPPORT_TICKET_NOT_FOUND: "The ticket does not exist or was deleted",
    SUPPORT_TICKET_CLOSED: "The ticket is closed; reopen it first",
    SUPPORT_TICKET_NOT_CLOSED: "Only a closed ticket can be reopened",
    SUPPORT_TICKET_TOO_MANY_OPEN:
      "You can have at most {max} unclosed tickets; close the solved ones first",
    SUPPORT_TICKET_TOO_FAST: "Too fast: at most {max} messages a minute",
    SUPPORT_TICKET_DAILY_LIMIT: "At most {max} new tickets every 24 hours",
    SUPPORT_TICKET_FULL:
      "This ticket reached {max} messages; please open a new one",
    SUPPORT_TICKET_TITLE_REQUIRED: "Enter a title",
    SUPPORT_TICKET_TITLE_TOO_LONG:
      "Too long — please shorten it and submit again (limit {max} characters)",
    SUPPORT_TICKET_BODY_REQUIRED: "Enter a message",
    SUPPORT_TICKET_BODY_TOO_LONG:
      "Too long — please shorten it and submit again (limit {max} characters)",
    SUPPORT_TICKET_TOO_MANY_PENDING:
      "You have sent several messages in a row; please wait for a reply before adding more",
    SUPPORT_TICKET_TEMP_BANNED:
      "You are temporarily banned from submitting tickets for repeated violations; the ban lifts at {temp_banned_until}",
    SUPPORT_TICKET_CATEGORY_INVALID: "Choose a category",
    SUPPORT_TICKET_STATUS_INVALID: "Invalid status",
    SUPPORT_TICKET_BANNED:
      "Your ticket submission permission has been suspended; please contact us through another channel",
    SUPPORT_TICKET_ACCOUNT_TOO_NEW:
      "You can submit a ticket once your account is {min_account_age_days} days old",
    SUPPORT_TICKET_RECHARGE_TOO_LOW:
      "You can submit a ticket once your total recharge reaches {min_total_recharge}; yours is currently {total_recharged}",
    SUPPORT_TICKET_USER_NOT_FOUND: "User not found",
    SUPPORT_TICKET_AI_REVIEW_NOT_CONFIGURED:
      "AI pre-review is off or not configured (Settings → Features → Support tickets)",
  },
  actionFailed: "Action failed",
};
