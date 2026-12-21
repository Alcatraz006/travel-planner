import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import tokens from "../../docs/product/Travel-Planner-Design-Tokens-v0.1.json";

const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");
const relativeLuminance = (hex: string) => {
  const rgb = [1, 3, 5].map(index => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
};
const contrast = (a: string, b: string) => {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};

describe("approved design tokens", () => {
  it("keeps exact palette and touch target", () => {
    for (const [key, value] of Object.entries(tokens.color)) expect(css).toContain(`--color-${key}: ${value};`);
    expect(css).toContain(`--touch-min: ${tokens.touchTargetMinimumPx}px;`);
  });
  it("keeps font fallbacks, grid columns and breakpoints", () => {
    expect(css).toContain('--font-ui: "DM Sans", system-ui, sans-serif;');
    expect(css).toContain('--font-editorial: "Playfair Display", Georgia, serif;');
    for (const column of Object.values(tokens.layout.columns)) expect(css).toContain(`--grid-columns: ${column};`);
    for (const breakpoint of [tokens.breakpoints.tablet, tokens.breakpoints.desktop]) expect(css).toContain(`min-width: ${breakpoint}px`);
  });
  it("meets normal text contrast for core semantic pairs", () => {
    const c = tokens.color;
    for (const [a, b] of [[c.surface,c.primary], [c.surface,c["primary-hover"]], [c.ink,c.background], [c.muted,c.surface], [c.muted,c.background], [c.primary,c.selected], [c.success,c.surface], [c.warning,c.surface], [c.error,c.surface]]) expect(contrast(a,b)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c["control-border"], c.surface)).toBeGreaterThanOrEqual(3);
  });
});
