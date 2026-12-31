import { env } from "../config/env";
import { AppError } from "../lib/errors";
import { EpisodeView, MovieView } from "./types";

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

type TmdbFindResponse = {
  movie_results?: TmdbSearchItem[];
  tv_results?: TmdbSearchItem[];
};

type TmdbSearchItem = {
  id: number;
  media_type?: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
};

type TmdbSearchResponse = {
  results?: TmdbSearchItem[];
};

type TmdbDetailsPayload = {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  poster_path?: string | null;
  overview?: string;
  genres?: { id: number; name: string }[];
  created_by?: { name: string }[];
  external_ids?: {
    imdb_id?: string | null;
  };
  credits?: {
    cast?: { name: string }[];
    crew?: { name: string; job?: string }[];
  };
};

type TmdbEpisodePayload = {
  season_number?: number;
  episode_number?: number;
  name?: string;
  overview?: string;
  still_path?: string | null;
};

export type FindOptions = {
  internationalTitle?: string;
  director?: string;
  actors?: string[];
  imdbId?: string;
};

function sanitizeTitle(raw: string): string {
  return raw
    .replace(/\s*\((19|20)\d\d\)/g, "")
    .replace(/\s*\((movie|film|series|tv series)\)/gi, "")
    .replace(/^(the\s+movie\s+|film\s+)/i, "")
    .trim();
}

function normalizeStr(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function isJwtToken(key: string): boolean {
  return key.startsWith("eyJ") && key.includes(".");
}

async function tmdb<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const apiKey = env.TMDB_API_KEY.trim();
  if (!apiKey) {
    throw new AppError(503, "TMDB is not configured", "TMDB_UNAVAILABLE");
  }

  const url = new URL(`${TMDB_BASE}${path}`);
  const headers: Record<string, string> = {
    Accept: "application/json"
  };

  if (isJwtToken(apiKey)) {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    url.searchParams.set("api_key", apiKey);
  }

  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new AppError(502, `TMDB request failed (${response.status})`, "TMDB_UNAVAILABLE");
  }

  return (await response.json()) as T;
}

function mapTmdbDetails(
  details: TmdbDetailsPayload,
  mediaType: "movie" | "tv",
  fallbackImdbId?: string
): MovieView | null {
  const title = details.title || details.name;
  if (!title) return null;

  const imdbId = details.external_ids?.imdb_id || fallbackImdbId || `tmdb-${mediaType}-${details.id}`;
  const rawDate = details.release_date || details.first_air_date || "";
  const year = rawDate.slice(0, 4);
  const rating =
    typeof details.vote_average === "number" && Number.isFinite(details.vote_average) && details.vote_average > 0
      ? Number(details.vote_average.toFixed(1))
      : null;

  const director =
    mediaType === "movie"
      ? details.credits?.crew?.find((c) => c.job === "Director")?.name || ""
      : details.created_by?.[0]?.name || "";

  return {
    id: imdbId,
    imdbId,
    tmdbId: details.id,
    title,
    year,
    mediaType,
    rating,
    posterUrl: details.poster_path ? `${TMDB_IMAGE_BASE}${details.poster_path}` : null,
    overview: details.overview || "",
    cast: (details.credits?.cast || [])
      .slice(0, 6)
      .map((c) => c.name)
      .filter(Boolean),
    director,
    genre: (details.genres || [])
      .map((g) => g.name)
      .filter(Boolean)
      .join(", "),
    streaming: []
  };
}

export async function fetchTvEpisode(tmdbId: number, season: number, episode: number): Promise<EpisodeView | null> {
  if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 ||
      !Number.isSafeInteger(season) || season < 0 ||
      !Number.isSafeInteger(episode) || episode < 1) return null;

  const details = await tmdb<TmdbEpisodePayload>(`/tv/${tmdbId}/season/${season}/episode/${episode}`);
  if (details.season_number !== season || details.episode_number !== episode ||
      !details.name?.trim()) return null;

  return {
    seasonNumber: season,
    episodeNumber: episode,
    title: details.name.trim(),
    overview: details.overview || "",
    stillUrl: details.still_path ? `${TMDB_IMAGE_BASE}${details.still_path}` : null
  };
}

async function fetchTmdbDetails(
  tmdbId: number,
  mediaType: "movie" | "tv",
  fallbackImdbId?: string
): Promise<MovieView | null> {
  const details = await tmdb<TmdbDetailsPayload>(`/${mediaType}/${tmdbId}`, {
    append_to_response: "credits,external_ids"
  });
  return mapTmdbDetails(details, mediaType, fallbackImdbId);
}

export async function fetchByImdbId(imdbId: string): Promise<MovieView | null> {
  const found = await tmdb<TmdbFindResponse>(`/find/${encodeURIComponent(imdbId)}`, {
    external_source: "imdb_id"
  });

  const movieHit = found.movie_results?.[0];
  if (movieHit) {
    return fetchTmdbDetails(movieHit.id, "movie", imdbId);
  }

  const tvHit = found.tv_results?.[0];
  if (tvHit) {
    return fetchTmdbDetails(tvHit.id, "tv", imdbId);
  }

  return null;
}

async function searchTmdbCandidates(
  query: string,
  year4?: string,
  mediaType?: "movie" | "series"
): Promise<{ id: number; mediaType: "movie" | "tv" }[]> {
  const endpoint =
    mediaType === "movie" ? "/search/movie" : mediaType === "series" ? "/search/tv" : "/search/multi";

  const params: Record<string, string> = { query };
  if (year4) {
    if (mediaType === "movie") params.year = year4;
    else if (mediaType === "series") params.first_air_date_year = year4;
  }

  let res = await tmdb<TmdbSearchResponse>(endpoint, params);
  if ((!res.results || res.results.length === 0) && year4) {
    res = await tmdb<TmdbSearchResponse>(endpoint, { query });
  }

  const items = res.results || [];
  return items
    .map((item): { id: number; mediaType: "movie" | "tv" } | null => {
      if (mediaType === "movie") return { id: item.id, mediaType: "movie" };
      if (mediaType === "series") return { id: item.id, mediaType: "tv" };
      if (item.media_type === "movie" || item.media_type === "tv") {
        return { id: item.id, mediaType: item.media_type };
      }
      return null;
    })
    .filter((item): item is { id: number; mediaType: "movie" | "tv" } => Boolean(item));
}

export async function findByTitle(
  title: string,
  year?: string,
  mediaType?: "movie" | "series",
  options?: FindOptions
): Promise<MovieView | null> {
  const cleanTitle = sanitizeTitle(title);
  const year4 = year ? year.slice(0, 4) : undefined;

  if (options?.imdbId && /^tt\d{6,}$/.test(options.imdbId)) {
    try {
      const byId = await fetchByImdbId(options.imdbId);
      if (byId) {
        const yearMatch = !year4 || !byId.year || Math.abs(Number(byId.year.slice(0, 4)) - Number(year4)) <= 1;
        const normByIdTitle = normalizeStr(byId.title);
        const normCandTitle = normalizeStr(cleanTitle);
        const normIntl = normalizeStr(options?.internationalTitle || "");
        const titleMatch =
          (normCandTitle && (normByIdTitle.includes(normCandTitle) || normCandTitle.includes(normByIdTitle))) ||
          (normIntl && (normByIdTitle.includes(normIntl) || normIntl.includes(normByIdTitle)));
        const dirMatch =
          options?.director && normalizeStr(byId.director).includes(normalizeStr(options.director));

        if (yearMatch && (titleMatch || dirMatch)) {
          if (cleanTitle && !normByIdTitle.includes(normCandTitle)) {
            byId.title = `${cleanTitle} (${byId.title})`;
          }
          return byId;
        }
      }
    } catch {
      // Continue to title search
    }
  }

  const searchQueries: string[] = [];
  if (options?.internationalTitle) {
    const intlClean = sanitizeTitle(options.internationalTitle);
    if (intlClean) searchQueries.push(intlClean);
  }
  if (cleanTitle && !searchQueries.includes(cleanTitle)) {
    searchQueries.push(cleanTitle);
  }

  for (const q of searchQueries) {
    try {
      const candidates = await searchTmdbCandidates(q, year4, mediaType);
      if (candidates.length === 0) continue;

      let firstDetailed: MovieView | null = null;
      for (const candidate of candidates.slice(0, 3)) {
        const detailed = await fetchTmdbDetails(candidate.id, candidate.mediaType);
        if (!detailed) continue;
        if (!firstDetailed) firstDetailed = detailed;

        const normCast = detailed.cast.map(normalizeStr);
        const actorMatches = options?.actors?.some((a) =>
          normCast.some((c) => c.includes(normalizeStr(a)) || normalizeStr(a).includes(c))
        );
        const directorMatches =
          options?.director && normalizeStr(detailed.director).includes(normalizeStr(options.director));

        if (actorMatches || directorMatches) {
          if (cleanTitle && !normalizeStr(detailed.title).includes(normalizeStr(cleanTitle))) {
            detailed.title = `${cleanTitle} (${detailed.title})`;
          }
          return detailed;
        }
      }

      if (firstDetailed) {
        const topYear = firstDetailed.year.slice(0, 4);
        if (!year4 || !topYear || Math.abs(Number(topYear) - Number(year4)) <= 2) {
          if (cleanTitle && !normalizeStr(firstDetailed.title).includes(normalizeStr(cleanTitle))) {
            firstDetailed.title = `${cleanTitle} (${firstDetailed.title})`;
          }
          return firstDetailed;
        }
      }
    } catch {
      // Continue to next query
    }
  }

  return null;
}
