"use client";

import Link from "next/link";
import { messages } from "@/lib/messages/en";
import { useAuth } from "./login-sheet";

/** Owner controls hydrate on the client so the public profile stays cacheable. */
export function ProfileOwnerActions({ profileId, eventAction = false }: { profileId: string; eventAction?: boolean }) {
  const { user } = useAuth();
  if (!user || user.id !== profileId) return null;
  return eventAction ? (
    <Link href="/submit" className="profile-post-link">{messages.profile.submitEvent}</Link>
  ) : (
    <Link href="/me" className="btn-secondary profile-edit-link">{messages.profile.editProfile}</Link>
  );
}
