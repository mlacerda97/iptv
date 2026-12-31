export type MediaType = "live" | "movie" | "series";

export interface EpgProgram {
  id: string;
  title: string;
  description: string;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  progress: number;  // 0..100 for current program
  category: string;
}

export interface LiveChannel {
  id: string;
  tvgId?: string;
  number: string;
  name: string;
  shortCode: string;
  category: string;
  streamUrl: string;
  logoUrl?: string;
  accentFrom: string;
  accentTo: string;
  quality: "4K" | "FHD" | "HD";
  isFavorite?: boolean;
  playlistId: string;
  currentProgram: EpgProgram;
  nextPrograms: EpgProgram[];
}

export interface Episode {
  id: string;
  season: number;
  episode: number;
  title: string;
  duration: string;
  synopsis: string;
  streamUrl: string;
  progress?: number; // 0..100
}

export interface VodItem {
  id: string;
  type: "movie" | "series";
  title: string;
  subtitle?: string;
  synopsis: string;
  year: number;
  rating: string;
  score: string;
  duration: string;
  genres: string[];
  collection?: string;
  addedAt?: number;
  qualityBadges: string[];
  streamUrl: string;
  posterUrl?: string;
  xtreamSeriesId?: string;
  accentFrom: string;
  accentTo: string;
  accentGlow: string;
  tagline?: string;
  featured?: boolean;
  continueWatchingProgress?: number; // 0..100
  continueWatchingLabel?: string;
  watchPositionSeconds?: number;
  seasons?: number;
  episodes?: Episode[];
  playlistId: string;
}

export interface PlaylistSource {
  id: string;
  name: string;
  type: "m3u_url" | "m3u_file" | "xtream" | "demo";
  sourceLabel: string;
  epgUrl?: string;
  channelCount: number;
  vodCount: number;
  status: "active" | "syncing" | "error";
  lastSyncedAt: string;
  autoRefreshHours: number;
  accountInfo?: string;
  isGlobal?: boolean;
}

export interface CategorySetting {
  name: string;
  mediaType: MediaType;
  visible: boolean;
  pinProtected: boolean;
  count: number;
}

export interface PairedDevice {
  id: string;
  name: string;
  platform: "android_tv" | "android_mobile" | "web";
  model: string;
  lastActive: string;
  status: "online" | "idle";
  ipMasked: string;
}

export interface ActivePlayback {
  id: string;
  title: string;
  subtitle: string;
  streamUrl: string;
  type: MediaType;
  quality: string;
  accentFrom: string;
  accentTo: string;
  channelId?: string;
}
