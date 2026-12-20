import { afterEach, describe, expect, it, vi } from "vitest";
import { AudiusProvider } from "./audius-provider";

const publicTrack = {
  id: "mWB22", title: "Ambient Snow", user: { name: "Blop" },
  artwork: { "480x480": "https://images.example/snow.jpg" },
  is_streamable: true, is_stream_gated: false, is_available: true,
  access: { stream: true }, stream_conditions: null, access_authorities: [],
};

describe("Audius provider", () => {
  const provider = new AudiusProvider();
  afterEach(() => vi.unstubAllGlobals());

  it("maps only public, permitted tracks and keeps upstream paging", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      data: [
        publicTrack,
        { ...publicTrack, id: "gated", is_stream_gated: true },
        { ...publicTrack, id: "denied", access: { stream: false } },
        { ...publicTrack, id: "condition", stream_conditions: {} },
        { ...publicTrack, id: "signed", access_authorities: ["test-key"] },
        { ...publicTrack, id: "unlisted", is_unlisted: true },
        { ...publicTrack, id: "deleted", is_delete: true },
        { ...publicTrack, id: "../bad" },
        { ...publicTrack, id: "unknown", is_stream_gated: undefined },
      ],
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await provider.search("ambient & piano", 2, 9);
    expect(result).toEqual({
      items: [{
        id: "audius_mWB22", url_id: "audius_mWB22", lyric_id: "audius_mWB22",
        source: "audius", album: "", audioFormat: "mp3", name: "Ambient Snow",
        artist: ["Blop"], pic_id: "https://images.example/snow.jpg",
      }],
      hasMore: true,
    });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe("https://api.audius.co/v1/tracks/search");
    expect(url.searchParams.get("query")).toBe("ambient & piano");
    expect(url.searchParams.get("offset")).toBe("9");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: "omit" });

    await expect(provider.getUrl(result.items[0])).resolves.toBe(
      "https://api.audius.co/v1/tracks/mWB22/stream?app_name=OtterMusic"
    );
    await expect(provider.getUrl({ ...result.items[0], url_id: "audius_../private" })).resolves.toBeNull();
  });

  it("reports provider errors rather than claiming no matches", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 429 })));
    await expect(provider.search("ambient", 1, 20)).rejects.toThrow("429");
  });

  it("does not launch network work for blank or canceled searches", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(provider.search(" ", 1, 20)).resolves.toEqual({ items: [], hasMore: false });
    const controller = new AbortController();
    controller.abort();
    await expect(provider.search("ambient", 1, 20, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
