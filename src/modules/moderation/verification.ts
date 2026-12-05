import { z } from "zod";
import { messages } from "@/lib/messages/en";

export const verificationTargetSchema = z.enum(["profile", "page"]);
export type VerificationTarget = z.infer<typeof verificationTargetSchema>;

export const setVerifiedSchema = z.object({
  targetType: verificationTargetSchema,
  targetId: z.string().uuid(),
  verified: z.boolean(),
<<<<<<< HEAD
  reason: z.string().trim().min(3, "Reason must be at least 3 characters").max(500),
=======
  reason: z.string().trim().min(3).max(500),
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  handle: z.string().trim().min(1).max(60).optional(),
});
export type SetVerifiedInput = z.infer<typeof setVerifiedSchema>;

export const unpublishEventSchema = z.object({
  eventId: z.string().uuid(),
<<<<<<< HEAD
  reason: z.string().trim().min(3, "Reason must be at least 3 characters").max(1000),
=======
  reason: z.string().trim().min(3).max(1000),
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  abuse: z.boolean().optional().default(false),
  slug: z.string().trim().min(1).max(140).optional(),
});
export type UnpublishEventInput = z.infer<typeof unpublishEventSchema>;

export const unpublishAllSchema = z.object({
  targetType: verificationTargetSchema,
  targetId: z.string().uuid(),
<<<<<<< HEAD
  reason: z.string().trim().min(3, "Reason must be at least 3 characters").max(1000),
=======
  reason: z.string().trim().min(3).max(1000),
>>>>>>> f6494409b55491995e52f87840183f70b408f070
});
export type UnpublishAllInput = z.infer<typeof unpublishAllSchema>;

export type VerificationMessageTemplate = {
  subject: string;
  body: string;
  checklist: readonly string[];
};

/**
 * FR-VER-8: Verification email/message template asks verified account holders and page owners
 * to turn on 2-step verification on their Google or LinkedIn account.
 */
export function buildVerificationMessage(params: {
  targetType: VerificationTarget;
  displayName: string;
  verified: boolean;
}): VerificationMessageTemplate {
<<<<<<< HEAD
  const name = params.displayName.trim() || (params.targetType === "page" ? "your page" : "your account");

  if (!params.verified) {
    return {
      subject: `Techhub verification removed for ${name}`,
      body: `Verification status has been removed for ${name}. New events and edits will go through normal admin review.`,
=======
  const defaultLabel =
    params.targetType === "page"
      ? messages.verification.defaultPageLabel
      : messages.verification.defaultAccountLabel;
  const name = params.displayName.trim() || defaultLabel;

  if (!params.verified) {
    return {
      subject: `${messages.verification.emailRemovedSubjectPrefix} ${name}`,
      body: `${name}: ${messages.verification.emailRemovedBodySuffix}`,
>>>>>>> f6494409b55491995e52f87840183f70b408f070
      checklist: messages.verification.checklist,
    };
  }

  return {
<<<<<<< HEAD
    subject: `Techhub verification approved for ${name}`,
    body: [
      `${name} is now verified on Techhub.`,
=======
    subject: `${messages.verification.emailApprovedSubjectPrefix} ${name}`,
    body: [
      `${name} ${messages.verification.emailApprovedBodySuffix}`,
>>>>>>> f6494409b55491995e52f87840183f70b408f070
      messages.verification.twoStepPromptBody,
    ].join("\n\n"),
    checklist: messages.verification.checklist,
  };
}
