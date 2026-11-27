import "server-only";

import { sendMail } from "@/lib/email";

/**
 * Contract emails (layout rebuilt from HostHub's, v1.93.0).
 *
 * Bilingual, English first and Chinese below: TATO keeps no language for a
 * renter, renters here read either, and an agreement they cannot read is not
 * one they can be held to. Each arrives under the operator's own brand and
 * sender when they have one (`lib/site-sender`), never under TATO's.
 *
 * Email clients are not browsers -- no flexbox, no <style> in Gmail, Outlook
 * renders through Word -- so the layout is tables with inline styles. Every
 * text node carries an explicit colour and every cell an explicit background:
 * dark-mode clients invert whatever is left unstated. The button sets its
 * colour on the <a> and on an inner <span>, because Gmail and Outlook each
 * override one of them.
 */

type Brand = {
  /** Whose name the mail arrives under. Defaults to TATO. */
  brandName?: string | null;
  /** The operator's own sender, when they have one. */
  from?: string | null;
};

type ContractSigningEmailInput = Brand & {
  to: string;
  recipientName: string;
  contractTitle: string;
  senderName: string | null;
  signingUrl: string;
  message?: string | null;
  /** A reminder about a link already sent, rather than the first invitation. */
  reminder?: boolean;
};

type ContractCompletedEmailInput = Brand & {
  to: string;
  recipientName: string;
  contractTitle: string;
  signedPdfUrl: string;
  signedPdfAttachment?: {
    filename: string;
    content: Buffer;
    contentType: string;
  };
};

type ContractDeclinedEmailInput = Brand & {
  to: string;
  hostName: string | null;
  signerName: string;
  contractTitle: string;
  reason: string;
};

export type ContractEmailResult =
  | { ok: true; status: "sent" }
  | { ok: false; status: "not_configured" | "failed"; error?: string };

const BRAND_BLUE = "#2563eb";
const INK = "#111827";
const MUTED = "#6b7280";
const LINE = "#e5e7eb";

function brandOf(input: Brand) {
  return input.brandName?.trim() || "TATO";
}

export async function sendContractSigningEmail(
  input: ContractSigningEmailInput,
): Promise<ContractEmailResult> {
  const { subject, text, html } = renderContractSigningEmail(input);
  return toContractResult(
    await sendMail({ to: input.to, subject, text, html, from: input.from ?? undefined, timeoutMs: 30_000 }),
  );
}

/** Rendering is separate from sending so the templates can be previewed. */
export function renderContractSigningEmail(input: ContractSigningEmailInput) {
  const brand = brandOf(input);
  const sender = input.senderName?.trim() || brand;
  const subject = input.reminder
    ? `[${brand}] Reminder: please sign ${input.contractTitle} / 提醒：请签署电子合约`
    : `[${brand}] Please sign: ${input.contractTitle} / 请签署电子合约`;
  const text = [
    `Hi ${input.recipientName},`,
    "",
    input.reminder
      ? `A reminder: ${sender} is still waiting for your signature.`
      : `${sender} has sent you an agreement to review and sign.`,
    "",
    `Agreement: ${input.contractTitle}`,
    input.message ? `Message: ${input.message}` : null,
    "",
    `Review and sign: ${input.signingUrl}`,
    "",
    "This signing link is yours alone; please do not forward it.",
    "",
    input.reminder
      ? `${input.recipientName}，您好：${sender} 还在等您签署这份电子合约，请点击上面的链接签署。这个链接只属于您本人，请不要转发。`
      : `${input.recipientName}，您好：${sender} 给您发来一份需要查看并签署的电子合约，请点击上面的链接签署。这个链接只属于您本人，请不要转发。`,
    "",
    brand,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  const lead = input.reminder
    ? `${escapeHtml(sender)} is still waiting for your signature.`
    : `${escapeHtml(sender)} has sent you an agreement to sign.`;
  const leadZh = input.reminder
    ? `${escapeHtml(sender)} 还在等您签署这份合约。`
    : `${escapeHtml(sender)} 给您发来一份需要签署的合约。`;
  const inner = `
            <tr>
              <td align="center" bgcolor="${BRAND_BLUE}" style="background-color:${BRAND_BLUE};padding:34px 28px;">
                <div style="font-size:34px;line-height:1;color:#ffffff;">&#9998;</div>
                <p style="margin:14px 0 4px;color:#ffffff;font-size:17px;line-height:1.5;font-weight:600;">${lead}</p>
                <p style="margin:0 0 22px;color:#dbeafe;font-size:14px;line-height:1.5;">${leadZh}</p>
                ${ctaButton(input.signingUrl, "Review and sign / 查看并签署", "#f5b301")}
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px 6px;background-color:#ffffff;">
                <p style="margin:0 0 4px;color:${INK};font-size:15px;">Hi ${escapeHtml(input.recipientName)}, / ${escapeHtml(input.recipientName)}，您好：</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  ${detailRow("Agreement / 合约", escapeHtml(input.contractTitle))}
                  ${detailRow("From / 发件人", escapeHtml(sender), !input.message)}
                  ${
                    input.message
                      ? detailRow(
                          "Message / 备注",
                          `<span style="color:${INK};line-height:1.6;">${escapeHtml(input.message)}</span>`,
                          true,
                        )
                      : ""
                  }
                </table>
                <p style="margin:20px 0 0;color:${MUTED};font-size:12px;line-height:1.6;word-break:break-all;">
                  If the button does not work, open this link: / 按钮打不开时，请打开这个链接：<br />
                  <a href="${escapeHtml(input.signingUrl)}" style="color:${BRAND_BLUE};">${escapeHtml(input.signingUrl)}</a>
                </p>
              </td>
            </tr>`;
  const html = emailShell(inner, {
    brand,
    footer:
      "This signing link is yours alone; please do not forward it.<br />这个签署链接只属于您本人，请不要转发。",
  });
  return { subject, text, html };
}

export async function sendContractCompletedEmail(
  input: ContractCompletedEmailInput,
): Promise<ContractEmailResult> {
  const { subject, text, html } = renderContractCompletedEmail(input);
  return toContractResult(
    await sendMail({
      to: input.to,
      subject,
      text,
      html,
      from: input.from ?? undefined,
      attachments: input.signedPdfAttachment
        ? [
            {
              filename: input.signedPdfAttachment.filename,
              content: input.signedPdfAttachment.content.toString("base64"),
              contentType: input.signedPdfAttachment.contentType,
            },
          ]
        : undefined,
      timeoutMs: 60_000,
    }),
  );
}

export function renderContractCompletedEmail(input: ContractCompletedEmailInput) {
  const brand = brandOf(input);
  const subject = `[${brand}] Signed: ${input.contractTitle} / 电子合约已完成`;
  const text = [
    `Hi ${input.recipientName},`,
    "",
    "Everyone has signed the agreement. Download the signed copy here:",
    input.signedPdfUrl,
    input.signedPdfAttachment ? "It is also attached to this email." : null,
    "",
    `Agreement: ${input.contractTitle}`,
    "",
    `${input.recipientName}，您好：这份电子合约已经全部签署完成，可以从上面的链接下载${input.signedPdfAttachment ? "，附件里也有一份" : ""}。`,
    "",
    brand,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  const inner = `
            <tr>
              <td align="center" bgcolor="#047857" style="background-color:#047857;padding:34px 28px;">
                <div style="font-size:34px;line-height:1;color:#ffffff;">&#10003;</div>
                <p style="margin:14px 0 4px;color:#ffffff;font-size:17px;line-height:1.5;font-weight:600;">Everyone has signed.</p>
                <p style="margin:0 0 22px;color:#d1fae5;font-size:14px;line-height:1.5;">合约已全部签署完成。</p>
                ${ctaButton(input.signedPdfUrl, "Download the signed PDF / 下载已签署 PDF", INK)}
              </td>
            </tr>
            <tr>
              <td style="padding:26px 28px 6px;background-color:#ffffff;">
                <p style="margin:0 0 4px;color:${INK};font-size:15px;">Hi ${escapeHtml(input.recipientName)}, / ${escapeHtml(input.recipientName)}，您好：</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  ${detailRow("Agreement / 合约", escapeHtml(input.contractTitle), true)}
                </table>
                ${
                  input.signedPdfAttachment
                    ? `<p style="margin:16px 0 0;color:${MUTED};font-size:12px;line-height:1.6;">Your copy is also attached. / 已签署的合约也在附件里。</p>`
                    : ""
                }
              </td>
            </tr>`;
  return { subject, text, html: emailShell(inner, { brand, footer: escapeHtml(brand) }) };
}

/** Tell the operator a signer said no. */
export async function sendContractDeclinedEmail(
  input: ContractDeclinedEmailInput,
): Promise<ContractEmailResult> {
  const brand = brandOf(input);
  const subject = `[${brand}] Declined: ${input.contractTitle} / 签署人拒签`;
  const host = input.hostName?.trim() || "there";
  const text = [
    `Hi ${host},`,
    "",
    `${input.signerName} declined to sign "${input.contractTitle}". The contract has been voided.`,
    input.reason ? `Reason: ${input.reason}` : null,
    "",
    `${input.signerName} 拒绝签署「${input.contractTitle}」，这份合同已作废。${input.reason ? `原因：${input.reason}` : ""}`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  const inner = `
            <tr>
              <td style="padding:26px 28px 6px;background-color:#ffffff;">
                <p style="margin:0 0 4px;color:${INK};font-size:15px;">Hi ${escapeHtml(host)},</p>
                <p style="margin:12px 0 4px;color:${INK};font-size:15px;line-height:1.6;">${escapeHtml(input.signerName)} declined to sign <strong>${escapeHtml(input.contractTitle)}</strong>. The contract has been voided.</p>
                <p style="margin:0 0 12px;color:${MUTED};font-size:14px;line-height:1.6;">${escapeHtml(input.signerName)} 拒绝签署「${escapeHtml(input.contractTitle)}」，这份合同已作废。</p>
                ${
                  input.reason
                    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${detailRow("Reason / 原因", escapeHtml(input.reason), true)}</table>`
                    : ""
                }
              </td>
            </tr>`;
  const html = emailShell(inner, { brand, footer: escapeHtml(brand) });
  return toContractResult(
    await sendMail({ to: input.to, subject, text, html, from: input.from ?? undefined, timeoutMs: 30_000 }),
  );
}

function emailShell(inner: string, options: { brand: string; footer: string }) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="light only" />
    <meta name="supported-color-schemes" content="light only" />
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border:1px solid ${LINE};border-radius:14px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,'PingFang SC','Microsoft YaHei',sans-serif;">
            <tr>
              <td style="padding:20px 28px;border-bottom:1px solid ${LINE};background-color:#ffffff;">
                <span style="font-size:16px;font-weight:700;color:${INK};letter-spacing:-.01em;">${escapeHtml(options.brand)}</span>
                <span style="font-size:13px;color:${MUTED};"> &nbsp;eSignature · 电子签名</span>
              </td>
            </tr>
            ${inner}
            <tr>
              <td style="padding:18px 28px 26px;background-color:#ffffff;border-top:1px solid ${LINE};">
                <p style="margin:0;color:${MUTED};font-size:12px;line-height:1.6;">${options.footer}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function ctaButton(url: string, label: string, background: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td align="center" bgcolor="${background}" style="background-color:${background};border-radius:8px;">
        <a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;padding:15px 32px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;background-color:${background};"><span style="color:#ffffff;text-decoration:none;">${escapeHtml(label)}</span></a>
      </td>
    </tr>
  </table>`;
}

function detailRow(label: string, value: string, last = false) {
  return `<tr>
    <td style="padding:10px 0;${last ? "" : `border-bottom:1px solid ${LINE};`}">
      <span style="display:block;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:${MUTED};">${escapeHtml(label)}</span>
      <span style="display:block;margin-top:3px;font-size:14px;color:${INK};">${value}</span>
    </td>
  </tr>`;
}

function toContractResult(result: { ok: boolean; reason?: string }): ContractEmailResult {
  if (result.ok) return { ok: true, status: "sent" };
  if (result.reason === "smtp_not_configured") {
    return { ok: false, status: "not_configured", error: result.reason };
  }
  return { ok: false, status: "failed", error: result.reason };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
