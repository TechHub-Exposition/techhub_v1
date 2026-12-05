import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { safeNextPath } from "@/lib/safe-next";
import { getCurrentUser, getMyProfile, getProfileOptions, onboardingPath, OnboardingForm } from "@/modules/identity";

export const metadata: Metadata = { title: messages.onboarding.title, robots: { index: false } };

// FR-PRO-3. Dynamic (reads the session). Shown once: an onboarded user goes straight on to `next`.
export default async function OnboardingPage({ searchParams }: PageProps<"/me/onboarding">) {
  const params = await searchParams;
  const raw = safeNextPath(typeof params.next === "string" ? params.next : "/");
  const next = raw.startsWith("/me/onboarding") ? "/" : raw;

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(onboardingPath(next))}`);
  const [profile, options] = await Promise.all([getMyProfile(user.id), getProfileOptions()]);
  if (!profile) redirect("/");
  if (profile.onboarded) redirect(next);

  return (
    <div className="card mx-auto flex max-w-xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">{messages.onboarding.title}</h1>
        <p className="mt-1 text-sm text-fg-muted">{messages.onboarding.intro}</p>
      </div>
      <OnboardingForm profile={profile} topics={options.topics} cities={options.cities} next={next} />
    </div>
  );
}
