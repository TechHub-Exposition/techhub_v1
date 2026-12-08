/**
 * FR-SUB-6: cover images are cropped/resized/re-encoded in the browser before upload.
 * Canvas re-encoding also drops EXIF metadata (including GPS), which is the point.
 */

export const COVER_MAX_WIDTH = 1280;
export const COVER_ASPECT_RATIO = 16 / 9;
export const COVER_MAX_BYTES = 2 * 1024 * 1024;
export const COVER_MAX_INPUT_BYTES = 20 * 1024 * 1024;

const ALLOWED_COVER_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type CoverImageErrorReason =
  | "wrong_type"
  | "too_large_input"
  | "decode_failed"
  | "encode_failed"
  | "too_large_output"
  | "canvas_unavailable";

export class CoverImageError extends Error {
  constructor(public readonly reason: CoverImageErrorReason) {
    super(reason);
    this.name = "CoverImageError";
  }
}

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface CoverOutputSize {
  width: number;
  height: number;
}

export function coverCropRect(width: number, height: number): CoverCropRect {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new CoverImageError("decode_failed");
  }
  const sourceAspect = width / height;
  let sw: number;
  let sh: number;
  if (sourceAspect > COVER_ASPECT_RATIO) {
    sh = height;
    sw = height * COVER_ASPECT_RATIO;
  } else {
    sw = width;
    sh = width / COVER_ASPECT_RATIO;
  }
  const sx = (width - sw) / 2;
  const sy = (height - sh) / 2;
  return { sx, sy, sw, sh };
}

export function coverOutputSize(width: number, height: number): CoverOutputSize {
  const crop = coverCropRect(width, height);
  const targetWidth = Math.min(COVER_MAX_WIDTH, Math.round(crop.sw));
  const targetHeight = Math.round(targetWidth * 9 / 16);
  return { width: targetWidth, height: targetHeight };
}

async function decodeCover(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // fall through to <img> fallback
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new CoverImageError("decode_failed");
  }
}

async function canvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (blob && blob.type === "image/webp") {
            resolve(blob);
          } else {
            reject(new CoverImageError("encode_failed"));
          }
        },
        "image/webp",
        quality,
      );
    } catch {
      reject(new CoverImageError("encode_failed"));
    }
  });
}

export async function processCoverImage(file: File): Promise<Blob> {
  if (!ALLOWED_COVER_TYPES.has(file.type)) {
    throw new CoverImageError("wrong_type");
  }
  if (file.size > COVER_MAX_INPUT_BYTES) {
    throw new CoverImageError("too_large_input");
  }
  if (typeof document === "undefined") {
    throw new CoverImageError("canvas_unavailable");
  }

  const decoded = await decodeCover(file);
  try {
    if (!decoded.width || !decoded.height) {
      throw new CoverImageError("decode_failed");
    }
    const crop = coverCropRect(decoded.width, decoded.height);
    const size = coverOutputSize(decoded.width, decoded.height);

    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new CoverImageError("canvas_unavailable");
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      decoded.source,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      size.width,
      size.height,
    );

    const qualities = [0.85, 0.75, 0.65];
    for (const q of qualities) {
      const blob = await canvasToWebp(canvas, q);
      if (blob.size <= COVER_MAX_BYTES) {
        return blob;
      }
    }
    throw new CoverImageError("too_large_output");
  } finally {
    decoded.close();
  }
}