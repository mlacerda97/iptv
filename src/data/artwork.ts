// Imagens de demonstração carregadas direto da origem.
// Blender Foundation (CC BY 3.0): Tears of Steel, Sintel e Big Buck Bunny.
// Demais fotos: Unsplash (Unsplash License).

export interface Artwork {
  src: string;
  /** Ponto de interesse da foto (object-position), para cortes 2:3, 16:9 e hero. */
  focus: string;
}

const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}`;

const TEARS_NIGHT = "https://mango.blender.org/wp-content/gallery/4k-renders/06_barley.jpg";
const TEARS_BRIDGE =
  "https://mango.blender.org/wp-content/gallery/4k-renders/01_thom_celia_bridge.jpg";
const SINTEL_SNOW = "https://durian.blender.org/wp-content/uploads/2010/06/05.8b_comp_000272.jpg";
const BUNNY = "https://peach.blender.org/wp-content/uploads/bbb-splash.png";

const ARTWORK: Record<string, Artwork> = {
  "vod-1": { src: TEARS_NIGHT, focus: "24% 40%" },
  "vod-2": { src: SINTEL_SNOW, focus: "43% 40%" },
  "vod-3": { src: unsplash("1451187580459-43490279c0fa"), focus: "60% 60%" },
  "vod-4": { src: BUNNY, focus: "31% 50%" },
  "vod-5": { src: unsplash("1558494949-ef010cbdcc31"), focus: "72% 50%" },
  "vod-6": { src: unsplash("1519608487953-e999c86e7455"), focus: "50% 55%" },
  "vod-7": { src: unsplash("1517783999520-f068d7431a60"), focus: "52% 45%" },
  "vod-8": { src: unsplash("1519501025264-65ba15a82390"), focus: "55% 60%" },
  "vod-9": { src: unsplash("1518709268805-4e9042af9f23"), focus: "50% 35%" },
  "vod-10": { src: unsplash("1568605117036-5fe5e7bab0b7"), focus: "50% 55%" },
  "ch-101": { src: SINTEL_SNOW, focus: "43% 40%" },
  "ch-102": { src: unsplash("1522778119026-d647f0596c20"), focus: "50% 60%" },
  "ch-103": { src: unsplash("1504711434969-e33886168f5c"), focus: "60% 50%" },
  "ch-104": { src: unsplash("1540959733332-eab4deabeeaf"), focus: "50% 45%" },
  "ch-105": { src: TEARS_BRIDGE, focus: "40% 40%" },
  "ch-106": { src: BUNNY, focus: "40% 50%" },
  "ch-107": { src: unsplash("1541348263662-e068662d82af"), focus: "50% 52%" },
  "ch-108": { src: unsplash("1470229722913-7c0e2dbbafd3"), focus: "50% 50%" },
};

/** Itens importados pelo usuário não têm arte: a interface usa as cores do canal. */
export function getArtwork(id: string): Artwork | undefined {
  return ARTWORK[id];
}

/** O Unsplash redimensiona pela URL; as demais origens têm tamanho único. */
export function sizedSrc(src: string, width: number): string {
  return src.startsWith("https://images.unsplash.com/")
    ? `${src}?auto=format&fit=crop&w=${width}&q=75`
    : src;
}
