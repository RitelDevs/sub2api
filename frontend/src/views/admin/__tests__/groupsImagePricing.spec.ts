import { describe, expect, it } from "vitest";

import { previewTiers, readMedia, writeMedia } from "@/features/admin-groups/mediaPricing";
import {
  defaultAllowImageGenerationForPlatform,
  getImagePricePlaceholder,
  imagePricingPlatforms,
  supportsImagePricingPlatform,
  supportsVideoPricingPlatform,
} from "../groupsImagePricing";

describe("groups image pricing platform support", () => {
  it.each(["grok", "composite"])("includes %s image groups", (platform) => {
    expect(supportsImagePricingPlatform(platform)).toBe(true);
    expect(imagePricingPlatforms.has(platform)).toBe(true);
  });

  it("enables video pricing controls for Grok only", () => {
    expect(supportsVideoPricingPlatform("grok")).toBe(true);
    expect(supportsVideoPricingPlatform("openai")).toBe(false);
  });

  it("keeps non-media group platforms out of the image pricing controls", () => {
    expect(supportsImagePricingPlatform("anthropic")).toBe(false);
  });

  it("defaults image generation on for Grok and Gemini-family groups only", () => {
    expect(defaultAllowImageGenerationForPlatform("grok")).toBe(true);
    expect(defaultAllowImageGenerationForPlatform("gemini")).toBe(true);
    expect(defaultAllowImageGenerationForPlatform("antigravity")).toBe(true);
    expect(defaultAllowImageGenerationForPlatform("composite")).toBe(false);
    expect(defaultAllowImageGenerationForPlatform("openai")).toBe(false);
  });
});

describe("optional 8K image pricing", () => {
  it.each(["openai", "gemini", "grok", "antigravity", "composite"] as const)("leaves 8K unpriced on %s until configured", platform => {
    const media = readMedia();
    expect(getImagePricePlaceholder(platform, "image_price_8k")).toBe("");
    expect(previewTiers(media, platform, 2, "image").map(tier => tier.label)).toEqual(["1K", "2K", "4K"]);
    expect(writeMedia(media, platform, false).image_price_8k).toBeNull();
    media.prices.image_price_8k = 0;
    expect(previewTiers(media, platform, 2, "image").at(-1)).toMatchObject({ label: "8K", preview: "$0" });
    expect(writeMedia(media, platform, true).image_price_8k).toBe(0);
  });

  it("uses the image multiplier when independent and clears the override on edit", () => {
    const media = readMedia();
    media.prices.image_price_8k = "0.45";
    const price = () => previewTiers(media, "gemini", 2, "image").find(tier => tier.label === "8K");
    expect(price()?.preview).toBe("$0.9");
    media.image_rate_independent = true;
    media.image_rate_multiplier = 0.5;
    expect(price()?.preview).toBe("$0.225");
    expect(writeMedia(media, "gemini", false).image_price_8k).toBe(0.45);
    media.prices.image_price_8k = "";
    expect(price()).toBeUndefined();
    expect(writeMedia(media, "gemini", true).image_price_8k).toBe(-1);
  });
});
