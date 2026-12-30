import { LiveChannel } from "@/types/iptv";

const PALETTES: Array<[string, string]> = [
  ["#2563EB", "#4F46E5"],
  ["#7C3AED", "#DB2777"],
  ["#0891B2", "#2563EB"],
  ["#EA580C", "#E11D48"],
  ["#059669", "#0D9488"],
  ["#4F46E5", "#9333EA"],
];

function extractAttr(line: string, attr: string): string | undefined {
  const regex = new RegExp(`${attr}="([^"]*)"`, "i");
  const match = line.match(regex);
  return match?.[1]?.trim();
}

export function parseM3UContent(content: string, playlistId: string): LiveChannel[] {
  const lines = content
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const channels: LiveChannel[] = [];
  let pendingMeta: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("#EXTINF")) {
      pendingMeta = line;
    } else if (!line.startsWith("#") && pendingMeta) {
      const commaIdx = pendingMeta.lastIndexOf(",");
      const rawName = commaIdx >= 0 ? pendingMeta.slice(commaIdx + 1).trim() : "Canal Importado";
      const name = rawName || extractAttr(pendingMeta, "tvg-name") || `Canal ${channels.length + 1}`;
      const category = extractAttr(pendingMeta, "group-title") || "Importados";
      const tvgId = extractAttr(pendingMeta, "tvg-id") || undefined;
      const logoUrl = extractAttr(pendingMeta, "tvg-logo");
      const palette = PALETTES[channels.length % PALETTES.length];
      const words = name.split(/\s+/).filter(Boolean);
      const shortCode =
        words.length >= 2
          ? (words[0][0] + words[1][0]).toUpperCase()
          : name.slice(0, 3).toUpperCase();

      const quality: "4K" | "FHD" | "HD" = /4k|uhd/i.test(name)
        ? "4K"
        : /fhd|1080/i.test(name)
          ? "FHD"
          : "HD";

      channels.push({
        id: `${playlistId}-ch-${channels.length + 1}`,
        tvgId,
        number: String(200 + channels.length + 1),
        name,
        shortCode,
        category,
        streamUrl: line,
        logoUrl: logoUrl || undefined,
        accentFrom: palette[0],
        accentTo: palette[1],
        quality,
        playlistId,
        currentProgram: {
          id: `epg-${playlistId}-${channels.length}-now`,
          title: `Transmissão Ao Vivo · ${name}`,
          description: "Stream carregado da sua lista M3U importada. Vincule uma URL de EPG XMLTV para exibir a grade completa.",
          startTime: "16:00",
          endTime: "18:00",
          progress: 48,
          category,
        },
        nextPrograms: [
          {
            id: `epg-${playlistId}-${channels.length}-next1`,
            title: "Programação em Sequência",
            description: "Próxima atração programada no guia eletrônico.",
            startTime: "18:00",
            endTime: "19:30",
            progress: 0,
            category,
          },
        ],
      });

      pendingMeta = null;
    }
  }

  return channels;
}

export const SAMPLE_M3U_TEXT = `#EXTM3U
#EXTINF:-1 tvg-id="open.cinema" group-title="Abertos & Testes",Open Cinema 4K (Mux Test)
https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8
#EXTINF:-1 tvg-id="blender.sintel" group-title="Abertos & Testes",Blender Studio FHD (Sintel)
https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8
#EXTINF:-1 tvg-id="apple.bipbop" group-title="Abertos & Testes",Apple HLS Reference Stream
https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8
#EXTINF:-1 tvg-id="mux.tos" group-title="Documentários",Tears of Steel Showcase HD
https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8`;
