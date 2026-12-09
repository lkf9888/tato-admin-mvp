import { attachmentManifestResponse } from "@/lib/attachment-export";

/**
 * The list of files a ZIP of the photos or documents page would hold --
 * paths and download links, no bytes. The browser fetches each file and
 * zips them itself (jszip), so a large archive never sits in the
 * server's memory or runs into a request timeout.
 */
export async function GET(request: Request) {
  return attachmentManifestResponse(request, "photo");
}
