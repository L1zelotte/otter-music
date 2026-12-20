import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePagination, type UsePaginationResult } from "./use-pagination";

type Page = { items: string[]; hasMore: boolean };

describe("usePagination", () => {
  let root: Root;
  let current: UsePaginationResult<string>;

  beforeEach(() => {
    root = createRoot(document.createElement("div"));
  });

  afterEach(() => act(() => root.unmount()));

  async function renderPagination(fetch: (offset: number) => Promise<Page | null>) {
    function Harness() {
      current = usePagination({
        adapter: { fetch },
        getId: (item) => item,
        pageSize: 30,
        enabled: false,
      });
      return null;
    }
    await act(async () => root.render(<Harness />));
  }

  it("exposes a failed first page and retries the same offset", async () => {
    const fetch = vi.fn()
      .mockRejectedValueOnce(new Error("Temporary outage"))
      .mockResolvedValueOnce({ items: ["playlist"], hasMore: false });
    await renderPagination(fetch);

    await act(async () => current.reset());
    expect(current.hasError).toBe(true);
    expect(current.loading).toBe(false);
    await act(async () => current.retry());
    expect(current.items).toEqual(["playlist"]);
    expect(current.hasError).toBe(false);
    expect(fetch.mock.calls).toEqual([[0], [0]]);
  });

  it("does not let a failed previous category overwrite a newer response", async () => {
    let rejectOld!: (error: Error) => void;
    const fetch = vi.fn()
      .mockReturnValueOnce(new Promise<Page>((_, reject) => { rejectOld = reject; }))
      .mockResolvedValueOnce({ items: ["new category"], hasMore: false });
    await renderPagination(fetch);

    await act(async () => current.reset());
    await act(async () => current.reset());
    expect(current.items).toEqual(["new category"]);
    await act(async () => rejectOld(new Error("Old request failed")));
    expect(current.hasError).toBe(false);
    expect(current.items).toEqual(["new category"]);
  });
});
