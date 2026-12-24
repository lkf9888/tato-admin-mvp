import { notFound } from "next/navigation";

import { carManagerConfig } from "@/lib/car-manager-auth";
import { getI18n } from "@/lib/i18n-server";

import { bindCarManagerAction } from "./actions";
import { pendingBind } from "./pending";

export const dynamic = "force-dynamic";

const COPY = {
  zh: {
    title: "从车管家进入 TATO",
    intro: "第一次从车管家进入，请输入你自己的 TATO 账号和密码，绑定一次。以后从车管家点 TATO 就直接进来。",
    email: "TATO 邮箱",
    password: "TATO 密码",
    submit: "绑定并进入",
    invalid: "邮箱或密码不对，或这个账号不属于 SpeedX。",
    changed: "另一个页面开始了新的车管家登录，请回到车管家重新点一次 TATO。",
    who: "车管家账号",
    throttled: "试错次数太多，请 15 分钟后再试。",
    failedTitle: "没能从车管家进入",
    failed: "这次进入已过期或没有通过车管家的校验。请回到车管家再点一次 TATO，或直接用账号密码登录。",
    back: "回到车管家",
    login: "用账号密码登录",
  },
  en: {
    title: "Enter TATO from Car Manager",
    intro: "The first time you come from Car Manager, sign in once with your own TATO email and password to link the accounts. After that, TATO opens straight from Car Manager.",
    email: "TATO email",
    password: "TATO password",
    submit: "Link and continue",
    invalid: "That email or password is wrong, or the account is not part of SpeedX.",
    changed: "Another tab started a new Car Manager sign-in. Open TATO from Car Manager again.",
    who: "Car Manager account",
    throttled: "Too many tries. Try again in 15 minutes.",
    failedTitle: "Could not enter from Car Manager",
    failed: "This sign-in expired or was not confirmed by Car Manager. Open TATO from Car Manager again, or sign in with your email and password.",
    back: "Back to Car Manager",
    login: "Sign in with password",
  },
};

export default async function CarManagerBindPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; failed?: string }>;
}) {
  const config = carManagerConfig();
  if (!config) notFound();
  const [params, { locale }, pending] = await Promise.all([searchParams, getI18n(), pendingBind()]);
  const t = locale === "en" ? COPY.en : COPY.zh;

  const error =
    params.error === "invalid" ? t.invalid : params.error === "changed" ? t.changed : params.error === "throttled" ? t.throttled : null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#F6F6F7] px-4 py-10 text-[#15171C]">
      <div className="w-full max-w-sm rounded-[12px] border border-[#E6E7EA] bg-white p-6">
        <p className="text-[12px] font-light tracking-[0.3em] text-[#5F646C]">CAR MANAGER</p>
        {pending ? (
          <>
            <h1 className="mt-2 text-[17px] font-semibold">{t.title}</h1>
            <p className="mt-2 text-[13px] leading-5 text-[#5F646C]">{t.intro}</p>
            {pending.session.email ? (
              <p className="mt-3 text-[13px] text-[#5F646C]">
                {t.who}：<span className="text-[#15171C]">{pending.session.email}</span>
              </p>
            ) : null}
            <form action={bindCarManagerAction} className="mt-5 space-y-4">
              <input type="hidden" name="pending" value={pending.session.id} />
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium">{t.email}</span>
                <input
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  defaultValue={pending.session.email ?? ""}
                  className="h-11 w-full rounded-[10px] border border-[#E6E7EA] px-3 text-[15px] outline-none focus:border-[#15171C]"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium">{t.password}</span>
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  autoFocus
                  className="h-11 w-full rounded-[10px] border border-[#E6E7EA] px-3 text-[15px] outline-none focus:border-[#15171C]"
                />
              </label>
              {error ? (
                <p role="alert" className="rounded-[10px] bg-[#FEF3F2] px-3 py-2 text-[13px] text-[#B42318]">
                  {error}
                </p>
              ) : null}
              <button className="h-11 w-full rounded-[10px] bg-[#15171C] text-[15px] font-medium text-white">
                {t.submit}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="mt-2 text-[17px] font-semibold">{t.failedTitle}</h1>
            <p className="mt-2 text-[13px] leading-5 text-[#5F646C]">{t.failed}</p>
            <div className="mt-5 flex flex-col gap-2">
              <a
                href={`${config.appUrl}/`}
                className="flex h-11 items-center justify-center rounded-[10px] bg-[#15171C] text-[15px] font-medium text-white"
              >
                {t.back}
              </a>
              <a
                href="/login"
                className="flex h-11 items-center justify-center rounded-[10px] border border-[#E6E7EA] text-[15px] font-medium"
              >
                {t.login}
              </a>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
