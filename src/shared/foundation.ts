/** WP-02.01 only: no live provider logic or credentials. */
export function getFoundationProvider(value?: string): "mock" {
  if (value !== undefined && value !== "" && value !== "mock") {
    throw new Error("WP-02.01 hanya mendukung provider mock.");
  }
  return "mock";
}
