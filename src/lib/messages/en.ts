/** UI-4: every user-facing string lives here so i18n can be added later. */
export const messages = {
  brand: { name: "Techhub", parent: "by Exposition", tagline: "One place to discover every tech event in Sri Lanka." },
  auth: {
    continueWithGoogle: "Continue with Google",
    continueWithLinkedIn: "Continue with LinkedIn",
    signOut: "Sign out",
    signIn: "Log in",
    loginTitle: "Log in to Techhub",
    loginFailed: "Login failed. Please try again.",
    signedInAs: "Signed in as",
  },
  home: {
    upcoming: "Upcoming events",
    empty: "No events yet.",
    renderedAt: "Rendered at",
  },
  verification: {
    badgeLabel: "Verified",
    badgeTitle: "Verified by Techhub",
    checklistTitle: "Verification criteria",
    checklist: [
      "Known organiser",
      "Identity confirmed through an official channel",
      "Record of legitimate events",
      "Ask the holder to enable 2-step verification on their Google or LinkedIn account",
    ],
    twoStepPromptTitle: "Turn on 2-step verification",
    twoStepPromptBody:
      "You now have verified trusted-publishing access on Techhub. Please turn on 2-step verification on your Google or LinkedIn account to help keep your account and events secure.",
    reconfirmNotice:
      "Verification was cleared after an ownership transfer and requires admin re-confirmation.",
    autoApproved: "Published immediately (trusted)",
    pendingReview: "Pending admin review",
  },
} as const;
