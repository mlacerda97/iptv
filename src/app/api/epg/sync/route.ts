import { NextRequest } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { getBootstrapData, saveEpgPrograms } from "@/lib/db";
import {
  buildSampleXmltvForNow,
  fetchAndParseXmltvUrl,
  parseXmltvContent,
} from "@/lib/epgParser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const user = getRequestUser(request);
    if (!user) return Response.json({ error: "Não autenticado." }, { status: 401 });

    const body = (await request.json()) as {
      mode?: "url" | "xml" | "demo";
      epgUrl?: string;
      xmlText?: string;
    };

    const mode = body.mode ?? (body.epgUrl ? "url" : "demo");

    if (mode === "demo") {
      const sampleXml = buildSampleXmltvForNow();
      const parsed = parseXmltvContent(sampleXml);
      saveEpgPrograms("demo-xmltv", parsed.programs);
      return Response.json({
        message: `Guia XMLTV de demonstração sincronizado! ${parsed.programs.length} programas ativos gravados no SQLite.`,
        programsIndexed: parsed.programs.length,
        bootstrap: getBootstrapData(user.id),
      });
    }

    if (mode === "xml") {
      const xmlText = body.xmlText?.trim();
      if (!xmlText) {
        return Response.json(
          { error: "Envie ou cole um conteúdo XMLTV válido." },
          { status: 400 }
        );
      }
      const parsed = parseXmltvContent(xmlText);
      if (parsed.programs.length === 0) {
        return Response.json(
          {
            error:
              "Nenhum programa dentro da janela atual (-4h a +36h) foi encontrado neste arquivo XMLTV.",
          },
          { status: 400 }
        );
      }
      saveEpgPrograms("xml-upload", parsed.programs);
      return Response.json({
        message: `XMLTV importado! ${parsed.programs.length} programas ativos indexados (de ${parsed.totalScanned} lidos).`,
        programsIndexed: parsed.programs.length,
        bootstrap: getBootstrapData(user.id),
      });
    }

    if (mode === "url") {
      const epgUrl = body.epgUrl?.trim();
      if (!epgUrl) {
        return Response.json(
          { error: "Informe a URL do guia XMLTV (.xml ou .xml.gz)." },
          { status: 400 }
        );
      }
      const parsed = await fetchAndParseXmltvUrl(epgUrl);
      if (parsed.programs.length === 0) {
        return Response.json(
          {
            error:
              "O XMLTV foi baixado, mas não há programas válidos na janela atual (-4h a +36h).",
          },
          { status: 400 }
        );
      }
      saveEpgPrograms(epgUrl, parsed.programs);
      return Response.json({
        message: `EPG sincronizado! ${parsed.programs.length} programas ativos indexados (de ${parsed.totalScanned} no arquivo).`,
        programsIndexed: parsed.programs.length,
        bootstrap: getBootstrapData(user.id),
      });
    }

    return Response.json({ error: "Modo de EPG inválido." }, { status: 400 });
  } catch (err) {
    console.error("[POST /api/epg/sync]", err);
    const msg =
      err instanceof Error ? err.message : "Erro ao sincronizar guia EPG XMLTV.";
    return Response.json({ error: msg }, { status: 400 });
  }
}
