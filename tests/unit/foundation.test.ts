import { describe, expect, it } from "vitest";
import { getFoundationProvider } from "../../src/shared/foundation";

describe("foundation provider guard", () => {
  it("defaults to mock without configuration", () => {
    expect(getFoundationProvider()).toBe("mock");
  });
  it("accepts mock and blank placeholder", () => {
    expect(getFoundationProvider("mock")).toBe("mock");
    expect(getFoundationProvider("")).toBe("mock");
  });
  it("refuses every live or unsupported provider", () => {
    expect(() => getFoundationProvider("google")).toThrow();
    expect(() => getFoundationProvider("unknown")).toThrow();
  });
});
