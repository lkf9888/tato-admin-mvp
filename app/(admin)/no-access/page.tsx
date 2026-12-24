import Link from "next/link";

import { MobilePageHeader } from "@/components/mobile-chrome";
import { getI18n } from "@/lib/i18n-server";

/** Where a team member lands on a page their role or pages do not cover. */
export default async function NoAccessPage() {
  const { locale } = await getI18n();
  const zh = locale !== "en";
  return (
    <div className="mx-auto max-w-lg p-6 text-center max-sm:rounded-[12px] max-sm:border max-sm:border-[var(--line)] max-sm:bg-[var(--surface)] max-sm:px-4">
      <MobilePageHeader title={zh ? "没有权限" : "No access"} />
      <h1 className="font-serif text-2xl text-[var(--ink)] max-sm:font-sans max-sm:text-[17px] max-sm:font-semibold">{zh ? "没有权限" : "No access"}</h1>
      <p className="mt-2 text-sm text-[var(--ink-soft)] max-sm:text-[15px] max-sm:leading-6">
        {zh
          ? "你的账号没有打开这个页面的权限。需要的话，请账号的所有者在「账户设置 → 团队成员」里给你开。"
          : "Your account cannot open this page. The account owner can grant it under Account settings → Team."}
      </p>
      <Link href="/dashboard" className="btn-secondary mt-4 inline-flex max-sm:h-11 max-sm:w-full max-sm:items-center max-sm:justify-center max-sm:rounded-[10px] max-sm:text-[15px]">
        {zh ? "回到首页" : "Back to dashboard"}
      </Link>
    </div>
  );
}
