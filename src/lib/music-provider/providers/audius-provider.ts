import type { MusicTrack, SearchPageResult } from "@/types/music";
import type { IMusicProvider } from "../interface";

// Audius documents anonymous read access for public tracks. Use only the
// official API and let it authorize every stream; never resolve CDN URLs.
const API = "https://api.audius.co/v1";
const APP_NAME = "OtterMusic";
const PREFIX = "audius_";
const ID = /^[a-zA-Z0-9]{1,24}$/;

interface AudiusTrack {
  id?: string;
  title?: string;
  user?: { name?: string };
  artwork?: { "480x480"?: string; "150x150"?: string };
  is_streamable?: boolean;
  is_stream_gated?: boolean;
  is_available?: boolean;
  is_unlisted?: boolean;
  is_delete?: boolean;
  access?: { stream?: boolean };
  access_authorities?: unknown;
  stream_conditions?: unknown;
}

function httpsImage(url: string | undefined): string {
  if (typeof url !== "string") return "";
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password
      ? parsed.href
      : "";
  } catch {
    return "";
  }
}

function convert(track: AudiusTrack | null): MusicTrack | null {
  if (
    !track || typeof track.id !== "string" || !ID.test(track.id) ||
    typeof track.title !== "string" || !track.title.trim() ||
    track.is_streamable !== true || track.is_stream_gated !== false ||
    track.is_available !== true || track.is_delete || track.is_unlisted ||
    track.access?.stream !== true || track.stream_conditions != null ||
    (track.access_authorities != null &&
      (!Array.isArray(track.access_authorities) || track.access_authorities.length > 0))
  ) return null;
  const id = `${PREFIX}${track.id}`;
  return {
    id,
    name: track.title.trim(),
    artist: typeof track.user?.name === "string" ? [track.user.name] : [],
    album: "",
    pic_id: httpsImage(track.artwork?.["480x480"]) || httpsImage(track.artwork?.["150x150"]),
    url_id: id,
    lyric_id: id,
    source: "audius",
    audioFormat: "mp3",
  };
}

export class AudiusProvider implements IMusicProvider {
  source = "audius" as const;

  async search(
    query: string,
    page: number,
    count: number,
    signal?: AbortSignal
  ): Promise<SearchPageResult<MusicTrack>> {
    const keyword = query.trim();
    if (!keyword) return { items: [], hasMore: false };
    signal?.throwIfAborted();

    const limit = Math.max(1, Math.min(50, Math.floor(count) || 20));
    const offset = Math.max(0, (Math.floor(page) || 1) - 1) * limit;
    const params = new URLSearchParams({
      query: keyword.slice(0, 200), limit: String(limit), offset: String(offset),
      app_name: APP_NAME,
    });
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${API}/tracks/search?${params}`, {
        credentials: "omit",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Audius search unavailable (${response.status})`);
      const result = await response.json() as { data?: AudiusTrack[] };
      if (!Array.isArray(result.data)) throw new Error("Invalid Audius search response");
      const items = result.data.map(convert).filter((track) => track !== null);
      return { items, hasMore: result.data.length >= limit };
    } finally {
      signal?.removeEventListener("abort", abort);
      clearTimeout(timer);
    }
  }

  async getUrl(track: MusicTrack): Promise<string | null> {
    const value = track.url_id || track.id;
    const id = value.startsWith(PREFIX) ? value.slice(PREFIX.length) : "";
    if (!ID.test(id)) return null;
    return `${API}/tracks/${id}/stream?app_name=${APP_NAME}`;
  }

  async getPic(track: MusicTrack) { return httpsImage(track.pic_id) || null; }

  async getLyric() { return null; }
}
