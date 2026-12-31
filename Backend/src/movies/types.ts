export type EpisodeView = {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  overview: string;
  stillUrl: string | null;
};

export type MovieView = {
  id: string;
  imdbId: string;
  tmdbId?: number;
  title: string;
  year: string;
  mediaType: "movie" | "tv";
  rating: number | null;
  posterUrl: string | null;
  overview: string;
  cast: string[];
  director: string;
  genre: string;
  streaming: string[];
  episode?: EpisodeView;
  explanation?: string;
  sceneDetective?: {
    description: string;
    timestamp?: string;
    location?: string;
    characters: string[];
    visualElements: string[];
  };
  recommendations?: MovieView[];
};
