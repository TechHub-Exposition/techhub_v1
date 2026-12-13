/**
 * FR-SUB-6: cover images are cropped/resized/re-encoded in the browser before upload.
 * Canvas re-encoding also drops EXIF metadata (including GPS), which is the point.
 */

export const COVER_MAX_WIDTH = 1280;
export const COVER_ASPECT_RATIO = 16 / 9;
export const SQUARE_IMAGE_MAX_WIDTH = 512;
export const SQUARE_ASPECT_RATIO = 1;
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

export function cropRectForAspect(width: number, height: number, aspectRatio: number): CoverCropRect {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new CoverImageError("decode_failed");
  }
  const sourceAspect = width / height;
  let sw: number;
  let sh: number;
  if (sourceAspect > aspectRatio) {
    sh = height;
    sw = height * aspectRatio;
  } else {
    sw = width;
    sh = width / aspectRatio;
  }
  const sx = (width - sw) / 2;
  const sy = (height - sh) / 2;
  return { sx, sy, sw, sh };
}

export function outputSizeForAspect(
  width: number,
  height: number,
  aspectRatio: number,
  maxWidth: number,
): CoverOutputSize {
  const crop = cropRectForAspect(width, height, aspectRatio);
  const targetWidth = Math.min(maxWidth, Math.round(crop.sw));
  const targetHeight = Math.round(targetWidth / aspectRatio);
  return { width: targetWidth, height: targetHeight };
}

export function coverCropRect(width: number, height: number): CoverCropRect {
  return cropRectForAspect(width, height, COVER_ASPECT_RATIO);
}

export function coverOutputSize(width: number, height: number): CoverOutputSize {
  return outputSizeForAspect(width, height, COVER_ASPECT_RATIO, COVER_MAX_WIDTH);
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

let webpEncodePromise: Promise<typeof import("@jsquash/webp/encode").default> | null = null;

function getWasmWebpEncoder() {
  if (!webpEncodePromise) {
    webpEncodePromise = import("@jsquash/webp/encode").then((mod) => mod.default);
  }
  return webpEncodePromise;
}

async function nativeCanvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (blob && blob.type === "image/webp") {
            resolve(blob);
          } else {
            resolve(null);
          }
        },
        "image/webp",
        quality,
      );
    } catch {
      resolve(null);
    }
  });
}

async function wasmCanvasToWebp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  quality: number,
): Promise<Blob> {
  try {
    const encode = await getWasmWebpEncoder();
    const imageData = ctx.getImageData(0, 0, width, height);
    const encoded = await encode(imageData, { quality: Math.round(quality * 100) });
    return new Blob([encoded], { type: "image/webp" });
  } catch {
    webpEncodePromise = null;
    throw new CoverImageError("encode_failed");
  }
}

async function canvasToWebp(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  quality: number,
): Promise<Blob> {
  const nativeBlob = await nativeCanvasToWebp(canvas, quality);
  if (nativeBlob) {
    return nativeBlob;
  }
  // Safari (macOS and iOS) does not encode WebP in canvas.toBlob and returns image/png;
  // lazy-load the WASM WebP encoder only when native encoding is unavailable.
  return wasmCanvasToWebp(ctx, canvas.width, canvas.height, quality);
}

async function processImage(
  file: File,
  { aspectRatio, maxWidth }: { aspectRatio: number; maxWidth: number },
): Promise<Blob> {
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
    const crop = cropRectForAspect(decoded.width, decoded.height, aspectRatio);
    const size = outputSizeForAspect(decoded.width, decoded.height, aspectRatio, maxWidth);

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
      const blob = await canvasToWebp(canvas, ctx, q);
      if (blob.size <= COVER_MAX_BYTES) {
        return blob;
      }
    }
    throw new CoverImageError("too_large_output");
  } finally {
    decoded.close();
  }
}

export async function processCoverImage(file: File): Promise<Blob> {
  return processImage(file, { aspectRatio: COVER_ASPECT_RATIO, maxWidth: COVER_MAX_WIDTH });
}

/** FR-TYPE-2 / FR-TYPE-4: 1:1 WebP (max 512px) for People photos and Organisation logos. */
export async function processSquareImage(file: File): Promise<Blob> {
  return processImage(file, { aspectRatio: SQUARE_ASPECT_RATIO, maxWidth: SQUARE_IMAGE_MAX_WIDTH });
}
