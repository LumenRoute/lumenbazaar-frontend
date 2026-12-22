import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useRouteChangeFocus } from "@/hooks/useRouteChangeFocus";
import { handleRouteChangeFocus } from "@/lib/focus-management";

let query = "";

vi.mock("next/navigation", () => ({
  usePathname: () => "/transactions",
  useSearchParams: () => new URLSearchParams(query)
}));
vi.mock("@/lib/focus-management", () => ({ handleRouteChangeFocus: vi.fn() }));

describe("useRouteChangeFocus", () => {
  beforeEach(() => {
    query = "";
    vi.mocked(handleRouteChangeFocus).mockClear();
  });

  it("moves focus once per route, even when the same search params are published again", () => {
    const { rerender } = renderHook(() => useRouteChangeFocus());
    expect(handleRouteChangeFocus).toHaveBeenCalledTimes(1);

    rerender();
    expect(handleRouteChangeFocus).toHaveBeenCalledTimes(1);

    query = "status=settled";
    rerender();
    expect(handleRouteChangeFocus).toHaveBeenCalledTimes(2);
  });
});
