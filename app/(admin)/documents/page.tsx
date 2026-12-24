import { AttachmentsZipButton } from "@/components/attachments-zip-button";
import { SearchableSelect } from "@/components/searchable-select";
import { requireAccessContext } from "@/lib/auth";
import { getI18n } from "@/lib/i18n-server";
import { AttachmentLibrary } from "@/components/attachment-library";
import { loadAttachmentPage } from "@/lib/attachment-list";
import { prisma } from "@/lib/prisma";
import { SEARCH_FIELD_PROPS } from "@/lib/search-field-props";

type SearchParams = Promise<{ vehicle?: string; q?: string }>;

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { workspace, vehicleIds: scope } = await requireAccessContext();
  const params = await searchParams;
  const selectedVehicleIds = params.vehicle ? params.vehicle.split(",").filter(Boolean) : [];
  const q = params.q?.trim() ?? "";

  const [{ locale }, vehicles, firstPage] = await Promise.all([
    getI18n(),
    prisma.vehicle.findMany({
      where: { workspaceId: workspace.id, ...(scope ? { id: { in: scope } } : {}) },
      orderBy: [{ plateNumber: "asc" }, { nickname: "asc" }],
      select: { id: true, plateNumber: true, nickname: true },
    }),
    loadAttachmentPage(workspace.id, { kind: "document", vehicleIds: selectedVehicleIds, q, scope }),
  ]);

  const copy =
    locale === "zh"
      ? {
          title: "合约文件",
          empty: "还没有上传合约文件。请在日历订单详情或车辆编辑里上传。",
          file: "文件",
          order: "关联对象",
          uploaded: "上传时间",
          open: "打开文件",
          vehicleFile: "车辆档案",
          filterLabel: "车辆",
          allVehicles: "全部车辆",
          search: "搜索",
          searchPlaceholder: "搜索文件名、车牌、车辆、租客、电话、合同号或备注",
          apply: "筛选",
          loadMore: "加载更多",
          loading: "加载中…",
          loadFailed: "加载失败，点此重试",
        }
      : {
          title: "Contract files",
          empty: "No contract files yet. Upload from a calendar order detail or vehicle editor.",
          file: "File",
          order: "Related item",
          uploaded: "Uploaded",
          open: "Open file",
          vehicleFile: "Vehicle file",
          filterLabel: "Vehicle",
          allVehicles: "All vehicles",
          search: "Search",
          searchPlaceholder: "Search file, plate, vehicle, renter, phone, contract, or notes",
          apply: "Filter",
          loadMore: "Load more",
          loading: "Loading…",
          loadFailed: "Couldn't load. Tap to retry",
        };
  const libraryQuery = new URLSearchParams({ vehicle: params.vehicle ?? "", q }).toString();
  const vehicleOptions = [
    { value: "", label: copy.allVehicles },
    ...vehicles.map((vehicle) => ({
      value: vehicle.id,
      label: `${vehicle.plateNumber} · ${vehicle.nickname}`,
      searchText: `${vehicle.plateNumber} ${vehicle.nickname}`,
    })),
  ];

  return (
    <div className="space-y-3">
      <h1 className="sr-only">{copy.title}</h1>

      {/* Phone (mobile design 2026-12, batch 4): no labels, the search
          and its button on one line, the vehicle under them -- two short
          rows instead of a form filling the first screen. */}
      <form className="grid gap-2 rounded-lg border border-[var(--line)] bg-white p-3 text-sm max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:rounded-[12px] max-sm:p-2.5 sm:grid-cols-[12rem_minmax(0,1fr)_auto]">
        <label className="block max-sm:order-3 max-sm:col-span-2">
          <span className="label max-sm:sr-only">{copy.filterLabel}</span>
          <SearchableSelect
            name="vehicle"
            defaultValue={selectedVehicleIds[0] ?? ""}
            options={vehicleOptions}
            placeholder={copy.allVehicles}
            searchPlaceholder={copy.filterLabel}
            className="input"
          />
        </label>
        <label className="block max-sm:order-1">
          <span className="label max-sm:sr-only">{copy.search}</span>
          <input type="search" name="q" {...SEARCH_FIELD_PROPS} defaultValue={q} placeholder={copy.searchPlaceholder} className="input" />
        </label>
        <button className="btn-primary self-end max-sm:order-2 max-sm:h-11">{copy.apply}</button>
      </form>
      <AttachmentsZipButton
        kind="document"
        vehicle={params.vehicle ?? ""}
        q={q}
        locale={locale}
        filename={`tato-documents-${new Date().toISOString().slice(0, 10)}.zip`}
      />

      {firstPage.items.length === 0 ? (
        <div className="card border-dashed p-10 text-center text-sm text-[var(--ink-soft)]">
          {copy.empty}
        </div>
      ) : (
        <AttachmentLibrary
          kind="document"
          initialItems={firstPage.items}
          initialCursor={firstPage.nextCursor}
          query={libraryQuery}
          locale={locale}
          copy={copy}
        />
      )}
    </div>
  );
}
