"use client";
import { useState, type ChangeEvent } from "react";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { processCoverImage, CoverImageError, type CoverImageErrorReason } from "./cover-image";
import { coverUrlFor } from "./event-cover";

const f = messages.submit;

function coverErrorMessage(reason: CoverImageErrorReason): string {
  switch (reason) {
    case "wrong_type":
      return f.coverWrongType;
    case "too_large_input":
      return f.coverTooLarge;
    // too_large_output (still > 2 MiB at q=0.65) falls through to coverProcessFailed
    // because coverTooLarge refers to the 20 MB input limit.
    default:
      return f.coverProcessFailed;
  }
}

/**
 * FR-SUB-6: cover picker shared by the submit and edit forms. Crops and converts in the browser,
 * uploads to `event-covers/<uid>/<uuid>.webp` as the signed-in user (Storage RLS: own folder only),
 * and reports the stored `cover_path`. Removing only clears the field; the weekly cleanup deletes
 * covers no event references (NFR-COST-3).
 */
export function CoverField({
  userId,
  value,
  onChange,
  onUploadingChange,
}: {
  userId: string;
  value: string;
  onChange: (coverPath: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewUrl = value ? coverUrlFor(publicEnv().NEXT_PUBLIC_SUPABASE_URL, value) : null;

  function setBusy(busy: boolean) {
    setUploading(busy);
    onUploadingChange?.(busy);
  }

  async function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const processed = await processCoverImage(file);
      const path = `${userId}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await createBrowserSupabase()
        .storage.from("event-covers")
        .upload(path, processed, { contentType: "image/webp" });
      if (uploadError) {
        setError(f.coverUploadFailed);
        return;
      }
      onChange(`event-covers/${path}`);
    } catch (err) {
      setError(err instanceof CoverImageError ? coverErrorMessage(err.reason) : f.coverUploadFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {value ? (
        <div className="flex flex-wrap items-center gap-3">
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized; a plain preview
            <img src={previewUrl} alt="" width={160} height={90} className="h-[90px] w-[160px] rounded-md object-cover" />
          )}
          <p className="text-sm text-success">{f.coverUploaded}</p>
          <button type="button" className="nav-link !px-0" onClick={() => onChange("")}>
            {f.coverRemove}
          </button>
        </div>
      ) : (
        <input
          id="cover"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="input"
          onChange={handleChange}
          disabled={uploading}
        />
      )}
      {uploading && <p className="text-xs text-fg-muted">{f.coverUploading}</p>}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </>
  );
}
