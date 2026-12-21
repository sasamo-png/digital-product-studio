import { useEffect, useState } from "react";
import { Server, History } from "lucide-react";
import { json } from "@/lib/studio-client";
import Link from "next/link";
type State = {
  linked?: boolean;
  cloud?: boolean;
  version?: number;
  synced?: boolean;
  online: boolean;
  enabled: boolean;
  keys: string[];
  heartbeat?: string;
  runs: {
    id: string;
    title: string;
    status: string;
    detail: string;
    started: string;
  }[];
};
export function Runner({
  fail,
  onState,
  refresh,
}: {
  fail: (e: unknown) => void;
  refresh: () => Promise<void>;
  onState: (v: boolean) => void;
}) {
  const [state, set] = useState<State>(),
    [key, enter] = useState(""),
    [id, provider] = useState("OpenAI"),
    [notice, say] = useState("");
  useEffect(() => {
    let version: number | undefined;
    let dead = false,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (dead) return;
      if (document.hidden) {
        timer = setTimeout(poll, 15000);
        return;
      }
      try {
        const value: State = await json("/api/automation");
        if (dead) return;
        set(value);
        if (version !== undefined && value.version !== version) void refresh();
        version = value.version;
        onState(value.enabled);
        if (!value.enabled) return;
      } catch {
        if (!dead) set(undefined);
      }
      if (!dead) timer = setTimeout(poll, 15000);
    }
    void poll();
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [onState, refresh]);
  async function save(secret: string | null) {
    if (
      secret === null &&
      !confirm(
        "¿Retirar la clave de " +
          id +
          " del ejecutor? Los flujos que dependan de ella se detendrán.",
      )
    )
      return;
    try {
      await json("/api/automation", {
        method: "POST",
        body: JSON.stringify({ id, secret }),
      });
      enter("");
      say(
        id + (secret ? " guardado para las automatizaciones." : " retirado."),
      );
      set(await json("/api/automation"));
    } catch (e) {
      fail(e);
    }
  }
  return (
    <div className="panel">
      <div className="toolbar">
        <Server size={18} />
        <strong>
          {!state
            ? "Comprobando el ejecutor…"
            : state.online
              ? "NAS en línea"
              : state.enabled
                ? "Esperando al NAS"
                : "Programación disponible en el NAS"}
        </strong>
        <small>
          {state?.heartbeat &&
            "Última señal · " + new Date(state.heartbeat).toLocaleString()}
        </small>
      </div>
      {state?.cloud && (
        <div className="hint">
          <p>
            {state.synced
              ? "Flujos sincronizados con el NAS."
              : "Esperando la próxima sincronización del NAS."}{" "}
            Los horarios y las ejecuciones manuales en el NAS funcionan con el
            ordenador apagado.
          </p>
          <p>
            Proveedores en el NAS ·{" "}
            {state.keys.join(", ") ||
              "Sin claves confirmadas. Plantilla funciona sin IA."}{" "}
            Las claves se configuran en el NAS.
          </p>
        </div>
      )}
      {state?.linked && (
        <small>
          {state.synced
            ? "Conectado a Vercel"
            : "Sincronización con Vercel pendiente"}
        </small>
      )}
      {state?.enabled && !state.cloud && (
        <details>
          <summary>
            Claves para ejecución automática ·{" "}
            {state.keys.join(", ") || "Sin configurar"}
          </summary>
          <p className="hint">
            Solo las claves que guardes aquí se almacenan cifradas para las
            tareas programadas. El botón «En este navegador» usa las claves de
            este navegador.
          </p>
          <div className="toolbar">
            <select
              aria-label="Proveedor para el NAS"
              value={id}
              onChange={(e) => {
                enter("");
                provider(e.target.value);
              }}
            >
              {["OpenAI", "ElevenLabs", "OpenRouter"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <input
              aria-label="Clave para el NAS"
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => enter(e.target.value)}
              placeholder="Clave de API"
            />
            <button
              className="soft"
              disabled={!key.trim()}
              onClick={() => save(key)}
            >
              Guardar clave
            </button>
            {state.keys.includes(id) && (
              <button onClick={() => save(null)}>Retirar clave</button>
            )}
          </div>
          <small role="status">{notice}</small>
        </details>
      )}
      {state?.enabled && (
        <details className="mt-3">
          <summary>
            <History className="inline" size={15} /> Historial del NAS ·{" "}
            {state?.runs.length || 0}
          </summary>
          {state?.runs.map((r) => (
            <div key={r.id} className="row toolbar">
              <strong>{r.title}</strong>
              <small>{new Date(r.started).toLocaleString()}</small>
              {r.status} · {r.detail}
            </div>
          ))}
          <Link href="/biblioteca">Ver resultados en Biblioteca</Link>
        </details>
      )}
    </div>
  );
}
