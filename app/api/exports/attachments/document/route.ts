import { attachmentManifestResponse } from "@/lib/attachment-export";

/** The documents page's ZIP list: see ../route.ts. */
export async function GET(request: Request) {
  return attachmentManifestResponse(request, "document");
}
