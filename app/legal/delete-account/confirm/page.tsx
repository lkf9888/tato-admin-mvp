import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DeleteAccountConfirmButton } from "@/components/delete-account-forms";
import { findDeleteRequestUser } from "@/lib/account-deletion";
import { getI18n } from "@/lib/i18n-server";
import { getSiteForCurrentRequest } from "@/lib/rental-site";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getI18n();
  return { title: `${messages.accountDeletion.confirmTitle} | TATO`, robots: { index: false } };
}

type SearchParams = Promise<{ token?: string }>;

/**
 * Behind the emailed link. Opening it changes nothing -- the button does,
 * so a mail scanner that follows links cannot file a deletion request.
 */
export default async function DeleteAccountConfirmPage({ searchParams }: { searchParams: SearchParams }) {
  if (await getSiteForCurrentRequest()) notFound();
  const { token } = await searchParams;
  const { locale, messages } = await getI18n();
  const copy = messages.accountDeletion;
  const user = await findDeleteRequestUser(token);
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--surface-muted)] p-4">
      <div className="w-full max-w-md rounded-xl border border-[var(--line)] bg-white p-6 text-[14px] leading-6 text-[var(--ink)]">
        <h1 className="mb-3 text-[18px] font-semibold">{copy.confirmTitle}</h1>
        {user && token ? (
          <>
            <p className="mb-3 text-[var(--ink-mid)]">{copy.confirmBody(user.email)}</p>
            <p className="mb-5 text-[var(--ink-mid)]">{user.role === "OWNER" ? copy.whatOwner : copy.whatMember}</p>
            <DeleteAccountConfirmButton token={token} locale={locale} />
          </>
        ) : (
          <>
            <p className="text-[var(--ink-mid)]">{copy.confirmBad}</p>
            <Link href="/legal/delete-account" className="mt-4 inline-block text-[13px] font-semibold underline">
              {copy.backToForm}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
