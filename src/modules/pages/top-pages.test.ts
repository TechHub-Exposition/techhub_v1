import { describe, expect, it } from "vitest";
import type { DirectoryPage } from "./queries";
import { topPages } from "./top-pages";

const page = (name: string, followers: number, verified = false): DirectoryPage => ({
  id: name, handle: name, name, type: "community", description: "", city: null, cityName: null, verified, followers, logoPath: null, bannerPath: null, upcoming: 0,
});

describe("topPages", () => {
  it("orders by followers, then verified, then name, and caps the list", () => {
    const top = topPages([page("b", 3), page("a", 3), page("c", 3, true), page("d", 9), page("e", 0)], 4);
    expect(top.map((p) => p.name)).toEqual(["d", "c", "a", "b"]);
  });
});
