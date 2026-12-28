import { describe, expect, it } from "vitest";
import { describeTarget } from "./describe-target.ts";

describe("US-BES-12 describeTarget: the database an operator command names", () => {
  it("US-BES-12: Given a database URL, then it names host and database but never the user or the password", () => {
    expect(describeTarget("postgres://u:p@h:5/d")).toEqual({ target: "h:5/d", database: "d" });
  });

  it("US-BES-12: Given an encoded database name, then it is shown decoded", () => {
    expect(describeTarget("postgres://u:p@h/plants%20test").database).toBe("plants test");
  });

  it("US-BES-12: Given a value that is no URL, then it throws, so the command can refuse", () => {
    expect(() => describeTarget("no url")).toThrow();
  });
});
