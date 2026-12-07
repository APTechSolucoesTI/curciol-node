import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  new URL("../src/styles/tokens.css", import.meta.url),
  "utf8",
);

function palette(selector: ":root" | ".dark") {
  const section = css.split(selector + " {")[1].split("}")[0];
  return Object.fromEntries(
    [...section.matchAll(/--([\w-]+):\s*(#[\dA-Fa-f]{6});/g)].map(
      ([, name, color]) => [name, color],
    ),
  );
}

function luminance(color: string) {
  const channels = color
    .slice(1)
    .match(/../g)!
    .map((value) => {
      const sRGB = Number.parseInt(value, 16) / 255;
      return sRGB <= 0.04045 ? sRGB / 12.92 : ((sRGB + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

const pairs = [
  ["background", "foreground"],
  ["card", "card-foreground"],
  ["popover", "popover-foreground"],
  ["background", "muted-foreground"],
  ["muted", "foreground"],
  ["muted", "primary-action-hover"],
  ["sidebar", "sidebar-foreground"],
  ["primary-action", "primary-foreground"],
  ["primary-action-hover", "primary-foreground"],
  ...["success", "warning", "destructive", "info", "progress"].map((type) => [
    `${type}-surface`,
    `${type}-foreground`,
  ]),
];

describe.each([":root", ".dark"] as const)(
  "contraste WCAG no tema %s",
  (selector) => {
    it.each(pairs)("%s com %s atinge 4,5:1", (background, foreground) => {
      const tokens = palette(selector);
      const [dark, light] = [
        luminance(tokens[background]),
        luminance(tokens[foreground]),
      ].sort((a, b) => a - b);
      expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(4.5);
    });
  },
);
