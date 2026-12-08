import { describe, expect, it } from "vitest";
import {
  coverCropRect,
  coverOutputSize,
  COVER_MAX_WIDTH,
  COVER_ASPECT_RATIO,
  CoverImageError,
} from "./cover-image";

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