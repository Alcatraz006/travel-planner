/** UI-only demo state. Never an API credential, never accesses draft storage. */
export type AuthPreviewState = "signed-out" | "awaiting-otp" | "demo-signed-in";
export const DEMO_CODE = "123456";
export function nextAuthPreview(state: AuthPreviewState, event: "request"|"verify"|"logout", code = ""): AuthPreviewState {
  if (event === "logout") return "signed-out";
  if (event === "request" && state === "signed-out") return "awaiting-otp";
  if (event === "verify" && state === "awaiting-otp" && code === DEMO_CODE) return "demo-signed-in";
  return state;
}
