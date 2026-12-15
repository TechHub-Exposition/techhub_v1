import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";
import { messages } from "@/lib/messages/en";

export const verificationTargetSchema = z.enum(["profile", "page"]);
export type VerificationTarget = z.infer<typeof verificationTargetSchema>;

export const setVerifiedSchema = z.object({
  targetType: verificationTargetSchema,
  targetId: z.string().uuid(),
  verified: z.boolean(),
  reason: z.string().trim().min(3).max(500),
  handle: z.string().trim().min(1).max(60).optional(),
});
export type SetVerifiedInput = z.infer<typeof setVerifiedSchema>;

export const unpublishEventSchema = z.object({
  eventId: postgresId,
  reason: z.string().trim().min(3).max(1000),
  abuse: z.boolean().optional().default(false),
  slug: z.string().trim().min(1).max(140).optional(),
});
export type UnpublishEventInput = z.infer<typeof unpublishEventSchema>;

export const unpublishAllSchema = z.object({
  targetType: verificationTargetSchema,
  targetId: z.string().uuid(),
  reason: z.string().trim().min(3).max(1000),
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
  const defaultLabel =
    params.targetType === "page"
      ? messages.verification.defaultPageLabel
      : messages.verification.defaultAccountLabel;
  const name = params.displayName.trim() || defaultLabel;

  if (!params.verified) {
    return {
      subject: `${messages.verification.emailRemovedSubjectPrefix} ${name}`,
      body: `${name}: ${messages.verification.emailRemovedBodySuffix}`,
      checklist: messages.verification.checklist,
    };
  }

  return {
    subject: `${messages.verification.emailApprovedSubjectPrefix} ${name}`,
    body: [
      `${name} ${messages.verification.emailApprovedBodySuffix}`,
      messages.verification.twoStepPromptBody,
    ].join("\n\n"),
    checklist: messages.verification.checklist,
  };
}
