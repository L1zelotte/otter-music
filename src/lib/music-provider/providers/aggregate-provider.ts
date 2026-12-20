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
import { IS_NATIVE } from "@/lib/api/config";

type ProviderResolver = (source: MusicSource) => IMusicProvider;
const WEB_SOURCE_TIMEOUT_MS = 8000;

const abortError = () =>
  new DOMException("The operation was aborted.", "AbortError");

async function searchWithDeadline<T>(
  search: (signal: AbortSignal) => Promise<T>,
  parentSignal?: AbortSignal
): Promise<T> {
  if (parentSignal?.aborted) throw abortError();

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onParentAbort: (() => void) | undefined;

  const cutoff = new Promise<never>((_resolve, reject) => {
    onParentAbort = () => {
      reject(abortError());
      controller.abort();
    };
    parentSignal?.addEventListener("abort", onParentAbort, { once: true });

    timer = setTimeout(() => {
      reject(
        new Error(`Search provider exceeded the ${WEB_SOURCE_TIMEOUT_MS} ms web deadline`)
      );
      controller.abort();
    }, WEB_SOURCE_TIMEOUT_MS);
  });

  try {
    // Some providers do not yet consume AbortSignal; race bounds the UI wait
    // even for those providers while also canceling signal-aware requests.
    const run = async () => search(controller.signal);
    return await Promise.race([cutoff, run()]);
  } finally {
    clearTimeout(timer);
    if (onParentAbort) parentSignal?.removeEventListener("abort", onParentAbort);
  }
}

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
      throw abortError();
    }

    const settled = await Promise.allSettled(
      aggregatedSources.map(async (source) => {
        const search = (searchSignal?: AbortSignal) =>
          this.resolver(source).search(query, page, count, searchSignal, intent);
        return IS_NATIVE ? search(signal) : searchWithDeadline(search, signal);
      })
    );

    if (signal?.aborted) {
      throw abortError();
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
