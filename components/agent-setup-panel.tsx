"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Token = {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

/** The read API's endpoints, for the operator handing them to an
 *  agent. The machine-readable version lives at GET /api/agent, which
 *  is what the agent itself should call. */
const READ_ENDPOINTS: Array<[string, string]> = [
  ["GET /api/agent", "接口目录：所有端点、参数、返回格式"],
  ["GET /api/agent/account", "账户总览：车队规模、订单状态、本月收入、待处理事项"],
  ["GET /api/agent/vehicles", "车队"],
  ["GET /api/agent/orders", "订单，可按状态/来源/车辆/车主/日期筛选"],
  ["GET /api/agent/orders/{id}", "单笔订单，含 Turo 的逐项收费明细"],
  ["GET /api/agent/owners", "分成车主、当前佣金条款、余额"],
  ["GET /api/agent/owners/{id}/ledger", "某个车主的流水账"],
  ["GET /api/agent/threads", "客人会话"],
  ["GET /api/agent/pending-orders", "未能挂到车上的预订——等人决定的那些"],
];

/** What a read-write token adds. Both feed import code that already
 *  exists -- the CSV page's and the booking mail's -- so a trip written
 *  here is matched, deduplicated and parked exactly as one arriving any
 *  other way. */
const WRITE_ENDPOINTS: Array<[string, string]> = [
  ["POST /api/agent/imports", "上传 Turo 导出的 CSV 原文——带车牌和金额，和手动导入 CSV 同一套逻辑"],
  ["POST /api/agent/trips", "逐笔推送从 Turo 行程页读到的订单——和预订邮件同一套配车规则，配不上就进待分配，不写金额"],
  ["GET /api/agent/reservations", "该去读哪些会话：按最近的客人消息排序的预订号"],
  ["POST /api/agent/messages", "写入 Turo 会话，包括你发给客人的回复——邮件里只有客人那一半。只记录，不会发出任何消息"],
];

/** What the separate "edit the message library" tick adds. */
const TEMPLATE_ENDPOINTS: Array<[string, string]> = [
  ["POST /api/agent/message-templates", "新增消息库条目；带 id 就是整条替换。和网页同一套校验"],
  ["DELETE /api/agent/message-templates", "删除一条；用到它的定时消息规则会停止发送"],
];

/** Memory, for a workspace whose library has moved there. */
const MEMORY_READ: Array<[string, string]> = [
  ["GET /api/agent/memory/context", "一笔订单（或一台车）适用的全部记忆，回客人之前先读这个"],
  ["GET /api/agent/memory", "搜索全部记忆，和还在等你确认的建议"],
  ["GET /api/agent/memory/{id}", "一条记忆的历史版本"],
];
const MEMORY_PROPOSE: Array<[string, string]> = [
  ["POST /api/agent/memory/proposals", "提一条新增、修改或删除的建议；你在记忆页确认后才生效"],
];
const MEMORY_WRITE: Array<[string, string]> = [
  ["POST /api/agent/memory", "新增一条；带你的原话就立即生效，不带就当成建议等你确认"],
  ["POST /api/agent/memory/{id}", "修改、删除、确认、恢复；一律要带你的原话，原话记进历史"],
];

export function AgentSetupPanel({
  appUrl,
  onMemory,
  isOwner,
  tokens,
  title,
}: {
  appUrl: string;
  /** The message library has moved to memory. */
  onMemory: boolean;
  /** Only the owner may hand out the right to change memory outright. */
  isOwner: boolean;
  tokens: Token[];
  title: string;
}) {
  const router = useRouter();
  const [mintedRead, setMintedRead] = useState<{ token: string; write: boolean; marketing?: boolean } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [busyRead, setBusyRead] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  // Its own tick, off by default and never part of a preset: editing
  // the library changes what the AI says to guests.
  const [allowTemplates, setAllowTemplates] = useState(false);
  // On memory that splits in two: suggesting, which the owner confirms,
  // and changing it outright.
  const [allowPropose, setAllowPropose] = useState(false);
  const [allowMemory, setAllowMemory] = useState(false);
  // Same: a sent contract emails its first signer at once and cannot be
  // recalled, so sending is never part of a preset either.
  const [allowContracts, setAllowContracts] = useState(false);

  /** Read-only by default; `write` adds `orders:write` for an agent
   *  that imports trips. Two separate tokens rather than one upgraded
   *  in place, so an automation that only reports can never be handed
   *  a credential that edits the calendar. */
  async function mintApiToken(write: boolean) {
    if (busyRead) return;
    setBusyRead(true);
    try {
      const response = await fetch("/api/agent/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${write ? "读写 API" : "只读 API"}${allowTemplates ? " · 可改消息库" : ""}${allowMemory ? " · 可改记忆" : allowPropose ? " · 可提建议" : ""}${allowContracts ? " · 可发合同" : ""}`,
          scopes: [
            ...(write ? ["read", "orders:write", "messages:write"] : ["read"]),
            ...(allowTemplates ? ["templates:write"] : []),
            ...(allowPropose ? ["memory:propose"] : []),
            ...(allowMemory ? ["memory:write"] : []),
            ...(allowContracts ? ["contracts:send"] : []),
          ],
        }),
      });
      const data = (await response.json()) as { token?: string };
      if (data.token) {
        setMintedRead({ token: data.token, write });
        router.refresh();
      }
    } finally {
      setBusyRead(false);
    }
  }

  /** Aggregates only, for a marketing assistant: `marketing:read` and
   *  nothing else, so it cannot reach orders or guests. Never combined
   *  with the ticks above. */
  async function mintMarketingToken() {
    if (busyRead) return;
    setBusyRead(true);
    try {
      const response = await fetch("/api/agent/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "营销只读（只有汇总数据）", scopes: ["marketing:read"] }),
      });
      const data = (await response.json()) as { token?: string };
      if (data.token) {
        setMintedRead({ token: data.token, write: false, marketing: true });
        router.refresh();
      }
    } finally {
      setBusyRead(false);
    }
  }

  async function revoke(id: string) {
    if (revoking) return;
    if (!window.confirm("吊销后，用这个令牌的 Agent 立即失效，不能恢复。继续？")) return;
    setRevoking(id);
    try {
      await fetch("/api/agent/tokens", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      router.refresh();
    } finally {
      setRevoking(null);
    }
  }

  async function copyCurl() {
    await navigator.clipboard
      .writeText(
        `curl -H "Authorization: Bearer $TATO_TOKEN" ${appUrl}/api/agent/account`,
      )
      .catch(() => null);
    setCopiedCurl(true);
  }

  return (
    <div className="space-y-3">
      <h1 className="sr-only">{title}</h1>

      {/* Anchored: account settings links here to issue a token. */}
      <section
        id="api"
        className="scroll-mt-4 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-3 sm:px-4"
      >
        <h2 className="t-title text-[var(--ink)]">API</h2>
        <p className="mt-1 text-[12px] leading-5 text-[var(--ink-soft)]">
          给 AI Agent 或脚本用。<strong>只读令牌</strong>只能读——订单、金额、分成规则、流水账都改不了。
          <strong>读写令牌</strong>另外能把 Turo 的订单导进来（新建或更新订单，配不上车的放进待分配），
          还能写入 Turo 会话，包括你发给客人的回复；
          不会新建车辆，改不了分成规则，也删不掉任何东西。只需要读的 Agent，就给它只读的。
        </p>

        <div className="mt-2 rounded-md border border-[var(--line)] bg-[var(--surface-muted)] p-2.5">
          <p className="t-eyebrow text-[var(--ink-soft)]">基址</p>
          <code className="mt-0.5 block select-all break-all text-[12px] text-[var(--ink)]">
            {appUrl}/api/agent
          </code>
        </div>

        {mintedRead ? (
          <div className="mt-2 rounded-md border border-[var(--brand)] bg-[var(--brand-soft)] p-3">
            <p className="text-[11px] font-bold text-[var(--brand)]">
              {mintedRead.marketing ? "营销只读令牌" : mintedRead.write ? "读写令牌" : "只读令牌"} · 现在复制，之后无法再看到
            </p>
            <code className="mt-1 block select-all break-all text-[12px] text-[var(--ink)]">
              {mintedRead.token}
            </code>
          </div>
        ) : (
          <>
          {onMemory ? (
            <>
              <Tick checked={allowPropose} onChange={setAllowPropose} title="允许给记忆提建议">
                可以提新增、修改、删除的建议，你在记忆页点确认之后才生效。给 AI 助手一般勾这一项就够。
              </Tick>
              {isOwner ? (
                <Tick checked={allowMemory} onChange={setAllowMemory} title="允许直接改记忆">
                  带着你的原话，就能直接新增、修改、删除，不用你再点确认。系统核对不了原话真假，只会记进历史，所以只给你信得过的 Agent。只有账号所有者能勾这一项。
                </Tick>
              ) : null}
            </>
          ) : (
            <Tick checked={allowTemplates} onChange={setAllowTemplates} title="允许修改 AI 消息模板">
              新增、修改、删除消息库条目；每次修改记在操作记录里。改了库，AI 回客人的内容就跟着变，所以单独勾选。
            </Tick>
          )}
          <Tick checked={allowContracts} onChange={setAllowContracts} title="允许发送电子合同">
            用合同模板发出合同，第一位签署人立刻收到邮件，发出后收不回，只能在合同页作废。查看合同不需要勾这一项。
          </Tick>
          <div className="tap-row mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => mintApiToken(false)}
              disabled={busyRead}
              className="tap-press rounded-md bg-[var(--ink)] px-3 py-2 text-[12.5px] font-bold text-white disabled:opacity-50"
            >
              {busyRead ? "签发中…" : "签发只读令牌"}
            </button>
            <button
              type="button"
              onClick={() => mintApiToken(true)}
              disabled={busyRead}
              className="tap-press rounded-md border border-[var(--line-strong)] bg-white px-3 py-2 text-[12.5px] font-bold text-[var(--ink-mid)] disabled:opacity-50"
            >
              签发读写令牌
            </button>
          </div>
          <div className="mt-2 rounded-md border border-[var(--line)] p-2.5">
            <div className="tap-row flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block text-[12.5px] font-bold text-[var(--ink)]">营销只读令牌</span>
                <span className="block text-[11.5px] leading-4 text-[var(--ink-soft)]">
                  只能读 /api/agent/marketing 下的汇总数据：车队、每台车（只有品牌车型年份）、每月走势、车主收入的中位数。
                  读不到订单、客人、车牌和车主；上面的勾选对它不起作用。
                </span>
              </span>
              <button
                type="button"
                onClick={mintMarketingToken}
                disabled={busyRead}
                className="tap-press shrink-0 rounded-md border border-[var(--line-strong)] bg-white px-3 py-2 text-[12.5px] font-bold text-[var(--ink-mid)] disabled:opacity-50"
              >
                签发营销只读令牌
              </button>
            </div>
          </div>
          </>
        )}

        {tokens.length > 0 ? (
          <ul className="mt-3 space-y-1.5 border-t border-[var(--line)] pt-2">
            {tokens.map((token) => (
              <li key={token.id} className="flex items-baseline justify-between gap-2 text-[11.5px]">
                <span className="text-[var(--ink)]">
                  <span className="font-bold">{token.name}</span>{" "}
                  <code className="text-[var(--ink-soft)]">{token.tokenPrefix}…</code>{" "}
                  <span className="rounded border border-[var(--line)] px-1 py-0.5 text-[10px] text-[var(--ink-soft)]">
                    {token.scopes}
                  </span>
                </span>
                <span className="flex shrink-0 items-baseline gap-2 text-[var(--ink-soft)]">
                  {token.revokedAt
                    ? "已吊销"
                    : token.lastUsedAt
                      ? `最后使用 ${new Date(token.lastUsedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}`
                      : "未使用"}
                  {token.revokedAt ? null : (
                    <button
                      type="button"
                      onClick={() => revoke(token.id)}
                      disabled={revoking === token.id}
                      className="tap-press font-bold text-[var(--bad-fg)] disabled:opacity-50"
                    >
                      {revoking === token.id ? "吊销中…" : "吊销"}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-3 border-t border-[var(--line)] pt-2">
          <div className="tap-row flex flex-wrap items-center justify-between gap-2">
            <p className="t-eyebrow text-[var(--ink-soft)]">先试一下</p>
            <button
              type="button"
              onClick={copyCurl}
              className="tap-press rounded-md border border-[var(--line-strong)] bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-[var(--ink-mid)]"
            >
              {copiedCurl ? "已复制" : "复制 curl"}
            </button>
          </div>
          <code className="mt-1 block overflow-x-auto whitespace-pre text-[11px] leading-5 text-[var(--ink-mid)]">
            {`curl -H "Authorization: Bearer $TATO_TOKEN" \\\n  ${appUrl}/api/agent/account`}
          </code>
        </div>

        <div className="mt-3 border-t border-[var(--line)] pt-2">
          <p className="t-eyebrow text-[var(--ink-soft)]">能读什么</p>
          <ul className="mt-1.5 space-y-1">
            {[...READ_ENDPOINTS, ...(onMemory ? MEMORY_READ : [["GET /api/agent/message-templates", "消息模板"] as [string, string]])].map(([path, description]) => (
              <li key={path} className="text-[11.5px] leading-5">
                <code className="text-[var(--ink)]">{path}</code>
                <span className="text-[var(--ink-soft)]"> — {description}</span>
              </li>
            ))}
          </ul>
          <p className="t-eyebrow mt-3 text-[var(--ink-soft)]">读写令牌还能写</p>
          <ul className="mt-1.5 space-y-1">
            {WRITE_ENDPOINTS.map(([path, description]) => (
              <li key={path} className="text-[11.5px] leading-5">
                <code className="text-[var(--ink)]">{path}</code>
                <span className="text-[var(--ink-soft)]"> — {description}</span>
              </li>
            ))}
          </ul>
          {(onMemory
            ? ([
                ["勾了「允许给记忆提建议」还能", MEMORY_PROPOSE],
                ["勾了「允许直接改记忆」还能", MEMORY_WRITE],
              ] as const)
            : ([["勾了「允许修改 AI 消息模板」还能", TEMPLATE_ENDPOINTS]] as const)
          ).map(([heading, endpoints]) => (
            <div key={heading}>
              <p className="t-eyebrow mt-3 text-[var(--ink-soft)]">{heading}</p>
              <ul className="mt-1.5 space-y-1">
                {endpoints.map(([path, description]) => (
                  <li key={path} className="text-[11.5px] leading-5">
                    <code className="text-[var(--ink)]">{path}</code>
                    <span className="text-[var(--ink-soft)]"> — {description}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="mt-2 text-[11px] leading-4 text-[var(--ink-soft)]">
            把基址和令牌交给 Agent 就够了，剩下的它自己问：<code>GET /api/agent</code>{" "}
            会返回完整的接口目录、每个参数的含义和返回格式，不用它猜路径。
          </p>
          <p className="mt-1.5 text-[11px] leading-4 text-[var(--ink-soft)]">
            返回内容里包含客人的电话号码（自动化联系客人需要），所以这个令牌等同于持有客户个人信息，
            丢了就在上面吊销重签。
          </p>
        </div>
      </section>
    </div>
  );
}

function Tick({
  checked,
  onChange,
  title,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-md border border-[var(--line)] p-2.5">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]"
      />
      <span className="min-w-0">
        <span className="block text-[12.5px] font-bold text-[var(--ink)]">{title}</span>
        <span className="block text-[11.5px] leading-4 text-[var(--ink-soft)]">{children}</span>
      </span>
    </label>
  );
}
