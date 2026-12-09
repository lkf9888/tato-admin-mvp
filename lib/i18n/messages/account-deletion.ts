/**
 * The public account-deletion page (/legal/delete-account), its emailed
 * confirmation link and the emails it sends. Google Play and the App
 * Store require a way to ask for deletion that works without the app.
 */
export const accountDeletionMessages = {
  en: {
    accountDeletion: {
      metaTitle: "Delete your TATO account",
      title: "Delete your TATO account",
      intro:
        "This page is for people who have a TATO account: fleet operators and their team members, including those who use the TATO staff and Walkaround apps. Renters who booked a car do not have a TATO account; to have your booking information deleted, contact the company you rented from.",
      signedInTitle: "If you can sign in",
      signedInBody:
        "Sign in and use the Contact button, on every page, to ask for your account to be deleted — or use the form below with the email address you sign in with.",
      formTitle: "Ask without signing in",
      formBody:
        "Enter the email address of your TATO account. If it has an account, we send a confirmation link to that address. Nothing happens until you open the link and confirm.",
      emailLabel: "Email address",
      send: "Send confirmation link",
      sending: "Sending…",
      sent: "If this address has a TATO account, a confirmation link is on its way. It works for one hour.",
      sendFailed: "That did not go through. Try again in a minute.",
      whatTitle: "What is deleted",
      whatOwner:
        "If you own the workspace: the workspace and everything in it — vehicles, trips, owners and their statements, photos and files, messages, the rental site and your team’s accounts.",
      whatMember: "If you are a team member: your own sign-in. The workspace and its records stay with its owner.",
      keepTitle: "What we keep, and for how long",
      keepBody:
        "We delete within 30 days of your confirmation. Records the law requires us to keep, such as payment and tax records, are kept for as long as required (generally up to 7 years). Backups expire on their own schedule.",
      contact: (email: string) => `Questions: ${email}`,
      // The confirmation page behind the emailed link.
      confirmTitle: "Confirm deleting your account",
      confirmBody: (email: string) =>
        `Ask for the TATO account ${email} to be deleted. We delete it within 30 days and email you when it is done. Until then you can cancel by replying to the confirmation email.`,
      confirmButton: "Yes, delete my account",
      confirmWorking: "Sending…",
      confirmDone: "Your request is in. We will delete the account within 30 days and email you when it is done.",
      confirmBad: "This link is not valid or has expired. Ask again from the account-deletion page.",
      confirmFailed: "That did not go through. Try again in a minute.",
      backToForm: "Back to the account-deletion page",
      // Emails.
      linkMailSubject: "Confirm deleting your TATO account",
      linkMailBody: (url: string) =>
        [
          "Someone asked for this TATO account to be deleted.",
          "",
          `To confirm, open this link within one hour: ${url}`,
          "",
          "If it was not you, ignore this email. Nothing is deleted unless the link is opened and confirmed.",
        ].join("\n"),
      doneMailSubject: "We received your request to delete your TATO account",
      doneMailBody: (email: string) =>
        [
          `We received your request to delete the TATO account ${email}.`,
          "",
          "We will delete it within 30 days and email you when it is done.",
          "",
          "Changed your mind? Reply to this email before then and we will cancel the request.",
        ].join("\n"),
    },
  },
  zh: {
    accountDeletion: {
      metaTitle: "删除你的 TATO 账号",
      title: "删除你的 TATO 账号",
      intro:
        "这个页面面向有 TATO 账号的人：车队经营者和他们的团队成员，包括使用 TATO 员工 App 和 Walkaround App 的人。租车的客人没有 TATO 账号；想删除你的预订资料，请联系你租车的那家公司。",
      signedInTitle: "能登录的话",
      signedInBody: "登录后点任意页面上的「联系我们」按钮申请删除账号；也可以用下面的表单，填你登录用的邮箱。",
      formTitle: "不登录也可以申请",
      formBody: "填写你的 TATO 账号邮箱。如果这个邮箱有账号，我们会往这个邮箱发一个确认链接。打开链接并确认之前，什么都不会发生。",
      emailLabel: "邮箱",
      send: "发送确认链接",
      sending: "发送中…",
      sent: "如果这个邮箱有 TATO 账号，确认链接已经发出，一小时内有效。",
      sendFailed: "没有发出去，请过一分钟再试。",
      whatTitle: "会删除什么",
      whatOwner: "如果你是工作区的所有者：整个工作区和里面的一切——车辆、订单、车主和对账单、照片和文件、消息、租车网站，以及你团队成员的账号。",
      whatMember: "如果你是团队成员：只删除你自己的登录账号，工作区和里面的记录仍归所有者。",
      keepTitle: "保留什么、保留多久",
      keepBody: "我们在你确认后 30 天内删除。法律要求保留的记录（比如付款和税务记录）按要求保留，一般最长 7 年。备份按各自的周期自动过期。",
      contact: (email: string) => `有问题请联系：${email}`,
      confirmTitle: "确认删除账号",
      confirmBody: (email: string) =>
        `申请删除 TATO 账号 ${email}。我们会在 30 天内删除，完成后发邮件通知你。在那之前，回复确认邮件就可以撤销。`,
      confirmButton: "确认，删除我的账号",
      confirmWorking: "提交中…",
      confirmDone: "申请已提交。我们会在 30 天内删除这个账号，完成后发邮件通知你。",
      confirmBad: "这个链接无效或已过期，请回到账号删除页重新申请。",
      confirmFailed: "没有提交成功，请过一分钟再试。",
      backToForm: "回到账号删除页",
      linkMailSubject: "确认删除你的 TATO 账号",
      linkMailBody: (url: string) =>
        [
          "有人申请删除这个 TATO 账号。",
          "",
          `如果是你本人，请在一小时内打开这个链接确认：${url}`,
          "",
          "如果不是你，忽略这封邮件即可。不打开链接确认，什么都不会删除。",
        ].join("\n"),
      doneMailSubject: "我们已收到你删除 TATO 账号的申请",
      doneMailBody: (email: string) =>
        [
          `我们已收到删除 TATO 账号 ${email} 的申请。`,
          "",
          "我们会在 30 天内删除，完成后发邮件通知你。",
          "",
          "改主意了？在那之前回复这封邮件，我们就撤销申请。",
        ].join("\n"),
    },
  },
};
