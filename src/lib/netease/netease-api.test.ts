import { afterEach, describe, expect, it, vi } from "vitest";
import { getPlayableWebNeteaseUrl, getSongUrl, getPlaylistDetail, getPlaylists, getToplist, mapSearchAlbums, mapSearchArtists, search, searchPlaylists } from "./netease-api";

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

describe("public Web catalog", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("displays API-backed category, ranking, and search results without credentials", async () => {
    vi.stubEnv("DEV", false);
    localStorage.setItem("otter_custom_api_url", JSON.stringify("https://old-backend.invalid"));
    const list = [{ id: 101, name: "Fixture playlist" }];
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { code: 200, playlists: list } }))
      .mockResolvedValueOnce(Response.json({ data: { code: 200, list } }))
      .mockResolvedValueOnce(Response.json({ data: { code: 200, result: { playlists: list } } }))
      .mockResolvedValueOnce(Response.json({ id: 101, name: "Fixture playlist", tracks: [{ id: 201 }] }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPlaylists("华语", "hot", 30, 0)).resolves.toMatchObject([{ id: "101", name: "Fixture playlist" }]);
    await expect(getToplist()).resolves.toMatchObject([{ id: "101" }]);
    await expect(searchPlaylists("华语")).resolves.toMatchObject([{ id: "101" }]);
    await expect(getPlaylistDetail("neplaylist_101")).resolves.toMatchObject({ tracks: [{ id: 201 }] });
    [
      ["playlists", { cat: "华语", order: "hot", limit: 30, offset: 0 }],
      ["toplist", {}],
      ["search", { keyword: "华语", type: 1000, page: 1, limit: 30 }],
      ["playlist", { playlistId: "101" }],
    ].forEach(([path, body], i) => {
      expect(fetchMock).toHaveBeenNthCalledWith(
        i + 1,
        `${window.location.origin}/music-api/netease/${path}`,
        expect.objectContaining({ method: "POST", credentials: "omit", body: JSON.stringify(body) })
      );
    });
  });

  it("does not treat an empty public front page as a successful catalog", async () => {
    vi.stubEnv("DEV", false);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { code: 200, playlists: [] } }))
      .mockResolvedValueOnce(Response.json({ data: { code: 200, playlists: [{ id: 102, name: "Recovered playlist" }] } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPlaylists()).rejects.toThrow("Empty NetEase front page catalog");
    await expect(getPlaylists()).resolves.toMatchObject([{ id: "102" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses the configured public API if the site only serves static files", async () => {
    vi.stubEnv("DEV", false);
    localStorage.setItem("otter_custom_api_url", JSON.stringify("https://catalog.example"));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("<html></html>", { headers: { "Content-Type": "text/html" } }))
      .mockResolvedValueOnce(Response.json({ data: { playlists: [{ id: 103, name: "Fallback playlist" }] } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPlaylists("电子")).resolves.toMatchObject([{ id: "103" }]);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2, "https://catalog.example/music-api/netease/playlists",
      expect.objectContaining({ credentials: "omit" })
    );
  });
});


describe("Web NetEase playback", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("uses only this origin even when another backend is saved and a user has signed in", async () => {
    vi.stubEnv("DEV", false);
    localStorage.setItem("otter_custom_api_url", JSON.stringify("https://other.example"));
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ data: { data: [{ url: "http://media.example/free.mp3" }] } })
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(getPlayableWebNeteaseUrl(await getSongUrl("netrack_123", 128000, "MUSIC_U=test-only")))
      .toBe("https://media.example/free.mp3");
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `${window.location.origin}/music-api/netease/song-url`,
      expect.objectContaining({
        credentials: "omit", redirect: "error", cache: "no-store",
        body: JSON.stringify({ id: "123", br: 128000, cookie: "MUSIC_U=test-only" }),
      })
    );
  });

  it("does not present restricted previews or missing streams as full tracks", () => {
    const row = { url: "https://media.example/preview.mp3", br: 128000, size: 1024 };
    expect(getPlayableWebNeteaseUrl({ data: { data: [{ ...row, freeTrialInfo: { start: 0, end: 30 } }] } })).toBeNull();
    expect(getPlayableWebNeteaseUrl({ data: { data: [{ ...row, url: null }] } })).toBeNull();
  });
});
