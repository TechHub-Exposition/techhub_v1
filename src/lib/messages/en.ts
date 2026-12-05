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
    emailApprovedSubjectPrefix: "Techhub verification approved for",
    emailApprovedBodySuffix: "is now verified on Techhub.",
    emailRemovedSubjectPrefix: "Techhub verification removed for",
    emailRemovedBodySuffix:
      "Verification status has been removed. New events and edits will go through normal admin review.",
    defaultAccountLabel: "your account",
    defaultPageLabel: "your page",
    reconfirmNotice:
      "Verification was cleared after an ownership transfer and requires admin re-confirmation.",
    autoApproved: "Published immediately (trusted)",
    pendingReview: "Pending admin review",
  },
  errors: {
    authRequired: "Authentication required.",
    invalidInput: "Invalid input.",
    notApproved: "This event is not currently approved.",
    forbidden: "You do not have permission to perform this action.",
    notFound: "The requested record was not found.",
    generic: "Something went wrong. Please try again.",
  },
} as const;
