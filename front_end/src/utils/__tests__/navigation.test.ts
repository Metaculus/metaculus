import { withConfirmedEvent } from "../email_link_confirmation";
import { ensureRelativeRedirect } from "../navigation";

describe("ensureRelativeRedirect", () => {
  it("returns root for empty input", () => {
    expect(ensureRelativeRedirect("")).toBe("/");
  });

  it("passes through a normal relative path", () => {
    expect(ensureRelativeRedirect("/questions/123/")).toBe("/questions/123/");
  });

  it("preserves query string and fragment", () => {
    expect(ensureRelativeRedirect("/questions/123/?tab=x#comment-1")).toBe(
      "/questions/123/?tab=x#comment-1"
    );
  });

  it("rejects protocol-relative URLs", () => {
    expect(() => ensureRelativeRedirect("//evil.com")).toThrow();
  });

  it("rejects absolute URLs", () => {
    expect(() => ensureRelativeRedirect("https://evil.com")).toThrow();
  });

  it("rejects javascript: URLs", () => {
    expect(() => ensureRelativeRedirect("javascript:alert(1)")).toThrow();
  });

  // Regression: the browser's URL parser normalizes backslashes to forward
  // slashes and strips tab/newline, so these must be rejected instead of
  // sailing past the guards and resolving to an external origin.
  it.each([
    "/\\evil.com",
    "\\\\evil.com",
    "/\\/\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
  ])("rejects open-redirect bypass %j", (input) => {
    expect(() => ensureRelativeRedirect(input)).toThrow();
  });

  it.each([
    "/.//example.com/x",
    "/..//example.com/x",
    "/%2e//example.com/x",
    "/%2E%2e//example.com/x",
    "/questions/..//example.com/x",
    ".//example.com/x",
  ])("rejects the unnormalized path %j", (input) => {
    expect(() => ensureRelativeRedirect(input)).toThrow();
  });

  it.each([
    "/api/?a=1",
    "/api",
    "/api?a=1",
    "/api2/questions/",
    "/admin/",
    "/questions/../admin/",
    "/%61pi/",
  ])("rejects the backend path %j", (input) => {
    expect(() => ensureRelativeRedirect(input)).toThrow();
  });

  it.each([
    "/questions/123/?next=//example.com&q=100%",
    "/questions/123/api/",
    "/administration/",
    "/accounts/settings/bots/#create",
    "/questions/?search=caf\u00e9",
  ])("accepts %j", (input) => {
    const redirect = ensureRelativeRedirect(input);
    expect(redirect).toBe(input);

    const confirmed = withConfirmedEvent(redirect);
    expect(new URL(confirmed, window.location.origin).origin).toBe(
      window.location.origin
    );
    expect(confirmed).toContain("event=emailLinkConfirmed");
  });
});

describe("ensureRelativeRedirect with withConfirmedEvent", () => {
  it.each([
    "/.//example.com/x",
    "/..//example.com/x",
    "/%2e//example.com/x",
    "/questions/123/",
    "/questions//example.com/",
  ])("returns a path on this site for %j", (input) => {
    let destination = "/";
    try {
      destination = withConfirmedEvent(ensureRelativeRedirect(input));
    } catch {
      // Callers fall back to the home page
    }

    expect(new URL(destination, window.location.origin).origin).toBe(
      window.location.origin
    );
  });
});
