import { NAV_HOME, NAV_LINKS, NAV_SETTINGS } from "@/lib/car-manager-auth";

/**
 * The Car Manager bar, the same one 修车助手, 拍照屋 and 车辆定位 show: only
 * for a session that came in from Car Manager, never for /login sessions.
 * Every label and link is a constant.
 */
export function CarManagerBar({ mods }: { mods: string[] }) {
  const linkClass =
    "flex items-center whitespace-nowrap border-b-[3px] border-t-[3px] border-t-transparent border-transparent px-3 text-[#cfd7de] no-underline hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#7aa7c7] max-[520px]:px-2.5";
  return (
    <>
    {/* On wide screens the bar stays on top and TATO's fixed sidebar starts
        under it; on phones it scrolls away and TATO's sticky header takes
        the top. Scoped here so the shell itself needs no change. */}
    <style>{`@media (min-width:1024px){[data-car-manager-bar] aside.fixed{top:44px}}`}</style>
    <nav
      aria-label="Car Manager 平台"
      className="z-50 flex h-11 box-content items-stretch gap-0.5 overflow-x-auto bg-[#1c2430] px-3 pt-[env(safe-area-inset-top)] text-[14px] leading-none text-white lg:sticky lg:top-0"
    >
      <span className="mr-1 self-center whitespace-nowrap border-r border-white/20 pl-0.5 pr-3.5 text-[12px] font-light tracking-[0.3em] max-[520px]:hidden">
        CAR MANAGER
      </span>
      <a href={NAV_HOME} className={linkClass}>
        首页
      </a>
      {NAV_LINKS.filter((link) => mods.includes(link.mod)).map((link) => (
        <a
          key={link.mod}
          href={link.href}
          aria-current={link.mod === "tato" ? "page" : undefined}
          className={`${linkClass} aria-[current=page]:border-b-[#8fb3cf] aria-[current=page]:text-white`}
        >
          {link.label}
        </a>
      ))}
      <a href={NAV_SETTINGS} className={`${linkClass} ml-auto border-l border-l-white/15`}>
        设置
      </a>
    </nav>
    </>
  );
}
