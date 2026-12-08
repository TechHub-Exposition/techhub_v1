import { afterEach, describe, expect, it, vi } from "vitest";
import {
  coverCropRect,
  coverOutputSize,
  COVER_MAX_WIDTH,
  COVER_ASPECT_RATIO,
  CoverImageError,
  processCoverImage,
} from "./cover-image";

const mockWasmEncode = vi.fn(async () => new Uint8Array([0x52, 0x49, 0x46, 0x46]).buffer);

vi.mock("@jsquash/webp/encode", () => ({
  default: mockWasmEncode,
}));

describe("coverCropRect", () => {
  it("crops 4:3 to 16:9 center", () => {
    const r = coverCropRect(4000, 3000);
    expect(r.sw).toBe(4000);
    expect(r.sh).toBeCloseTo(2250);
    expect(r.sx).toBe(0);
    expect(r.sy).toBeCloseTo(375);
  });

  it("crops 3:4 (portrait) to 16:9 center", () => {
    const r = coverCropRect(3000, 4000);
    expect(r.sw).toBe(3000);
    expect(r.sh).toBeCloseTo(1687.5);
    expect(r.sx).toBe(0);
    expect(r.sy).toBeCloseTo(1156.25);
  });

  it("returns full image when already 16:9", () => {
    const r = coverCropRect(1920, 1080);
    expect(r.sx).toBe(0);
    expect(r.sy).toBe(0);
    expect(r.sw).toBe(1920);
    expect(r.sh).toBe(1080);
  });

  it("returns full image when 16:9 landscape (1280x720)", () => {
    const r = coverCropRect(1280, 720);
    expect(r.sx).toBe(0);
    expect(r.sy).toBe(0);
    expect(r.sw).toBe(1280);
    expect(r.sh).toBe(720);
  });

  it("throws on non-positive dimensions", () => {
    expect(() => coverCropRect(0, 100)).toThrow(CoverImageError);
    expect(() => coverCropRect(-1, 100)).toThrow(CoverImageError);
    expect(() => coverCropRect(100, 0)).toThrow(CoverImageError);
    expect(() => coverCropRect(100, -1)).toThrow(CoverImageError);
    expect(() => coverCropRect(NaN, 100)).toThrow(CoverImageError);
  });
});

describe("coverOutputSize", () => {
  it("downscales to max 1280 wide preserving 16:9", () => {
    const s = coverOutputSize(4000, 3000);
    expect(s.width).toBe(COVER_MAX_WIDTH);
    expect(s.height).toBe(720);
  });

  it("does not upscale smaller 16:9 images", () => {
    const s = coverOutputSize(800, 450);
    expect(s.width).toBe(800);
    expect(s.height).toBe(450);
  });

  it("does not upscale smaller non-16:9 images after crop", () => {
    const s = coverOutputSize(100, 100);
    expect(s.width).toBe(100);
    expect(s.height).toBe(56);
  });

  it("exact 1280x720 stays 1280x720", () => {
    const s = coverOutputSize(1280, 720);
    expect(s.width).toBe(1280);
    expect(s.height).toBe(720);
  });

  it("large 16:9 image downscales to 1280x720", () => {
    const s = coverOutputSize(3840, 2160);
    expect(s.width).toBe(1280);
    expect(s.height).toBe(720);
  });
});

describe("constants", () => {
  it("COVER_MAX_WIDTH is 1280", () => {
    expect(COVER_MAX_WIDTH).toBe(1280);
  });
  it("COVER_ASPECT_RATIO is 16/9", () => {
    expect(COVER_ASPECT_RATIO).toBeCloseTo(16 / 9);
  });
});

describe("processCoverImage WebP fallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("falls back to WASM WebP encoder when canvas.toBlob returns image/png (Safari behavior)", async () => {
    const fakeImageData = { data: new Uint8ClampedArray(4), width: 100, height: 56 } as ImageData;
    const fakeCtx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: "low",
      drawImage: vi.fn(),
      getImageData: vi.fn(() => fakeImageData),
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => fakeCtx),
      toBlob: vi.fn((cb: (b: Blob | null) => void) => {
        // Simulate Safari silently returning PNG for image/webp
        cb(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }));
      }),
    };

    vi.stubGlobal("document", {
      createElement: vi.fn(() => fakeCanvas),
    });
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 100, height: 100, close: vi.fn() })),
    );

    const input = new File([new Uint8Array([1, 2, 3])], "photo.jpg", { type: "image/jpeg" });
    const output = await processCoverImage(input);

    expect(output.type).toBe("image/webp");
    expect(fakeCtx.getImageData).toHaveBeenCalledWith(0, 0, 100, 56);
    expect(mockWasmEncode).toHaveBeenCalledWith(fakeImageData, { quality: 85 });
  });
});
