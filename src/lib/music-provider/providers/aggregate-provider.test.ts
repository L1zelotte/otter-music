import { describe, expect, it, vi } from "vitest";
import type { MusicSource, MusicTrack } from "@/types/music";
import type { IMusicProvider } from "../interface";
import { AggregateProvider } from "./aggregate-provider";

const track: MusicTrack = {
  id: "test-track",
  name: "Hello",
  artist: ["Test Artist"],
  album: "Test Album",
  source: "qq",
  pic_id: "",
  url_id: "",
  lyric_id: "",
};

const provider = (
  search: IMusicProvider["search"]
): IMusicProvider => ({
  source: "qq",
  search,
  getUrl: vi.fn(),
  getPic: vi.fn(),
  getLyric: vi.fn(),
});

function useSources(sources: Partial<Record<MusicSource, IMusicProvider>>) {
  return new AggregateProvider(
    (source) => sources[source]!,
    () => Object.keys(sources) as MusicSource[]
  );
}

describe("aggregate search failures", () => {
  it("keeps healthy results and pagination when another provider rejects", async () => {
    const aggregate = useSources({
      joox: provider(vi.fn().mockRejectedValue(new Error("HTTP 521"))),
      qq: provider(vi.fn().mockResolvedValue({ items: [track], hasMore: true })),
      kuwo: provider(vi.fn().mockResolvedValue({ items: [], hasMore: false })),
    });

    const result = await aggregate.search("Hello", 1, 20);
    expect(result.items[0]).toMatchObject({ id: track.id, name: track.name });
    expect(result.hasMore).toBe(true);
  });

  it("reports failure when every enabled provider rejects", async () => {
    const failed = provider(vi.fn().mockRejectedValue(new Error("HTTP 521")));
    await expect(useSources({ joox: failed, qq: failed }).search("Hello", 1, 20))
      .rejects.toThrow("All enabled music sources failed");
  });

  it("does not confuse a successful empty result with a complete outage", async () => {
    const empty = provider(vi.fn().mockResolvedValue({ items: [], hasMore: false }));
    await expect(useSources({ qq: empty }).search("Hello", 1, 20))
      .resolves.toEqual({ items: [], hasMore: false });
    await expect(useSources({}).search("Hello", 1, 20))
      .resolves.toEqual({ items: [], hasMore: false });
  });

  it("does not turn caller cancellation into a provider outage", async () => {
    const controller = new AbortController();
    const canceled = provider(async () => {
      controller.abort();
      return { items: [], hasMore: false };
    });
    await expect(useSources({ qq: canceled }).search("Hello", 1, 20, controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
  });
});
