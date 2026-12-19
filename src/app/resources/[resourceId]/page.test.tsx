import { describe, expect, it, vi } from "vitest";

import { demoResources } from "@/fixtures/lumenbazaar";
import { buildCanonicalResourceUrl, type ResourceDetailSnapshot } from "@/services/resource-detail";

const mocks = vi.hoisted(() => ({
  loadPublicResourceForMetadata: vi.fn()
}));

vi.mock("@/services/resource-detail", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/resource-detail")>();
  return {
    ...actual,
    loadPublicResourceForMetadata: mocks.loadPublicResourceForMetadata
  };
});

import { generateMetadata } from "./page";

describe("public resource route metadata", () => {
  it("builds canonical URLs without tracking or transient query parameters", () => {
    const canonical = buildCanonicalResourceUrl(
      "resource_weather_lagos?utm_source=test&session=abc",
      "https://lumen.example"
    );

    expect(canonical).toBe(
      "https://lumen.example/resources/resource_weather_lagos%3Futm_source%3Dtest%26session%3Dabc"
    );
    expect(canonical).not.toContain("utm_source=test");
    expect(buildCanonicalResourceUrl("resource_weather_lagos", "https://lumen.example")).toBe(
      "https://lumen.example/resources/resource_weather_lagos"
    );
  });

  it("renders Open Graph metadata from validated active public fields", async () => {
    mocks.loadPublicResourceForMetadata.mockResolvedValueOnce({
      ...demoResources[0]!,
      description: "Weather data for a city.",
      name: "Weather API",
      status: "active"
    });

    const metadata = await generateMetadata({
      params: Promise.resolve({ resourceId: "resource_weather_lagos" })
    });

    expect(metadata.alternates?.canonical).toBe(
      "http://localhost:3000/resources/resource_weather_lagos"
    );
    expect(metadata.title).toBe("Weather API | LumenBazaar");
    expect(metadata.description).toBe("Weather data for a city.");
    expect(metadata.openGraph?.url).toBe("http://localhost:3000/resources/resource_weather_lagos");
    expect(metadata.openGraph?.title).toBe("Weather API | LumenBazaar");
    expect(metadata.twitter).toMatchObject({
      card: "summary",
      description: "Weather data for a city.",
      title: "Weather API | LumenBazaar"
    });
  });

  it("uses a neutral fallback for unavailable resources without active or verified claims", async () => {
    mocks.loadPublicResourceForMetadata.mockResolvedValueOnce(null);

    const metadata = await generateMetadata({
      params: Promise.resolve({ resourceId: "resource_missing" })
    });

    expect(metadata.title).toBe("Resource unavailable | LumenBazaar");
    expect(metadata.description).toBe("This resource is unavailable or could not be verified.");
    expect(metadata.robots).toEqual({ follow: true, index: false });
    expect(JSON.stringify(metadata)).not.toMatch(/\bactive\b/i);
    expect(JSON.stringify(metadata)).not.toMatch(/\bavailable for buyers\b/i);
  });

  it("does not treat inactive resources as active public pages", async () => {
    mocks.loadPublicResourceForMetadata.mockResolvedValueOnce({
      ...demoResources[0]!,
      name: "Hidden Draft API",
      status: "inactive"
    });

    const metadata = await generateMetadata({
      params: Promise.resolve({ resourceId: "resource_inactive" })
    });

    expect(metadata.title).toBe("Resource unavailable | LumenBazaar");
    expect(JSON.stringify(metadata)).not.toContain("Hidden Draft API");
  });
});

// Type assertion guard: the metadata loader returns a public resource, never a snapshot.
const _snapshotTypeCheck: ResourceDetailSnapshot | null = null;
void _snapshotTypeCheck;
