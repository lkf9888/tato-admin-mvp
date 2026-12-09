import "server-only";

import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";

import { getUploadRoot, isImageAttachment, isVideoAttachment, resolveUploadPath } from "@/lib/uploads";

/** Grid cells are at most ~300 CSS px wide; 384 stays sharp on a 1.25x screen. */
export const THUMB_WIDTH = 384;

/**
 * A small WebP of an uploaded photo, for the photo grids: a phone on a
 * mobile connection should not pull a 5 MB original for a 150 px square.
 *
 * Made once with sharp and kept under `<uploads>/.thumbs/`, keyed by the
 * attachment id -- an attachment's file never changes after upload. Returns
 * null for anything sharp cannot read (videos, PDFs, HEIC: the prebuilt
 * libvips has no HEVC decoder), and the caller then serves the original,
 * exactly as before. A failure to write the cache only costs a re-make.
 */
export async function readAttachmentThumb(attachment: {
  id: string;
  pathname: string;
  contentType: string | null;
  filename: string | null;
}): Promise<Buffer | null> {
  if (isVideoAttachment(attachment.contentType, attachment.filename)) return null;
  if (!isImageAttachment(attachment.contentType, attachment.filename)) return null;

  const cachePath = path.join(getUploadRoot(), ".thumbs", `${attachment.id}-${THUMB_WIDTH}.webp`);
  const cached = await readFile(cachePath).catch(() => null);
  if (cached) return cached;

  let thumb: Buffer;
  try {
    const sharp = (await import("sharp")).default;
    thumb = await sharp(resolveUploadPath(attachment.pathname), { failOn: "none" })
      .rotate() // honour EXIF orientation: phone photos are stored sideways
      .resize({ width: THUMB_WIDTH, height: THUMB_WIDTH, fit: "cover", withoutEnlargement: true })
      .webp({ quality: 70 })
      .toBuffer();
  } catch {
    return null;
  }

  try {
    await mkdir(path.dirname(cachePath), { recursive: true });
    const tmp = `${cachePath}.${process.pid}.tmp`;
    await writeFile(tmp, thumb);
    await rename(tmp, cachePath);
  } catch {
    // A full or read-only volume: serve this one, make it again next time.
  }
  return thumb;
}
