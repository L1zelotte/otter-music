import { afterEach, describe, expect, it, vi } from "vitest";
import { mapSearchAlbums, mapSearchArtists, search } from "./netease-api";

describe("mapSearchAlbums", () => {
  it("过滤无 id / 无 name 的行，并映射出 artistName", () => {
    const result = mapSearchAlbums([
      { id: 1, name: "Midnights", artist: { name: "Taylor Swift" } },
      { id: 2, name: "Lover" },
      { id: 0, name: "NoId" },
      { id: 3, name: "" },
    ]);
    expect(result).toEqual([
      { id: 1, name: "Midnights", artistName: "Taylor Swift" },
      { id: 2, name: "Lover", artistName: "" },
    ]);
  });

  it("空输入返回空数组", () => {
    expect(mapSearchAlbums()).toEqual([]);
    expect(mapSearchAlbums(undefined)).toEqual([]);
  });
});

describe("mapSearchArtists", () => {
  it("过滤无 id / 无 name 的行，映射出 name", () => {
    const result = mapSearchArtists([
      { id: 10, name: "Taylor Swift" },
      { id: 11, name: "Ed Sheeran" },
      { id: 0, name: "NoId" },
    ]);
    expect(result).toEqual([
      { id: 10, name: "Taylor Swift" },
      { id: 11, name: "Ed Sheeran" },
    ]);
  });

  it("空输入返回空数组", () => {
    expect(mapSearchArtists()).toEqual([]);
  });
});

describe("production web song searching", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("uses the Pages Function without forwarding a NetEase cookie", async () => {
    vi.stubEnv("DEV", false);
    const data = { code: 200, result: { songs: [] } };
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ data }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(search("Hello", 1, 2, 3, "must-not-send")).resolves.toEqual({ data });
    expect(fetchMock).toHaveBeenCalledWith(
      `${window.location.origin}/music-api/netease/search`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ keyword: "Hello", type: 1, page: 2, limit: 3 }),
      }),
    );
  });

  it("rejects an upstream failure rather than reporting zero matches", async () => {
    vi.stubEnv("DEV", false);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      Response.json({ error: "source unavailable" }, { status: 502 })
    ));
    await expect(search("Hello")).rejects.toThrow("source unavailable");
  });
});
