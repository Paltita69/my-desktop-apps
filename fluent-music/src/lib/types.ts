export interface Track {
  id: string;
  path: string;
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  genre: string;
  year: number;
  trackNo: number;
  duration: number;
  bitrate: number;
  sampleRate: number;
  format: string;
  size: number;
  addedAt: number;
  folder: string;
  hasCover: boolean;
  /** Mốc sửa đổi (giây) của tệp, dùng để quét tăng dần */
  modified?: number;
  /** Đường dẫn ảnh bìa đã trích xuất; chuỗi rỗng = không có ảnh bìa */
  cover?: string;
  /** ReplayGain tags (dB / peak) */
  rgTrack?: number | null;
  rgAlbum?: number | null;
  rgTrackPeak?: number | null;
  rgAlbumPeak?: number | null;
  /** 1 = the file was read by a build that knows ReplayGain (older entries are re-read once) */
  rgv?: number;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  /** Có giá trị nếu playlist được tạo từ việc nhập một thư mục */
  folder?: string;
}

export interface Album {
  key: string;
  title: string;
  artist: string;
  year: number;
  tracks: Track[];
}

export interface Artist {
  name: string;
  tracks: Track[];
  albumCount: number;
}

export type ViewMode = 'list' | 'grid';
export type VizStyle = 'bars' | 'wave' | 'capsules' | 'aurora' | 'bubbles' | 'dots';
export type NpBg = 'glow' | 'blur' | 'cover';
export type NpLayout = 'side' | 'classic';
export type NpPanel = 'flat' | 'glass';
export type NpPlayer = 'glass' | 'wave';
export type NpTab = 'none' | 'lyrics' | 'viz' | 'queue';
export type Lang = 'auto' | 'en' | 'vi' | 'es';
export type RepeatMode = 'off' | 'all' | 'one';
export type ThemeMode = 'system' | 'light' | 'dark';
/** Windows 11 system backdrop material behind the window */
export type BackdropKind = 'mica' | 'mica-alt' | 'acrylic' | 'liquid' | 'smoke';
export const BACKDROPS: BackdropKind[] = ['mica', 'mica-alt', 'acrylic', 'liquid', 'smoke'];
/** Text size: scales every font in the app */
export type TextSize = 'small' | 'medium' | 'large';
export const TEXT_SCALE: Record<TextSize, number> = { small: 0.92, medium: 1, large: 1.12 };

export interface Settings {
  themeMode: ThemeMode;
  /** accent colour: a hex value, or "system" to follow the Windows accent colour */
  seedColor: string;
  
  backdrop: BackdropKind;
  textSize: TextSize;
  dynamicColor: boolean;
  /** Now Playing: slow moving colour glow behind the cover */
  npEffect: boolean;
  /** Now Playing: width of the cover column in percent (the lyrics panel gets the rest) */
  npSplit: number;
  /** Now Playing: look of the visualizer and the tab shown first */
  npViz: VizStyle;
  /** Now Playing: what is drawn behind everything, and whether the cover background drifts slowly */
  npBg: NpBg;
  npBgMove: boolean;
  /** speed of that drift (1 slow … 10 quick) and the amount of blur of the blurred cover (0 … 10) */
  npBgSpeed: number;
  npBgBlur: number;
  /** the blurred cover of the playing song as the background of the whole window (opaque, no see-through material) */
  uiCoverBg: boolean;
  /** no see-through window: the system material is switched off and the app paints its own base colour (the style is kept) */
  opaque: boolean;
  /** the app's own animations: follow Windows, or always on / always off */
  motion: 'system' | 'on' | 'off';
  npTab: NpTab;
  /** full-screen layout: cover | player with a side dock, or the previous classic look */
  npLayout: NpLayout;
  /** player block: Liquid Glass card or a waveform bar */
  npPlayer: NpPlayer;
  /** lyrics / queue panel: flat translucent card (like the home cards) or the Liquid Glass panel */
  npPanel: NpPanel;
  /** how solid the flat lyrics / queue panel is (30..100, a soft grey) */
  npPanelOpacity: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  eqEnabled: boolean;
  /** soft limiter at the end of the audio chain: stops the crackling when the preamp / equalizer push the sound past the maximum */
  limiter: boolean;
  eqGains: number[];
  eqPreset: string;
  preamp: number;
  closeToTray: boolean;
  alwaysOnTop: boolean;
  startMode: 'remember' | 'maximized';
  language: Lang;
  restoreSession: boolean;
  autoScanMusic: boolean;
  musicSeeded: boolean;
  replayGain: 'off' | 'track' | 'album';
  gapless: boolean;
  /** Crossfade length in seconds (0 = off) */
  crossfade: number;
  globalMediaKeys: boolean;
  watchFolders: boolean;
  /** Audio output device id ('' = system default) */
  audioDevice: string;
  /** Fade the music out over the last seconds of the sleep timer */
  sleepFade: boolean;
  /** System-wide hotkeys (Ctrl+Alt+...) */
  globalHotkeys: boolean;
  /** In-app shortcuts the user changed: action id -> key combo */
  keymap: Record<string, string>;
  /** ListenBrainz scrobbling */
  scrobble: boolean;
  /** look lyrics up on LRCLIB by itself when a song has none saved */
  autoLyrics: boolean;
  scrobbleToken: string;
}

export const defaultSettings: Settings = {
  themeMode: 'system',
  seedColor: 'system',
  backdrop: 'mica',
  textSize: 'medium',
  dynamicColor: false,
  npEffect: true,
  npSplit: 50,
  npViz: 'capsules',
  npBg: 'glow',
  npBgMove: true,
  npBgSpeed: 4,
  npBgBlur: 3,
  uiCoverBg: false,
  opaque: false,
  motion: 'system',
  npTab: 'none',
  npLayout: 'side',
  npPlayer: 'glass',
  npPanel: 'flat',
  npPanelOpacity: 78,
  volume: 0.8,
  muted: false,
  playbackRate: 1,
  eqEnabled: false,
  limiter: true,
  eqGains: Array(10).fill(0),
  eqPreset: 'flat',
  preamp: 0,
  closeToTray: false,
  alwaysOnTop: false,
  startMode: 'remember',
  language: 'auto',
  restoreSession: true,
  autoScanMusic: true,
  musicSeeded: false,
  replayGain: 'track',
  gapless: true,
  crossfade: 0,
  globalMediaKeys: true,
  watchFolders: true,
  audioDevice: '',
  sleepFade: true,
  globalHotkeys: false,
  keymap: {},
  scrobble: false,
  autoLyrics: false,
  scrobbleToken: '',
};

export type SmartId = 'top' | 'new' | 'unplayed' | 'lossless';

/** A rule-based playlist made by the user; the songs are computed from the rules every time */
export interface SmartRules {
  /** matches when the genre contains this text */
  genre: string;
  yearFrom: number;
  yearTo: number;
  /** kbps; 0 = any */
  minBitrate: number;
  formats: string[];
  onlyLiked: boolean;
  /** added in the last N days; 0 = any */
  addedDays: number;
  /** minutes; 0 = any */
  maxMinutes: number;
  /** 'any' | 'played' | 'unplayed' */
  played: 'any' | 'played' | 'unplayed';
}

export interface SmartList {
  id: string;
  name: string;
  rules: SmartRules;
  createdAt: number;
}

/** One counted listen (the song was heard long enough) */
export interface Listen {
  id: string;
  at: number;
  /** seconds of the song (its duration) */
  sec: number;
}

export type View =
  | { name: 'home' }
  | { name: 'songs' }
  | { name: 'albums' }
  | { name: 'album'; key: string }
  | { name: 'artists' }
  | { name: 'artist'; artist: string }
  | { name: 'playlists' }
  | { name: 'playlist'; id: string }
  | { name: 'liked' }
  | { name: 'recent' }
  | { name: 'smart'; id: SmartId }
  | { name: 'smartlist'; id: string }
  | { name: 'stats' }
  | { name: 'duplicates' }
  | { name: 'settings' };

export interface MenuItem {
  label?: string;
  icon?: string;
  onClick?: () => void;
  danger?: boolean;
  divider?: boolean;
  disabled?: boolean;
}

export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

export type ToastKind = 'info' | 'success' | 'warning' | 'error';

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
  /** ms */
  dur: number;
  actionLabel?: string;
  action?: () => void;
}

export type Dialog =
  | { type: 'prompt'; title: string; label: string; initial?: string; confirmLabel?: string; onSubmit: (v: string) => void }
  | { type: 'confirm'; title: string; text: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void }
  | { type: 'info'; id: string }
  | { type: 'addToPlaylist'; ids: string[] }
  | { type: 'sleep' }
  | { type: 'audio' }
  | { type: 'shortcuts' }
  | { type: 'smartEditor'; id?: string }
  | { type: 'editTags'; id: string }
  | { type: 'trim'; id: string };
