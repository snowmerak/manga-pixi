import type { PixaiAspectRatio } from "@/lib/pixai/types";

export const MANGA_LAYOUT_TEMPLATE_IDS = [
  "4-koma-vertical",
  "2x2-grid",
  "3-row-dramatic",
  "5-panel-manga",
  "3-vertical-webtoon",
] as const;

export type MangaLayoutTemplateId = (typeof MANGA_LAYOUT_TEMPLATE_IDS)[number];

export interface MangaPanelSlot {
  x: number;
  y: number;
  w: number;
  h: number;
  defaultAspectRatio: PixaiAspectRatio;
}

export interface MangaPageLayout {
  templateId: MangaLayoutTemplateId;
  slots: MangaPanelSlot[];
}

export interface MangaTemplateDefinition {
  id: MangaLayoutTemplateId;
  label: string;
  description: string;
  slots: MangaPanelSlot[];
}

export const MANGA_LAYOUT_TEMPLATES: Record<
  MangaLayoutTemplateId,
  MangaTemplateDefinition
> = {
  "4-koma-vertical": {
    id: "4-koma-vertical",
    label: "4컷 세로 (4-Koma)",
    description: "세로로 균등 분할된 클래식 4컷",
    slots: [
      { x: 0.06, y: 0.03, w: 0.88, h: 0.215, defaultAspectRatio: "16:9" },
      { x: 0.06, y: 0.265, w: 0.88, h: 0.215, defaultAspectRatio: "16:9" },
      { x: 0.06, y: 0.50, w: 0.88, h: 0.215, defaultAspectRatio: "16:9" },
      { x: 0.06, y: 0.735, w: 0.88, h: 0.215, defaultAspectRatio: "16:9" },
    ],
  },
  "2x2-grid": {
    id: "2x2-grid",
    label: "2×2 그리드 (4컷)",
    description: "상하좌우 4분할 밸런스 컷",
    slots: [
      { x: 0.04, y: 0.04, w: 0.445, h: 0.445, defaultAspectRatio: "3:4" },
      { x: 0.515, y: 0.04, w: 0.445, h: 0.445, defaultAspectRatio: "3:4" },
      { x: 0.04, y: 0.515, w: 0.445, h: 0.445, defaultAspectRatio: "3:4" },
      { x: 0.515, y: 0.515, w: 0.445, h: 0.445, defaultAspectRatio: "3:4" },
    ],
  },
  "3-row-dramatic": {
    id: "3-row-dramatic",
    label: "3단 드라마틱 (4컷)",
    description: "상단 와이드 + 중단 2분할 + 하단 클라이맥스",
    slots: [
      { x: 0.04, y: 0.035, w: 0.92, h: 0.27, defaultAspectRatio: "16:9" },
      { x: 0.04, y: 0.325, w: 0.445, h: 0.31, defaultAspectRatio: "1:1" },
      { x: 0.515, y: 0.325, w: 0.445, h: 0.31, defaultAspectRatio: "1:1" },
      { x: 0.04, y: 0.655, w: 0.92, h: 0.31, defaultAspectRatio: "16:9" },
    ],
  },
  "5-panel-manga": {
    id: "5-panel-manga",
    label: "5컷 만화 페이지",
    description: "상단 2컷 + 중단 와이드 + 하단 2컷",
    slots: [
      { x: 0.04, y: 0.035, w: 0.56, h: 0.28, defaultAspectRatio: "4:3" },
      { x: 0.625, y: 0.035, w: 0.335, h: 0.28, defaultAspectRatio: "3:4" },
      { x: 0.04, y: 0.335, w: 0.92, h: 0.27, defaultAspectRatio: "16:9" },
      { x: 0.04, y: 0.625, w: 0.445, h: 0.34, defaultAspectRatio: "3:4" },
      { x: 0.515, y: 0.625, w: 0.445, h: 0.34, defaultAspectRatio: "3:4" },
    ],
  },
  "3-vertical-webtoon": {
    id: "3-vertical-webtoon",
    label: "3컷 웹툰/세로형",
    description: "여유로운 간격의 세로형 3컷",
    slots: [
      { x: 0.05, y: 0.04, w: 0.9, h: 0.28, defaultAspectRatio: "16:9" },
      { x: 0.05, y: 0.36, w: 0.9, h: 0.28, defaultAspectRatio: "16:9" },
      { x: 0.05, y: 0.68, w: 0.9, h: 0.28, defaultAspectRatio: "16:9" },
    ],
  },
};

export const SPEECH_BUBBLE_STYLES = [
  "speech",
  "thought",
  "shout",
  "narration",
] as const;

export type SpeechBubbleStyle = (typeof SPEECH_BUBBLE_STYLES)[number];

export interface SpeechBubble {
  id: string;
  speaker: string;
  text: string;
  /** Normalized X coordinate inside the panel (0..1). */
  x: number;
  /** Normalized Y coordinate inside the panel (0..1). */
  y: number;
  style: SpeechBubbleStyle;
}
