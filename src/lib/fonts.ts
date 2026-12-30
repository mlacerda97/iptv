import {
  Anton,
  Chakra_Petch,
  Cinzel,
  Figtree,
  Lilita_One,
  Metamorphous,
  Michroma,
  Oswald,
  Racing_Sans_One,
  Saira_Extra_Condensed,
  Tilt_Neon,
} from "next/font/google";

export const uiFont = Figtree({
  subsets: ["latin"],
  variable: "--font-ui",
  display: "swap",
});

const saira = Saira_Extra_Condensed({ subsets: ["latin"], weight: "700", preload: false });
const cinzel = Cinzel({ subsets: ["latin"], weight: "600", preload: false });
const michroma = Michroma({ subsets: ["latin"], weight: "400", preload: false });
const lilita = Lilita_One({ subsets: ["latin"], weight: "400", preload: false });
const chakra = Chakra_Petch({ subsets: ["latin"], weight: "700", preload: false });
const tiltNeon = Tilt_Neon({ subsets: ["latin"], weight: "400", preload: false });
const oswald = Oswald({ subsets: ["latin"], weight: "300", preload: false });
const anton = Anton({ subsets: ["latin"], weight: "400", preload: false });
const metamorphous = Metamorphous({ subsets: ["latin"], weight: "400", preload: false });
const racing = Racing_Sans_One({ subsets: ["latin"], weight: "400", preload: false });

export interface TitleStyle {
  className: string;
  /** Corpo do letreiro no pôster, em % da largura do cartão. */
  size: number;
}

/** Cada título tem um letreiro próprio, como os logotipos dos streamings. */
const TITLE_STYLES: Record<string, TitleStyle> = {
  "vod-1": { className: `${saira.className} uppercase leading-[0.86]`, size: 25 },
  "vod-2": { className: `${cinzel.className} uppercase leading-none`, size: 18 },
  "vod-3": { className: `${michroma.className} uppercase leading-[1.15]`, size: 9.5 },
  "vod-4": { className: `${lilita.className} leading-[0.92]`, size: 20 },
  "vod-5": { className: `${chakra.className} uppercase leading-[0.95]`, size: 13.5 },
  "vod-6": { className: `${tiltNeon.className} leading-[0.95]`, size: 20 },
  "vod-7": { className: `${oswald.className} uppercase tracking-[0.06em] leading-[1.1]`, size: 14 },
  "vod-8": { className: `${anton.className} uppercase leading-[1]`, size: 22 },
  "vod-9": { className: `${metamorphous.className} leading-[1.05]`, size: 14 },
  "vod-10": { className: `${racing.className} uppercase leading-[0.98]`, size: 13.5 },
};

const DEFAULT_STYLE: TitleStyle = {
  className: "font-extrabold tracking-tight leading-[1.02]",
  size: 13,
};

export function getTitleStyle(id: string): TitleStyle {
  return TITLE_STYLES[id] ?? DEFAULT_STYLE;
}
