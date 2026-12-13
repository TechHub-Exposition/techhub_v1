"use client";
import { useState, type ChangeEvent } from "react";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { CoverImageError, processSquareImage } from "./cover-image";

const f = messages.submit;

type SquareImageFieldProps = {
  id: string;
  label: string;
  uploadLabel: string;
  removeLabel: string;
  userId?: string;
  value: string;
  onChange: (path: string) => void;
};

export function SquareImageField({
  id,
  label,
  uploadLabel,
  removeLabel,
  userId,
  value,
  onChange,
}: SquareImageFieldProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const supabase = createBrowserSupabase();
      const uid = userId ?? (await supabase.auth.getUser()).data.user?.id;
      if (!uid) {
        setError(f.coverUploadFailed);
        return;
      }
      const processed = await processSquareImage(file);
      const path = `${uid}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await supabase
        .storage.from("event-covers")
        .upload(path, processed, { contentType: "image/webp" });
      if (uploadError) {
        setError(f.coverUploadFailed);
        return;
      }
      onChange(`event-covers/${path}`);
    } catch (err) {
      if (err instanceof CoverImageError) {
        setError(
          err.reason === "wrong_type"
            ? f.coverWrongType
            : err.reason === "too_large_input"
              ? f.coverTooLarge
              : f.coverProcessFailed,
        );
      } else {
        setError(f.coverUploadFailed);
      }
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <input
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="text-sm text-fg-muted"
          disabled={uploading}
          onChange={handleFileChange}
        />
        {uploading && <span className="text-xs text-fg-muted">{f.coverUploading}</span>}
        {value && !uploading && (
          <button type="button" className="btn-secondary" onClick={() => onChange("")}>
            {removeLabel}
          </button>
        )}
      </div>
      {value && !uploading && <p className="text-xs text-success">{uploadLabel}</p>}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
