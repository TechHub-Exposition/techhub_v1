/**
 * identity: login (Google, LinkedIn), session, profiles, handles, roles lookup.
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/identity".
 */
export { signInWithProvider, signOut } from "./actions";
export { getCurrentUser, getMyHandle, isCurrentUserAdmin, type CurrentUser } from "./session";
export { LoginForm } from "./login-form";
export { LoginFromQuery } from "./login-from-query";
export { AuthStatus } from "./auth-status";
export { ProfileOwnerActions } from "./profile-owner-actions";
export { AuthProvider, useAuth, LoginRequiredLink, type ClientUser, type LoginSheetRequest } from "./login-sheet";
export { Avatar } from "./avatar";
export { getPublicProfile, type PublicProfile } from "./profile";
export { normalizeHandle, formatJoinedMonth, initialsOf, HANDLE_RE } from "./profile-format";
export { getMyProfile, getProfileOptions, onboardingPath, postLoginPath, type MyProfile } from "./my-profile";
export { ProfileEditor } from "./profile-editor";
export { OnboardingForm } from "./onboarding-form";
export { usePendingAction } from "./login-sheet";
export type { PendingAction, PendingReplay } from "./pending-action";
export { DeleteAccountForm } from "./delete-account-form";

// FR-ORG-1..5: organiser accounts.
export {
  getMyOrganiserRequest,
  getPublishingRights,
  listOpenOrganiserRequests,
  listOrganisers,
  type MyOrganiserRequest,
  type OrganiserRequestRow,
  type OrganiserRow,
  type PublishingRights,
} from "./organiser";
export { OrganiserRequestForm } from "./organiser-request-form";
export { OrganisersAdmin } from "./organisers-admin";
export { PublishingNotice } from "./publishing-notice";
export { organiserRequestSchema, mapOrganiserError } from "./organiser-schema";
