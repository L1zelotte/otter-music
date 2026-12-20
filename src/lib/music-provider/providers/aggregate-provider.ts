import { IMusicProvider } from "../interface";
import {
  MusicSource,
  MusicTrack,
  SearchPageResult,
  SongLyric,
  SearchIntent,
} from "@/types/music";
import { mergeAndSortTracks } from "@/lib/utils/search-helper";
import { logger } from "@/lib/logger";

type ProviderResolver = (source: MusicSource) => IMusicProvider;

export class AggregateProvider implements IMusicProvider {
  source = "aggregate" as const;
  constructor(
    private resolver: ProviderResolver,
    private getSources: () => MusicSource[]
  ) {}

  async search(
    query: string,
    page: number,
    count: number,
    signal?: AbortSignal,
    intent?: SearchIntent
  ): Promise<SearchPageResult<MusicTrack>> {
    const aggregatedSources = this.getSources();

    if (signal?.aborted) {
      throw new DOMException("The operation was aborted.", "AbortError");
    }

    const settled = await Promise.allSettled(
      aggregatedSources.map(async (source) =>
        this.resolver(source).search(query, page, count, signal, intent)
      )
    );

    if (signal?.aborted) {
      throw new DOMException("The operation was aborted.", "AbortError");
    }

    const results = settled.flatMap((result, i) => {
      if (result.status === "fulfilled") return [result.value];
      logger.warn(
        "AggregateProvider",
        `Search failed for ${aggregatedSources[i]}`,
        result.reason
      );
      return [];
    });

    if (settled.length > 0 && results.length === 0) {
      throw new Error("All enabled music sources failed to respond");
    }

    const merged = mergeAndSortTracks(
      results.flatMap((r) => r.items),
      query
    );

    return {
      items: merged,
      hasMore: results.some((r) => r.hasMore),
    };
  }

  async getUrl(_track: MusicTrack): Promise<string | null> {
    return null;
  }
  async getPic(_track: MusicTrack): Promise<string | null> {
    return null;
  }
  async getLyric(_track: MusicTrack): Promise<SongLyric | null> {
    return null;
  }
}
