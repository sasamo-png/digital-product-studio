import { exchange } from "@/lib/sync-cloud";
import { packet, SyncError, syncError } from "@/lib/sync-types";
import { jsonBodyErrorResponse, readJsonBody } from "@/lib/http";
import { validPeer } from "@/lib/peer";
export async function POST(req: Request) {
  if (!validPeer(req)) return new Response(null, { status: 403 });
  try {
    const body = packet.safeParse(await readJsonBody(req, 4200000));
    if (!body.success)
      return Response.json({ error: "Mensaje inválido." }, { status: 400 });
    return Response.json(await exchange(body.data));
  } catch (e) {
    return (
      jsonBodyErrorResponse(e) ??
      syncError(
        e instanceof SyncError
          ? e
          : new SyncError("Sincronización no disponible."),
      )
    );
  }
}
