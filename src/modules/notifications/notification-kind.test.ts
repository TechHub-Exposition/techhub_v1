import { describe, expect, it } from "vitest";
import { isTargetGone, notificationSentence } from "./notification-kind";

describe("notificationSentence", () => {
  it("falls back to the generic line for a kind this build doesn't recognize, not an error", () => {
    // The CHECK constraint on public.notifications.kind means every kind ever actually stored is
    // one this code already knows about; this only guards a future migration adding a new kind
    // before the matching messages.notificationsPage.kindText entry lands.
    expect(notificationSentence("some.future.kind", {}, 1)).toBe("Something happened with one of your submissions.");
  });

  it("pluralizes a coalesced comment reply once more than one has come in", () => {
    expect(notificationSentence("comment.reply", { name: "Asha" }, 1)).toBe("Asha replied to your comment.");
    expect(notificationSentence("comment.reply", { name: "Asha" }, 5)).toBe("Asha and 4 others replied to your comment.");
    expect(notificationSentence("comment.reply", { name: "Asha" }, 2)).toBe("Asha and 1 other replied to your comment.");
  });
});

describe("isTargetGone", () => {
  it("is true only when the kind's expected id column is null", () => {
    expect(isTargetGone("event.approved", null, null)).toBe(true);
    expect(isTargetGone("event.approved", "11111111-0000-4000-8000-000000000000", null)).toBe(false);
    expect(isTargetGone("page.approved", null, "11111111-0000-4000-8000-000000000000")).toBe(false);
    expect(isTargetGone("profile.verified", null, null)).toBe(false);
    expect(isTargetGone("transfer.started", null, null)).toBe(true);
    expect(isTargetGone("transfer.started", "11111111-0000-4000-8000-000000000000", null)).toBe(false);
  });
});
