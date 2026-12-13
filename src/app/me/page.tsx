import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { SubmitBackground } from "../submit/submit-background";
import "../submit/submit-background.css";
import {
  getCurrentUser,
  getMyProfile,
  getProfileOptions,
  isCurrentUserAdmin,
  onboardingPath,
  ProfileEditor,
  signOut,
} from "@/modules/identity";

export const metadata: Metadata = { title: messages.me.title, robots: { index: false } };

// FR-PRO-4. Reads the session, so it is dynamic and never cached (SEC-14).
export default async function MePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me");
  const [profile, options] = await Promise.all([getMyProfile(user.id), getProfileOptions()]);
  if (!profile) redirect("/login?next=/me");
  // The age confirmation is collected once, at onboarding (NFR-PRIV-6).
  if (!profile.onboarded) redirect(onboardingPath("/me"));
  const isAdmin = await isCurrentUserAdmin();

  return (
    <>
    <SubmitBackground />
    <div className="submit-page submit-content flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-fg" data-testid="me-name">
          {messages.profileForm.editTitle}
        </h1>
        <nav className="profile-actions flex flex-wrap gap-2">
          <Link href="/me/submissions" className="btn-secondary">
            {messages.me.mySubmissions}
          </Link>
          <Link href="/me/pages" className="btn-secondary">
            {messages.me.myPages}
          </Link>
          <Link href="/me/organiser" className="btn-secondary">
            {messages.me.organiser}
          </Link>
          <Link href={`/u/${profile.handle}`} className="btn-secondary">
            {messages.me.viewProfile}
          </Link>
          {isAdmin && (
            <Link href="/admin" className="btn-secondary" data-testid="admin-link">
              {messages.admin.navTitle}
            </Link>
          )}
        </nav>
      </div>
      <ProfileEditor profile={profile} options={options} />
      <form action={signOut}>
        <button type="submit" className="btn-primary">
          {messages.auth.signOut}
        </button>
      </form>
      {/* FR-LEGAL-3 */}
      <section className="card flex flex-col items-start gap-3 border-danger/40">
        <h2 className="eyebrow text-danger">{messages.me.dangerZone}</h2>
        <p className="text-sm text-fg-muted">{messages.me.dangerZoneBody}</p>
        <Link href="/me/delete" className="btn-secondary" data-testid="delete-account-link">
          {messages.me.deleteAccount}
        </Link>
      </section>
    </div>
    </>
  );
}
