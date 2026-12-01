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
} as const;
