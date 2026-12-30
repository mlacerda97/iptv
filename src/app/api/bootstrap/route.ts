import { getBootstrapData } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = getBootstrapData();
    return Response.json(data, { status: 200 });
  } catch (err) {
    console.error("[GET /api/bootstrap]", err);
    return Response.json(
      { error: "Erro ao carregar dados do banco local." },
      { status: 500 }
    );
  }
}
