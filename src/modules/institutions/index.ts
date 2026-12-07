/**
 * institutions: institutions (universities, institutes) and the 'From your institution' feed section (T1.5).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/institutions".
 */
export {
  addInstitutionAction,
  institutionFeedAction,
  listInstitutionRequests,
  listInstitutions,
  markInstitutionSeenAction,
  mergeInstitutionAction,
  requestInstitutionAction,
  resolveInstitutionRequestAction,
  updateInstitutionAction,
  type ActionResult,
  type Institution,
  type InstitutionFeedEvent,
  type InstitutionFormState,
  type InstitutionRequest,
} from "./actions";
export { InstitutionsAdmin } from "./institutions-admin";
export { InstitutionBadge } from "./institution-badge";
export { InstitutionFeedSection } from "./institution-feed-section";
export {
  addInstitutionSchema,
  fieldErrorsOf,
  institutionRequestSchema,
  mapInstitutionError,
  mergeInstitutionSchema,
  resolveInstitutionRequestSchema,
  updateInstitutionSchema,
  type AddInstitutionInput,
  type FieldErrors,
  type InstitutionFormInput,
  type InstitutionKind,
  type InstitutionRequestInput,
  type MergeInstitutionInput,
  type ResolveInstitutionRequestInput,
  type UpdateInstitutionInput,
} from "./schema";
