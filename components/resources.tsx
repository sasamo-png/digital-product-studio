import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  Braces,
  WandSparkles,
  Copy,
  X,
  FileDown,
  FileUp,
  ArrowRight,
} from "lucide-react";
import { json, download } from "@/lib/studio-client";
import type { Resource } from "@/lib/studio";

const names = { prompt: "Prompts", skill: "Habilidades", agent: "Agentes" };
const icons = { prompt: Braces, skill: WandSparkles, agent: Bot };
const normalize = (v: string) =>
  v.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export function Resources({
  list,
  reload,
  fail,
}: {
  list: Resource[];
  reload: () => Promise<void>;
  fail: (e: unknown) => void;
}) {
  const [kind, select] = useState<Resource["kind"]>("prompt"),
    [query, search] = useState(""),
    [filter, category] = useState(""),
    [item, view] = useState<Resource>(),
    [values, fill] = useState<Record<string, string>>({}),
    [notice, say] = useState("");
  const router = useRouter(),
    dialog = useRef<HTMLDialogElement>(null);
  const group = list.filter((i) => i.kind === kind);
  const filtered = group.filter(
    (i) =>
      (!filter || i.category === filter) &&
      normalize([i.title, i.category, i.body].join(" ")).includes(
        normalize(query),
      ),
  );
  const variables =
    kind === "prompt"
      ? Array.from(new Set(item?.body.match(/\[[^\]\n]{1,140}\]/g)))
      : [];
  const body =
    item?.body.replace(/\[[^\]\n]{1,140}\]/g, (k) => values[k] || k) || "";
  async function store(data: unknown) {
    const { count } = await json("/api/resources", {
      method: "POST",
      body: JSON.stringify(data),
    });
    await reload();
    say(count + " recursos nuevos. Los duplicados se han omitido.");
  }
  function applyResource(flow = false) {
    if (!item) return;
    if (flow || kind === "prompt")
      sessionStorage.setItem(flow ? "dps.step" : "dps.import", body);
    router.push(
      flow ? "/flujos" : kind === "prompt" ? "/" : "/?" + kind + "=" + item.id,
    );
  }
  return (
    <>
      <div className="toolbar">
        {(Object.keys(names) as Resource["kind"][]).map((k) => (
          <button
            key={k}
            className={kind === k ? "primary" : "soft"}
            aria-pressed={kind === k}
            onClick={() => {
              select(k);
              category("");
              search("");
              view(undefined);
            }}
          >
            {names[k]} · {list.filter((x) => x.kind === k).length}
          </button>
        ))}
        <label className="soft">
          <FileUp size={15} /> Importar JSON
          <input
            className="sr-only"
            type="file"
            accept=".json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                void f
                  .text()
                  .then((t) => store(JSON.parse(t)))
                  .catch(fail);
            }}
          />
        </label>
        <button
          disabled={!list.length}
          onClick={() =>
            download(JSON.stringify(list, null, 2), "recursos-studio.json")
          }
        >
          <FileDown size={16} /> Exportar
        </button>
      </div>
      <div className="toolbar">
        <input
          aria-label="Buscar recurso"
          className="flex-1"
          placeholder="Buscar por nombre o instrucciones…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Categoría"
          value={filter}
          onChange={(e) => category(e.target.value)}
        >
          <option value="">Todas las categorías</option>
          {[...new Set(group.map((x) => x.category).filter(Boolean))]
            .sort()
            .map((c) => (
              <option key={c}>{c}</option>
            ))}
        </select>
      </div>
      <p role="status" className="hint">
        {notice ||
          "Elige una ficha para revisar las instrucciones, usarlas en el chat o añadirlas como paso. Las integraciones externas requieren su propia conexión."}
      </p>
      {!filtered.length && (
        <p className="panel">
          {list.length
            ? "No hay resultados para este filtro."
            : "Importa un archivo JSON con una lista de recursos. Cada uno necesita kind (prompt, agent o skill), title y body."}
        </p>
      )}
      <div className="catalog">
        {filtered.map((x) => {
          const Icon = icons[x.kind];
          return (
            <button
              key={x.id}
              onClick={() => {
                view(x);
                fill({});
                dialog.current?.showModal();
              }}
            >
              <span>
                <Icon size={17} />
                {x.category || names[x.kind]} <small>{x.source}</small>
              </span>
              <strong>{x.title}</strong>
              <span>
                {x.example?.split("\nSalida")[0].replace(/^Entrada\s*/, "") ||
                  x.body}
              </span>
              <b>
                Ver recurso <ArrowRight size={14} />
              </b>
            </button>
          );
        })}
      </div>
      <dialog
        className="resource"
        ref={dialog}
        aria-label="Detalle del recurso"
      >
        {item && (
          <>
            <div className="toolbar">
              <h2 className="flex-1">{item.title}</h2>
              <button
                aria-label="Cerrar detalle"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            <p className="hint">
              {item.source} · {item.category || names[item.kind]}
            </p>
            {variables.map((k) => (
              <label key={k}>
                {k.slice(1, -1)}
                <input
                  value={values[k] || ""}
                  onChange={(e) => fill({ ...values, [k]: e.target.value })}
                />
              </label>
            ))}
            <pre>{body}</pre>
            {item.example && (
              <details>
                <summary>Ejemplo de uso</summary>
                <pre>{item.example}</pre>
              </details>
            )}
            <div className="toolbar">
              <button className="primary" onClick={() => applyResource()}>
                Usar en el chat
              </button>
              <button className="soft" onClick={() => applyResource(true)}>
                Crear flujo
              </button>
              <button
                onClick={() =>
                  navigator.clipboard
                    .writeText(body)
                    .then(() => {
                      say("Instrucciones copiadas.");
                      dialog.current?.close();
                    })
                    .catch(fail)
                }
              >
                <Copy size={15} /> Copiar
              </button>
              <button
                onClick={async () => {
                  if (!confirm("¿Eliminar este recurso del catálogo?")) return;
                  try {
                    await json("/api/resources?id=" + item.id, {
                      method: "DELETE",
                    });
                    dialog.current?.close();
                    await reload();
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                Eliminar
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
