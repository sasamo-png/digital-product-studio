import { useEffect, useRef, useState } from "react";
import {
  GripVertical,
  ArrowDown,
  ArrowUp,
  Plus,
  Play,
  Trash2,
} from "lucide-react";
import {
  actions,
  entry,
  stepModel,
  renderStep,
  type Resource,
  type Step,
  type Item,
} from "@/lib/studio";
import { run, keyFor, download } from "@/lib/studio-client";
import { Runner } from "./runner";
import type { Save } from "./studio";
const start: Step[] = [
  {
    mode: "Chat",
    body: "Describe el cliente ideal y tres beneficios concretos de mi oferta.",
  },
  {
    mode: "PDF",
    body: "Convierte la propuesta anterior en un documento de ventas de una página.",
  },
];
export function Flows({
  resources,
  refresh,
  items,
  save,
  remove,
  fail,
}: {
  refresh: () => Promise<void>;
  resources: Resource[];
  items: Item[];
  save: Save;
  remove: (x: Item) => void;
  fail: (e: unknown) => void;
}) {
  const [enabled, setEnabled] = useState<boolean>();
  const [steps, set] = useState(start),
    [title, name] = useState("De la idea a la oferta"),
    [edit, select] = useState<Item>(),
    [when, schedule] = useState(""),
    [interval, repeat] = useState(0),
    [status, progress] = useState(""),
    [running, busy] = useState(false);
  const [saving, writing] = useState(false);
  async function submit(x?: Item, now = false) {
    if (saving) return;

    writing(true);
    try {
      const value = x || {
        ...edit,
        kind: "flow" as const,
        title,
        data: {
          steps,
          next: when ? new Date(when).toISOString() : undefined,
          interval: when ? interval : 0,
        },
      };
      const saved = await save({
        ...value,
        data: {
          ...value.data,
          immediate: now ? new Date().toISOString() : undefined,
        },
      });
      if (!x || edit?.id === x.id) fill();
      progress(
        now
          ? "En cola para el NAS. Sigue el resultado en el historial."
          : saved.data.next
            ? "Flujo programado en el NAS."
            : "Flujo guardado sin programación.",
      );
    } catch (e) {
      fail(e);
    } finally {
      writing(false);
    }
  }
  const lock = useRef(false),
    drag = useRef<number>(0),
    ctl = useRef<AbortController | null>(null);
  function transfer() {
    const parsed = entry.safeParse({ kind: "flow", title, data: { steps } });
    if (!parsed.success)
      return fail(Error("Revisa el nombre y las instrucciones de los pasos."));
    download(JSON.stringify(parsed.data, null, 2), "flujo-studio.json");
  }
  async function loadFlow(file: File) {
    if (file.size > 2000000) throw Error("Archivo demasiado grande.");
    const x = entry.safeParse(JSON.parse(await file.text()));
    if (!x.success || x.data.kind !== "flow")
      throw Error("El archivo no es un flujo válido.");
    fill();
    name(x.data.title);
    set(x.data.data.steps!);
    progress(
      "Borrador importado. Revisa las instrucciones y elige cuándo ejecutarlo antes de guardar.",
    );
  }
  function move(i: number, n: number) {
    const a = [...steps];
    a.splice(n, 0, ...a.splice(i, 1));
    set(a);
  }
  function fill(x?: Item) {
    select(x);
    set(x?.data.steps || start);
    name(x?.title || "Nuevo flujo");
    repeat(x?.data.interval || 0);
    const d = x?.data.next ? new Date(x.data.next) : null;
    schedule(
      d
        ? new Date(d.getTime() - d.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
        : "",
    );
  }
  async function execute(x: Item) {
    if (lock.current) return;
    lock.current = true;
    busy(true);
    const controller = new AbortController();
    ctl.current = controller;
    try {
      const steps = x.data.steps!;
      const model = stepModel;
      for (const s of steps) {
        if (s.mode === "Plantilla") continue;
        const [provider, , key] = keyFor(model(s));
        if (!key)
          throw Error(
            "Falta la clave de " +
              provider +
              ". Revisa Conexiones y vuelve a ejecutar.",
          );
      }
      let previous = "",
        file: string | undefined;
      for (const [i, s] of steps.entries()) {
        progress("Paso " + (i + 1) + " de " + steps.length + " · " + s.mode);
        const prompt = renderStep(s, previous, new Date());
        const result: import("@/lib/studio-client").Result =
          s.mode === "Plantilla"
            ? { text: prompt }
            : await run(
                {
                  mode: s.mode,
                  prompt,
                  model: model(s),
                  file: ["Chat", "Imagen", "Vídeo", "PDF"].includes(s.mode)
                    ? file
                    : undefined,
                },
                controller.signal,
              );
        file = undefined;
        if (result.text) {
          previous = result.text;
          await save({
            kind: "chat",
            title: (x.title + " · " + (i + 1)).slice(0, 150),
            data: {
              mode: s.mode === "Plantilla" ? "Chat" : s.mode,
              messages: [
                { role: "user", content: prompt, group: 1 },
                {
                  role: "assistant",
                  model: model(s),
                  content: previous,
                  mode: s.mode === "Plantilla" ? "Chat" : s.mode,
                  group: 1,
                },
              ],
            },
          });
        }
        if (result.url && s.mode === "Imagen" && i < steps.length - 1) {
          const blob = await (await fetch(result.url)).blob();
          file = await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result));
            r.onerror = reject;
            r.readAsDataURL(blob);
          });
        }
      }
      progress("Flujo completado. Resultados en Biblioteca.");
    } catch (e) {
      progress("Flujo detenido. Los pasos terminados siguen en Biblioteca.");
      fail(e);
    } finally {
      lock.current = false;
      busy(false);
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      const body = sessionStorage.getItem("dps.step");
      if (body) {
        set([{ mode: "Chat", body }]);
        name("Nuevo flujo");
        sessionStorage.removeItem("dps.step");
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => () => ctl.current?.abort(), []);
  return (
    <>
      <Runner refresh={refresh} fail={fail} onState={setEnabled} />
      <div className="panel">
        <div className="toolbar">
          <h2 className="flex-1">Diseña una secuencia</h2>
          <button className="soft" onClick={transfer}>
            Exportar flujo
          </button>
          <label className="soft">
            Importar flujo
            <input
              className="sr-only"
              type="file"
              accept=".json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void loadFlow(file).catch(fail);
              }}
            />
          </label>
        </div>
        <input
          aria-label="Nombre del flujo"
          value={title}
          onChange={(e) => name(e.target.value)}
        />
        <p className="hint">
          Arrastra los pasos o usa las flechas. Cada bloque recibe el último
          texto y, si es compatible, la imagen del paso anterior. Cada ejecución
          con IA consume saldo del proveedor.
        </p>
        {steps.map((s, i) => (
          <div
            key={i}
            draggable
            onDragStart={() => (drag.current = i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => move(drag.current, i)}
            className="step"
          >
            <div className="line">
              <GripVertical size={16} />
              {i + 1}
              <select
                aria-label={"Paso " + (i + 1)}
                value={s.mode}
                onChange={(e) =>
                  set(
                    steps.map((p, j) =>
                      i === j
                        ? { ...s, mode: e.target.value as Step["mode"] }
                        : p,
                    ),
                  )
                }
              >
                {actions.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <button
                aria-label="Subir paso"
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp size={15} />
              </button>
              <button
                aria-label="Bajar paso"
                disabled={i === steps.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown size={15} />
              </button>
              <button
                aria-label="Eliminar paso"
                disabled={steps.length < 2}
                onClick={() => set(steps.filter((_, j) => j !== i))}
              >
                <Trash2 size={15} />
              </button>
            </div>
            <select
              aria-label={"Añadir recurso al paso " + (i + 1)}
              value=""
              onChange={(e) => {
                const x = resources.find((r) => r.id === e.target.value);
                if (x)
                  set(
                    steps.map((p, j) =>
                      i === j
                        ? {
                            ...p,
                            body: [p.body, x.body].filter(Boolean).join("\n\n"),
                          }
                        : p,
                    ),
                  );
              }}
            >
              <option value="">Añadir instrucciones del catálogo…</option>
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} · {r.kind}
                </option>
              ))}
            </select>
            <textarea
              aria-label={"Instrucciones " + (i + 1)}
              value={s.body}
              onChange={(e) =>
                set(
                  steps.map((p, j) =>
                    i === j ? { ...s, body: e.target.value } : p,
                  ),
                )
              }
            />
          </div>
        ))}
        <button
          className="soft"
          disabled={steps.length >= 12}
          onClick={() => set([...steps, { mode: "Chat", body: "" }])}
        >
          <Plus size={16} />
          Añadir paso
        </button>
        {enabled && (
          <>
            <div className="toolbar">
              <label>
                Programar{" "}
                <input
                  type="datetime-local"
                  value={when}
                  onChange={(e) => schedule(e.target.value)}
                />
              </label>
              <select
                aria-label="Frecuencia"
                onChange={(e) => repeat(Number(e.target.value))}
                value={interval}
              >
                <option value="0">Una vez</option>
                <option value="60">Cada hora</option>
                <option value="1440">Cada día</option>
                <option value="10080">Cada semana</option>
              </select>
            </div>
            <p className="hint">
              El NAS ejecuta la programación con el ordenador apagado. Se
              recupera una sola ejecución vencida. El NAS consulta Vercel
              aproximadamente cada 24 segundos. Vacía la fecha para
              desprogramar. El modo Plantilla guarda texto sin IA y admite{" "}
              {"{{fecha}}"} y {"{{hora}}"} en UTC.
            </p>
          </>
        )}
        {enabled === false && (
          <p className="hint">
            Esta instalación no está enlazada al ejecutor del NAS.
          </p>
        )}
        <div className="toolbar">
          <button
            className="primary"
            disabled={saving}
            onClick={() => submit()}
          >
            {edit ? "Actualizar" : "Guardar flujo"}
          </button>
          {enabled && (
            <button
              className="soft"
              disabled={saving}
              onClick={() => submit(undefined, true)}
            >
              Guardar y ejecutar en NAS
            </button>
          )}
          {edit && <button onClick={() => fill()}>Nuevo</button>}
        </div>
      </div>
      <p role="status">
        {status}{" "}
        {running && (
          <button onClick={() => ctl.current?.abort()}>Detener</button>
        )}
      </p>
      {items.map((x) => (
        <div className="row toolbar" key={x.id}>
          <button onClick={() => fill(x)}>
            {x.title} · {x.data.steps?.length} pasos
          </button>
          {x.data.next &&
            "Siguiente · " + new Date(x.data.next).toLocaleString()}
          {enabled &&
            (x.data.immediate ? (
              <button disabled={saving} onClick={() => submit(x)}>
                Cancelar envío al NAS
              </button>
            ) : (
              <button
                className="soft"
                disabled={saving}
                onClick={() => submit(x, true)}
              >
                Ejecutar en NAS
              </button>
            ))}
          <button
            className="soft"
            disabled={running}
            onClick={() => execute(x)}
          >
            <Play size={14} />
            En este navegador
          </button>
          <button onClick={() => remove(x)}>Eliminar</button>
        </div>
      ))}
    </>
  );
}
