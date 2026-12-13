/**
 * FR-PAGE-2: a page's logo is cropped to a square, resized and re-encoded to webp in the browser
 * before upload, the same way event covers are (src/modules/events/cover-image.ts) - duplicated
 * rather than shared because lib holds no domain logic and cover-image.ts is events-only.
 */

export const LOGO_MAX_WIDTH = 512;
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_MAX_INPUT_BYTES = 20 * 1024 * 1024;

const ALLOWED_LOGO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type LogoImageErrorReason =
  | "wrong_type"
  | "too_large_input"
  | "decode_failed"
  | "encode_failed"
  | "too_large_output"
  | "canvas_unavailable";

export class LogoImageError extends Error {
  constructor(public readonly reason: LogoImageErrorReason) {
    super(reason);
    this.name = "LogoImageError";
  }
}

interface SquareCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function squareCropRect(width: number, height: number): SquareCropRect {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new LogoImageError("decode_failed");
  }
  const side = Math.min(width, height);
  return { sx: (width - side) / 2, sy: (height - side) / 2, sw: side, sh: side };
}

async function decodeLogo(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // fall through to <img> fallback
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new LogoImageError("decode_failed");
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
      canvas.toBlob((blob) => resolve(blob && blob.type === "image/webp" ? blob : null), "image/webp", quality);
    } catch {
      resolve(null);
    }
  });
}

async function wasmCanvasToWebp(ctx: CanvasRenderingContext2D, width: number, height: number, quality: number): Promise<Blob> {
  try {
    const encode = await getWasmWebpEncoder();
    const imageData = ctx.getImageData(0, 0, width, height);
    const encoded = await encode(imageData, { quality: Math.round(quality * 100) });
    return new Blob([encoded], { type: "image/webp" });
  } catch {
    webpEncodePromise = null;
    throw new LogoImageError("encode_failed");
  }
}

async function canvasToWebp(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, quality: number): Promise<Blob> {
  const nativeBlob = await nativeCanvasToWebp(canvas, quality);
  if (nativeBlob) return nativeBlob;
  // Safari does not encode WebP in canvas.toBlob and returns image/png; lazy-load the WASM
  // encoder only when native encoding is unavailable.
  return wasmCanvasToWebp(ctx, canvas.width, canvas.height, quality);
}

export async function processLogoImage(file: File): Promise<Blob> {
  if (!ALLOWED_LOGO_TYPES.has(file.type)) {
    throw new LogoImageError("wrong_type");
  }
  if (file.size > LOGO_MAX_INPUT_BYTES) {
    throw new LogoImageError("too_large_input");
  }
  if (typeof document === "undefined") {
    throw new LogoImageError("canvas_unavailable");
  }

  const decoded = await decodeLogo(file);
  try {
    if (!decoded.width || !decoded.height) {
      throw new LogoImageError("decode_failed");
    }
    const crop = squareCropRect(decoded.width, decoded.height);
    const side = Math.min(LOGO_MAX_WIDTH, Math.round(crop.sw));

    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new LogoImageError("canvas_unavailable");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, side, side);

    const qualities = [0.85, 0.75, 0.65];
    for (const q of qualities) {
      const blob = await canvasToWebp(canvas, ctx, q);
      if (blob.size <= LOGO_MAX_BYTES) return blob;
    }
    throw new LogoImageError("too_large_output");
  } finally {
    decoded.close();
  }
}
