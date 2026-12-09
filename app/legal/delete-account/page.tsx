import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DeleteAccountRequestForm } from "@/components/delete-account-forms";
import { getI18n } from "@/lib/i18n-server";
import { getSiteForCurrentRequest } from "@/lib/rental-site";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getI18n();
  return { title: `${messages.accountDeletion.metaTitle} | TATO` };
}

/**
 * The public, signed-out way to ask for a TATO account to be deleted: the
 * page Google Play's account-deletion policy requires, linked from the
 * store listings. Platform host only -- a rental site's domain has renters,
 * who have no TATO account.
 */
export default async function DeleteAccountPage() {
  if (await getSiteForCurrentRequest()) notFound();
  const { locale, messages } = await getI18n();
  const copy = messages.accountDeletion;
  const contactEmail = process.env.LEGAL_CONTACT_EMAIL?.trim() || process.env.FEEDBACK_RECIPIENT_EMAIL?.trim();
  return (
    <div className="min-h-screen bg-[var(--surface-muted)]">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="text-[15px] font-bold text-[var(--ink)]">
            TATO
          </Link>
          <nav className="flex gap-4 text-[13px] text-[var(--ink-mid)]">
            <Link href="/legal/privacy">{messages.legal.privacyLink}</Link>
            <Link href="/legal/terms">{messages.legal.termsLink}</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-7 bg-white px-4 py-8 text-[14px] leading-6 text-[var(--ink)] sm:px-6">
        <div>
          <h1 className="text-[22px] font-bold">{copy.title}</h1>
          <p className="mt-3 text-[var(--ink-mid)]">{copy.intro}</p>
        </div>
        <section>
          <h2 className="text-[15px] font-semibold">{copy.signedInTitle}</h2>
          <p className="mt-1.5 text-[var(--ink-mid)]">{copy.signedInBody}</p>
        </section>
        <section>
          <h2 className="text-[15px] font-semibold">{copy.formTitle}</h2>
          <p className="mt-1.5 text-[var(--ink-mid)]">{copy.formBody}</p>
          <DeleteAccountRequestForm locale={locale} />
        </section>
        <section>
          <h2 className="text-[15px] font-semibold">{copy.whatTitle}</h2>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[var(--ink-mid)]">
            <li>{copy.whatOwner}</li>
            <li>{copy.whatMember}</li>
          </ul>
        </section>
        <section>
          <h2 className="text-[15px] font-semibold">{copy.keepTitle}</h2>
          <p className="mt-1.5 text-[var(--ink-mid)]">{copy.keepBody}</p>
        </section>
        {contactEmail ? <p className="text-[var(--ink-mid)]">{copy.contact(contactEmail)}</p> : null}
      </main>
    </div>
  );
}
