import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, test } from "./fixtures";

/**
 * FR-SUB-6: acceptance test verifying processCoverImage strips EXIF (including GPS)
 * and outputs a valid RIFF....WEBP without an EXIF chunk in Chromium.
 */
test.describe("cover-image browser processing", () => {
  test("converts a JPEG with GPS EXIF into a WebP without an EXIF chunk", async ({ page }) => {
    const sourcePath = path.resolve(__dirname, "../src/modules/events/cover-image.ts");
    const source = fs.readFileSync(sourcePath, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    });

    await page.setContent("<!doctype html><html><body></body></html>");
    await page.addScriptTag({
      type: "module",
      content: `${outputText}\nwindow.__processCoverImage = processCoverImage;\n`,
    });
    await page.waitForFunction(
      () => typeof (window as unknown as { __processCoverImage?: unknown }).__processCoverImage === "function",
    );

    const output = await page.evaluate(async () => {
      // 1. Create a valid 320x180 JPEG in-browser.
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 180;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(0, 0, 320, 180);
      const baseJpegBlob = await new Promise<Blob>((resolve) =>
        canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9),
      );
      const baseBytes = new Uint8Array(await baseJpegBlob.arrayBuffer());

      // 2. Inject an APP1 EXIF + GPS IFD segment immediately after SOI (0xFF 0xD8).
      // Header: FF E1 <lenHi> <lenLo> "Exif\0\0" + minimal TIFF (II* + IFD0 pointing to GPS IFD)
      const exifPayload = new Uint8Array([
        0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
        0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // TIFF little-endian, IFD0 @ 8
        0x01, 0x00, // 1 IFD0 entry
        0x25, 0x88, // Tag 0x8825 (GPSInfoIFDPointer)
        0x04, 0x00, // LONG
        0x01, 0x00, 0x00, 0x00, // count = 1
        0x1a, 0x00, 0x00, 0x00, // offset = 26
        0x00, 0x00, 0x00, 0x00, // next IFD = 0
        0x01, 0x00, // 1 GPS IFD entry
        0x01, 0x00, // GPSLatitudeRef
        0x02, 0x00, // ASCII
        0x02, 0x00, 0x00, 0x00, // count = 2
        0x4e, 0x00, 0x00, 0x00, // "N\0"
        0x00, 0x00, 0x00, 0x00, // next IFD = 0
      ]);
      const segLen = exifPayload.length + 2;
      const app1 = new Uint8Array(4 + exifPayload.length);
      app1[0] = 0xff;
      app1[1] = 0xe1;
      app1[2] = (segLen >> 8) & 0xff;
      app1[3] = segLen & 0xff;
      app1.set(exifPayload, 4);

      const jpegWithExif = new Uint8Array(baseBytes.length + app1.length);
      jpegWithExif.set(baseBytes.slice(0, 2), 0); // FF D8
      jpegWithExif.set(app1, 2);
      jpegWithExif.set(baseBytes.slice(2), 2 + app1.length);

      const file = new File([jpegWithExif], "gps-photo.jpg", { type: "image/jpeg" });
      const processCoverImage = (
        window as unknown as {
          __processCoverImage: (f: File) => Promise<Blob>;
        }
      ).__processCoverImage;

      const webpBlob = await processCoverImage(file);
      const webpBytes = Array.from(new Uint8Array(await webpBlob.arrayBuffer()));
      return { type: webpBlob.type, bytes: webpBytes };
    });

    expect(output.type).toBe("image/webp");
    const bytes = Uint8Array.from(output.bytes);
    const ascii = (start: number, end: number) =>
      String.fromCharCode(...bytes.slice(start, end));

    expect(ascii(0, 4)).toBe("RIFF");
    expect(ascii(8, 12)).toBe("WEBP");

    // Verify no RIFF "EXIF" chunk or "Exif\0\0" marker appears in the WebP output.
    const raw = Buffer.from(bytes);
    expect(raw.includes(Buffer.from("EXIF"))).toBe(false);
    expect(raw.includes(Buffer.from("Exif\0\0"))).toBe(false);
  });
});
