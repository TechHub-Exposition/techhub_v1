import { describe, expect, it } from "vitest";
import { messages } from "@/lib/messages/en";
import { mapOrganiserError, organiserRequestSchema } from "./organiser-schema";

const e = messages.organiser.errors;

describe("organiserRequestSchema (FR-ORG-1)", () => {
  it("trims fields and turns an empty link into null", () => {
    const r = organiserRequestSchema.parse({ orgName: "  IEEE SB  ", orgRole: " Chair ", link: " " });
    expect(r).toEqual({ orgName: "IEEE SB", orgRole: "Chair", link: null });
  });

  it("mirrors the DB length checks", () => {
    expect(organiserRequestSchema.safeParse({ orgName: "x", orgRole: "Chair", link: "" }).error?.issues[0]?.message).toBe(e.orgNameLength);
    expect(organiserRequestSchema.safeParse({ orgName: "IEEE", orgRole: "c".repeat(81), link: "" }).error?.issues[0]?.message).toBe(e.orgRoleLength);
  });

  it("accepts only https links", () => {
    expect(organiserRequestSchema.safeParse({ orgName: "IEEE", orgRole: "Chair", link: "http://ieee.lk" }).success).toBe(false);
    expect(organiserRequestSchema.safeParse({ orgName: "IEEE", orgRole: "Chair", link: "javascript:alert(1)" }).success).toBe(false);
    expect(organiserRequestSchema.parse({ orgName: "IEEE", orgRole: "Chair", link: "https://ieee.lk" }).link).toBe("https://ieee.lk");
  });
});

describe("mapOrganiserError", () => {
  it("maps RPC errors to messages", () => {
    expect(mapOrganiserError("request_open")).toBe(e.requestOpen);
    expect(mapOrganiserError("already_organiser")).toBe(e.alreadyOrganiser);
    expect(mapOrganiserError("rate_limited")).toBe(e.rateLimited);
    expect(mapOrganiserError("weird")).toBe(messages.errors.generic);
  });
});
