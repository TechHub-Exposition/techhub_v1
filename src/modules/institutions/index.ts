/**
 * institutions: institutions (universities, institutes) and the 'From your institution' feed section (T1.5).
 * Public API of the module. Other modules and src/app import ONLY from "@/modules/institutions".
 */
export {
  addInstitutionAction,
  listInstitutionRequests,
  listInstitutions,
  mergeInstitutionAction,
  requestInstitutionAction,
  resolveInstitutionRequestAction,
  updateInstitutionAction,
  type ActionResult,
  type Institution,
  type InstitutionFormState,
  type InstitutionRequest,
} from "./actions";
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
