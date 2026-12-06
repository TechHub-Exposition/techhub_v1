import { describe, expect, it } from "vitest";
import { messages } from "@/lib/messages/en";
import { confirmationMatches, deleteAccountErrorMessage } from "./delete-account";

describe("confirmationMatches", () => {
  it("accepts the handle, ignoring case, spaces and a leading @", () => {
    expect(confirmationMatches("alice_1", "alice_1")).toBe(true);
    expect(confirmationMatches("  @Alice_1 ", "alice_1")).toBe(true);
  });

  it("rejects anything else", () => {
    expect(confirmationMatches("alice", "alice_1")).toBe(false);
    expect(confirmationMatches("", "alice_1")).toBe(false);
    expect(confirmationMatches("@", "alice_1")).toBe(false);
    expect(confirmationMatches(null, "alice_1")).toBe(false);
    expect(confirmationMatches(new File([], "x"), "alice_1")).toBe(false);
  });
});

describe("deleteAccountErrorMessage", () => {
  it("maps owns_page to the transfer-first message (FR-PAGE-4)", () => {
    expect(deleteAccountErrorMessage({ code: "P0001", message: "owns_page" })).toBe(messages.deleteAccount.ownsPage);
  });

  it("maps a missing session to authRequired", () => {
    expect(deleteAccountErrorMessage({ code: "42501", message: "forbidden" })).toBe(messages.errors.authRequired);
  });

  it("never shows raw database text", () => {
    expect(deleteAccountErrorMessage({ code: "23503", message: "violates foreign key" })).toBe(messages.errors.generic);
    expect(deleteAccountErrorMessage({ code: "P0001", message: "something_else" })).toBe(messages.errors.generic);
  });
});
