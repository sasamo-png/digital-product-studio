"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  AudioLines,
  Bot,
  Check,
  CirclePlus,
  Clock3,
  FileText,
  Globe,
  ImageIcon,
  MessagesSquare,
  Mic,
  Paperclip,
  Plus,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Video,
  X,
  Code2,
  Brain,
  Square,
  BookOpen,
} from "lucide-react";
import {
  labels,
  presets,
  modes,
  media,
  audioInput,
  type Mode,
  type Entry,
  type Item,
  type Message,
} from "@/lib/studio";
import { json, run, keyFor, examples } from "@/lib/studio-client";
import Art from "./studio-art";
import { Media, Answer } from "./outputs";
import { Connections } from "./connections";
import { Resources } from "./resources";
import type { Resource } from "@/lib/studio";
import { Flows } from "./flows";

const titles: Record<string, string> = {
  "": "Estudio IA",
  biblioteca: "Biblioteca",
  recursos: "Recursos IA",
  agentes: "Agentes y memoria",
  flujos: "Flujos de trabajo",
  conexiones: "Conexiones",
  academia: "Academia",
};
const tools = [
  ["Chat", MessagesSquare],
  ["Comparar", Scale],
  ["Imagen", ImageIcon],
  ["Vídeo", Video],
  ["Voz", AudioLines],
  ["PDF", FileText],
  ["Código", Code2],
] as const;
const cards = [
  ["Comparar", "Contrasta ideas", "Compara hasta 4 modelos"],
  ["Imagen", "Diseña una portada", "Crea o edita una imagen"],
  ["Voz", "Graba una locución", "Convierte un texto en voz"],
  ["Código", "Crea una miniapp", "Genera una página HTML"],
] as const;
type Product = {
  id: string;
  title: string;
  description?: string;
  niche?: string;
  price: number;
};
type Model = { id: string; name: string; outputs: string[] };
const direct = [
  "gpt-4.1-mini",
  "gpt-4.1",
  "gpt-4o-mini",
  "gpt-4o",
  "gpt-5-mini",
];
export type Save = (value: Entry | Item) => Promise<Item>;
export function StudioList({
  items,
  remove,
  edit,
}: {
  items: Item[];
  remove: (x: Item) => void;
  edit?: (x: Item) => void;
}) {
  return (
    <div className="list">
      {items.length === 0 && (
        <p className="hint">Aquí aparecerán los elementos que guardes.</p>
      )}
      {items.map((x) => (
        <div className="row" key={x.id}>
          <div className="line">
            <span className="tile">
              {x.kind === "chat" ? (
                <MessagesSquare />
              ) : x.kind === "memory" ? (
                <Brain />
              ) : (
                <Sparkles />
              )}
            </span>
            <div className="min-w-0 flex-1">
              {edit ? (
                <button
                  className="truncate max-w-full font-semibold"
                  onClick={() => edit(x)}
                >
                  {x.title}
                </button>
              ) : (
                <Link
                  className="block truncate font-semibold"
                  href={"/?id=" + x.id}
                  onClick={(e) => {
                    if (location.pathname === "/") {
                      e.preventDefault();
                      window.location.href = e.currentTarget.href;
                    }
                  }}
                >
                  {x.title}
                </Link>
              )}
              <small>
                {x.data.mode || labels[x.kind]} ·{" "}
                {new Date(x.updatedAt).toLocaleString("es-ES", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </small>
            </div>
            <button
              aria-label={"Eliminar " + x.title}
              onClick={() => remove(x)}
            >
              <Trash2 size={16} />
            </button>
          </div>
          {x.kind === "media" && (
            <Media mode={x.data.mode} url={"/api/studio?media=" + x.id} />
          )}
          {edit && <p className="hint">{x.data.body}</p>}
        </div>
      ))}
    </div>
  );
}
export default function Studio({ section }: { section: string }) {
  const [cloud, setCloud] = useState(false);
  const isCloud = useRef(false);
  const [resources, setResources] = useState<Resource[]>([]),
    [skill, setSkill] = useState("");
  const loadResources = useCallback(
    async () => setResources(await json("/api/resources")),
    [],
  );
  const [items, setItems] = useState<Item[]>([]),
    [products, setProducts] = useState<Product[]>([]),
    [google, setGoogle] = useState("");
  const [error, err] = useState(""),
    [sync, setSync] = useState("Conectando"),
    [busy, setBusy] = useState(""),
    [prompt, setPrompt] = useState(""),
    [product, setProduct] = useState("");
  const [mode, setMode] = useState<Mode>("Chat"),
    [model, setModel] = useState(direct[0]),
    [others, setOthers] = useState(["gpt-4.1"]);
  const [models, setModels] = useState<Model[]>([]),
    [messages, setMessages] = useState<Message[]>([]),
    [chat, setChat] = useState<Item>(),
    [url, setUrl] = useState("");
  const [temp, setTemp] = useState(false),
    [web, setWeb] = useState(false),
    [reason, setReason] = useState(false),
    [memory, setMemory] = useState(true),
    [agent, setAgent] = useState("");
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [draft, setDraft] = useState<Item>(),
    [title, name] = useState(""),
    [body, describe] = useState(""),
    [kind, classify] = useState<"agent" | "memory">("agent");
  const [file, attach] = useState<File>(),
    [voice, setVoice] = useState("coral"),
    [lang, setLang] = useState("es"),
    [dictating, listen] = useState(false);
  const stop = useRef<AbortController | null>(null),
    input = useRef<HTMLTextAreaElement>(null),
    loaded = useRef(false);
  const fail = useCallback(
    (e: unknown) =>
      err(
        e instanceof Error ? e.message : "No se pudo completar la operación.",
      ),
    [],
  );
  function choose(m: Mode, example = false) {
    setMode(m);
    setReason(false);
    setWeb(false);
    setUrl("");
    err("");
    attach(undefined);
    const next =
      m === "Imagen"
        ? "gpt-image-1"
        : m === "Vídeo"
          ? "google/veo-3.1"
          : m === "Voz"
            ? "openai"
            : media.includes(m) || m === "Transcribir"
              ? "eleven"
              : direct[0];
    setModel(next);
    setVoice(next === "eleven" ? "21m00Tcm4TlvDq8ikWAM" : "coral");
    if (example) setPrompt(examples[m] || "");
    input.current?.focus();
  }
  const refresh = useCallback(async () => {
    try {
      const {
        items: rows,
        google: client,
        cloud: remote,
      } = (await json("/api/studio")) as {
        items: Item[];
        google: string;
        cloud: boolean;
      };
      setItems(rows);
      setCloud(remote);
      isCloud.current = remote;
      setGoogle(client);
      setSync("Sincronizado");
      json("/api/products").then(setProducts).catch(fail);
      if (!loaded.current) {
        loaded.current = true;
        const params = new URLSearchParams(location.search);
        if (!section) {
          setAgent(params.get("agent") || "");
          setSkill(params.get("skill") || "");
        }
        const item = rows.find((x) => x.id === params.get("id"));
        if (item) {
          if (item.kind === "chat") {
            setChat(item);
            setMessages(item.data.messages || []);
            setProduct(item.data.product || "");
            setAgent(item.data.agent || "");
            setSkill(item.data.skill || "");
          }
          if (item.data.mode) choose(item.data.mode);
          if (item.kind === "media") setUrl("/api/studio?media=" + item.id);
        } else {
          const selected = modes.find((m) => m === params.get("modo"));
          if (selected) choose(selected, true);
          setProduct(params.get("producto") || "");
          if (params.has("texto")) setPrompt(params.get("texto") || "");
          const note = sessionStorage.getItem("dps.import");
          if (note && !section) {
            setPrompt(note);
            sessionStorage.removeItem("dps.import");
          }
        }
      }
    } catch {
      setSync("Sin conexión");
      err("No se pudo sincronizar la biblioteca. Comprueba la conexión.");
    }
  }, [section, fail]);
  useEffect(() => {
    const init = setTimeout(() => {
      void refresh();
      if (!section || section === "recursos" || section === "flujos")
        void loadResources().catch(fail);
      if (!section)
        json("/api/studio/models")
          .then(setModels)
          .catch(() => {});
    }, 0);
    const update = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(() => {
      if (!isCloud.current) update();
    }, 30000);
    window.addEventListener("focus", update);
    return () => {
      clearTimeout(init);
      clearInterval(timer);
      window.removeEventListener("focus", update);
      stop.current?.abort();
    };
  }, [refresh, section, fail, loadResources]);
  useEffect(
    () => () => {
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    },
    [url],
  );
  const save: Save = useCallback(async (value) => {
    const item = (await json("/api/studio", {
      method: "POST",
      body: JSON.stringify(value),
    })) as Item;
    setItems((all) => [item, ...all.filter((i) => i.id !== item.id)]);
    setSync("Sincronizado");
    return item;
  }, []);
  async function remove(x: Item) {
    if (!confirm("¿Eliminar «" + x.title + "» de todos los dispositivos?"))
      return;
    try {
      await json("/api/studio", {
        method: "DELETE",
        body: JSON.stringify({ id: x.id, revision: x.revision }),
      });
      setItems((a) => a.filter((i) => i.id !== x.id));
      if (x.id === draft?.id) edit();
    } catch (e) {
      fail(e);
    }
  }
  function edit(x?: Item) {
    setDraft(x);
    name(x?.title || "");
    describe(x?.data.body || "");
    classify(x?.kind === "memory" ? "memory" : "agent");
    window.scrollTo({ top: 0 });
  }
  const agents = [
    ...presets.map((x) => ({ ...x, id: x.title })),
    ...resources.filter((x) => x.kind === "agent"),
    ...items
      .filter((i) => i.kind === "agent")
      .map((x) => ({ id: x.id, title: x.title, body: x.data.body })),
  ];
  const selectedProduct = products.find((p) => p.id === product);
  const context = [
    agents.find((a) => a.id === agent)?.body,
    resources.find((x) => x.kind === "skill" && x.id === skill)?.body,
    (agent || skill) &&
      "Usa solo las herramientas realmente disponibles. Si falta una integración, indícalo y no simules acciones ni resultados.",
    selectedProduct && JSON.stringify(selectedProduct),
    memory &&
      items
        .filter((i) => i.kind === "memory")
        .map((i) => i.data.body)
        .join("\n"),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 32000);
  const isMedia = media.includes(mode),
    isAudio = audioInput.includes(mode),
    compare = mode === "Comparar",
    textMode = !isMedia && !isAudio;
  const selected = compare ? [model, ...others] : [model];
  const catalog =
    mode === "Vídeo"
      ? ["google/veo-3.1"]
      : mode === "Imagen"
        ? ["gpt-image-1", "google/gemini-2.5-flash-image"]
        : mode === "Voz"
          ? ["openai", "eleven"]
          : !textMode
            ? ["eleven"]
            : [
                ...direct,
                "anthropic/claude-sonnet-4.5",
                "google/gemini-2.5-flash",
                "deepseek/deepseek-chat",
                "x-ai/grok-4",
              ];
  const available = models.filter(
    (m) =>
      m.outputs.includes(
        mode === "Imagen" ? "image" : mode === "Vídeo" ? "video" : "text",
      ) && !catalog.includes(m.id),
  );
  async function persist(list: Message[]) {
    setMessages(list);
    if (temp) return;
    setBusy("Guardando…");
    const saved = await save({
      ...chat,
      kind: "chat",
      title: chat?.title || list[0].content.slice(0, 110),
      data: { messages: list, product, mode, agent, skill },
    });
    setChat(saved);
    history.replaceState(null, "", "/?id=" + saved.id);
  }
  async function send() {
    if (busy) return;
    err("");
    const promptText = prompt.trim() || (isAudio ? mode : "");
    if (!promptText) return err("Escribe una instrucción.");
    if (isAudio && !file) return err("Adjunta un audio o vídeo.");
    if (new Set(selected).size !== selected.length)
      return err("Selecciona modelos distintos para comparar.");
    for (const m of selected) {
      const [provider, , key] = keyFor(m);
      if (!key)
        return err("Configura tu clave de " + provider + " en Conexiones.");
    }
    if (
      textMode &&
      reason &&
      selected.some((m) => !m.includes("/") && !m.startsWith("gpt-5"))
    )
      return err(
        "Para razonar elige GPT-5 mini o modelos compatibles de OpenRouter.",
      );
    const ctl = new AbortController();
    stop.current = ctl;
    setBusy("Generando…");
    try {
      const src = file
        ? await new Promise<string>((ok, no) => {
            const reader = new FileReader();
            reader.onload = () => ok(String(reader.result));
            reader.onerror = no;
            reader.readAsDataURL(file);
          })
        : undefined;
      const group = Date.now();
      const history = messages
        .filter((m) => m.mode !== "Comparar" || m.winner || m.role === "user")
        .slice(-12);
      const results = await Promise.allSettled(
        selected.map(async (m) => ({
          model: m,
          ...(await run(
            {
              mode,
              model: m,
              prompt: promptText,
              context: textMode ? context : "",
              product,
              history: textMode ? history : [],
              file: src,
              reason: textMode && reason,
              web: textMode && web,
              temporary: temp,
              voice,
              language: lang,
            },
            ctl.signal,
            () => setBusy("Procesando multimedia…"),
          )),
        })),
      );
      const replies: Message[] = [];
      const failures: string[] = [];
      for (const r of results) {
        if (r.status === "rejected") {
          failures.push(r.reason.message);
          continue;
        }
        if (r.value.url) {
          setUrl(r.value.url);
          if (!temp) await refresh();
        }
        if (r.value.text)
          replies.push({
            role: "assistant",
            model: r.value.model,
            mode,
            content: r.value.text,
            group,
          });
      }
      if (failures.length) err(failures.join(" · "));
      if (replies.length)
        await persist([
          ...messages,
          { role: "user", mode, content: promptText, group },
          ...replies,
        ]);
      if (replies.length || !failures.length) {
        setPrompt("");
        attach(undefined);
      }
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  }
  function dictate() {
    type Speech = {
      lang: string;
      start: () => void;
      onresult: (e: { results: Array<Array<{ transcript: string }>> }) => void;
      onend: () => void;
      onerror: () => void;
    };
    const Rec = (
      window as unknown as { webkitSpeechRecognition?: new () => Speech }
    ).webkitSpeechRecognition;
    if (!Rec)
      return err("El dictado requiere un navegador compatible como Chrome.");
    const rec = new Rec();
    rec.lang = "es-ES";
    rec.onresult = (e) =>
      setPrompt((p) => p + " " + e.results[0][0].transcript);
    rec.onend = () => listen(false);
    rec.onerror = () => err("No se pudo acceder al dictado.");
    rec.start();
    listen(true);
  }
  function selectModel(m: string, idx: number) {
    if (!idx) {
      setModel(m);
      if (mode === "Voz")
        setVoice(m === "openai" ? "coral" : "21m00Tcm4TlvDq8ikWAM");
    } else setOthers((list) => list.map((v, i) => (i === idx - 1 ? m : v)));
  }
  const searched = items.filter(
    (i) =>
      ["chat", "media"].includes(i.kind) &&
      (!filter || i.data.mode === filter) &&
      (!product || i.data.product === product) &&
      [i.title, i.data.body, ...(i.data.messages?.map((m) => m.content) || [])]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const project = (
    <select
      aria-label="Producto"
      value={product}
      onChange={(e) => setProduct(e.target.value)}
    >
      <option value="">
        {section ? "Todos los productos" : "Sin producto"}
      </option>
      {products.map((p) => (
        <option key={p.id} value={p.id}>
          {p.title}
        </option>
      ))}
    </select>
  );
  return (
    <div className="studio">
      <div className="topline">
        <h1>{titles[section]}</h1>
        <div className="line">
          <small className="status">
            <i className={sync === "Sincronizado" ? "ok" : ""} />
            {cloud ? "Vercel · " : ""}
            {sync}
          </small>
          {!section && (
            <button
              className="soft"
              disabled={!!busy}
              onClick={() => {
                setMessages([]);
                setChat(undefined);
                setTemp(false);
                setMemory(true);
                setPrompt("");
                choose("Chat");
                history.replaceState(null, "", "/");
              }}
            >
              <Plus size={16} />
              Nuevo chat
            </button>
          )}
        </div>
      </div>
      {error && (
        <div role="alert">
          {error} <Link href="/conexiones">Conexiones</Link>
          <button aria-label="Cerrar aviso" onClick={() => err("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {!section && (
        <div className="desk">
          {!messages.length && !url && (
            <div className="welcome">
              <span>
                <Sparkles size={27} />
              </span>
              <h2>
                ¿Qué vamos a <em>crear hoy?</em>
              </h2>
              <p>De la primera idea al lanzamiento de tu producto.</p>
            </div>
          )}
          {messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="exchange">
                <p className="question">{m.content}</p>
                <div className="replies">
                  {messages
                    .filter(
                      (a) => a.role === "assistant" && a.group === m.group,
                    )
                    .map((a, j) => (
                      <Answer
                        key={j}
                        m={a}
                        vote={
                          a.mode === "Comparar" && !busy && (temp || !!chat)
                            ? () =>
                                persist(
                                  messages.map((q) =>
                                    q.group === a.group &&
                                    q.role === "assistant"
                                      ? { ...q, winner: q === a }
                                      : q,
                                  ),
                                )
                                  .catch(fail)
                                  .finally(() => setBusy(""))
                            : undefined
                        }
                      />
                    ))}
                </div>
              </div>
            ) : null,
          )}
          {url && <Media url={url} mode={mode} />}
          <div className="modes">
            {tools.map(([m, Icon]) => (
              <button
                disabled={!!busy}
                key={m}
                aria-pressed={mode === m}
                onClick={() => choose(m)}
              >
                <Icon size={16} />
                {m}
              </button>
            ))}
            <select
              disabled={!!busy}
              value={tools.some(([m]) => m === mode) ? "" : mode}
              aria-label="Más herramientas"
              onChange={(e) => choose(e.target.value as Mode)}
            >
              <option disabled value="">
                Más
              </option>
              {modes
                .filter((m) => !tools.some(([v]) => v === m))
                .map((m) => (
                  <option key={m}>{m}</option>
                ))}
            </select>
          </div>
          <div className="composer">
            <textarea
              aria-label="Mensaje"
              disabled={!!busy}
              ref={input}
              value={prompt}
              placeholder={
                mode === "Chat"
                  ? "Describe tu idea, escribe una pregunta o adjunta un archivo…"
                  : examples[mode] || "Adjunta un archivo para continuar"
              }
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            {file && (
              <button onClick={() => attach(undefined)} className="soft">
                {file.name}
                <X size={14} />
              </button>
            )}
            <div className="controls">
              <div className="line">
                {(textMode ||
                  isAudio ||
                  mode === "Imagen" ||
                  mode === "Vídeo") && (
                  <label className="clip" title="Adjuntar archivo">
                    <Paperclip size={18} />
                    <input
                      className="sr-only"
                      type="file"
                      aria-label="Adjuntar archivo"
                      accept={
                        isAudio
                          ? "audio/*,video/mp4,video/webm"
                          : "image/png,image/jpeg,image/webp" +
                            (textMode ? ",application/pdf" : "")
                      }
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f && f.size > 11500000)
                          return err("Máximo 11 MB por archivo.");
                        attach(f);
                      }}
                    />
                  </label>
                )}
                {textMode && (
                  <>
                    <button
                      title="Búsqueda web"
                      aria-pressed={web}
                      onClick={() => setWeb(!web)}
                    >
                      <Globe size={17} />
                      Web
                    </button>
                    <button
                      title="Razonamiento avanzado"
                      aria-pressed={reason}
                      onClick={() => {
                        if (!reason && !compare && !model.includes("/"))
                          setModel("gpt-5-mini");
                        setReason(!reason);
                      }}
                    >
                      <Brain size={17} />
                      Razonar
                    </button>
                  </>
                )}
              </div>
              <div className="line">
                <button
                  title="Dictar"
                  aria-pressed={dictating}
                  onClick={dictate}
                >
                  <Mic size={18} />
                </button>
                {busy ? (
                  <button onClick={() => stop.current?.abort()}>
                    <Square size={14} />
                    {busy}
                  </button>
                ) : (
                  <button className="send" aria-label="Enviar" onClick={send}>
                    <ArrowUp size={21} />
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="options">
            {selected.map((value, idx) => (
              <select
                key={idx}
                aria-label={"Modelo " + (idx + 1)}
                value={value}
                disabled={!!busy}
                onChange={(e) => selectModel(e.target.value, idx)}
              >
                {catalog.map((m) => (
                  <option value={m} key={m}>
                    {m === "eleven"
                      ? "ElevenLabs"
                      : m === "openai"
                        ? "OpenAI"
                        : m.includes("/")
                          ? m
                          : "OpenAI · " + m}
                  </option>
                ))}
                {(textMode || mode === "Imagen" || mode === "Vídeo") && (
                  <optgroup label="OpenRouter">
                    {available.map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            ))}
            {compare && (
              <>
                {selected.length < 4 && (
                  <button
                    aria-label="Añadir modelo"
                    onClick={() =>
                      setOthers([
                        ...others,
                        direct.find((m) => !selected.includes(m)) || direct[0],
                      ])
                    }
                  >
                    <CirclePlus size={17} />
                  </button>
                )}
                {others.length > 1 && (
                  <button onClick={() => setOthers(others.slice(0, -1))}>
                    Quitar
                  </button>
                )}
              </>
            )}
            {!textMode && project}
            {textMode && (
              <>
                <select
                  aria-label="Agente"
                  value={agent}
                  onChange={(e) => setAgent(e.target.value)}
                >
                  <option value="">Sin agente</option>
                  {agents.map((a, i) => (
                    <option key={i} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Habilidad"
                  value={skill}
                  onChange={(e) => setSkill(e.target.value)}
                >
                  <option value="">Sin habilidad</option>
                  {resources
                    .filter((x) => x.kind === "skill")
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                      </option>
                    ))}
                </select>
                <Link href="/recursos">Recursos IA</Link>
                {project}
                <label>
                  <input
                    type="checkbox"
                    checked={memory}
                    onChange={(e) => setMemory(e.target.checked)}
                  />{" "}
                  Memoria
                </label>
              </>
            )}
            {(mode === "Voz" || mode === "Cambiar voz") && (
              <input
                aria-label="Voz"
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
              />
            )}
            {mode === "Doblaje" && (
              <select
                aria-label="Idioma destino"
                value={lang}
                onChange={(e) => setLang(e.target.value)}
              >
                {["es", "en", "fr", "pt", "de", "it"].map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            )}
            {!messages.length && (
              <label>
                <input
                  type="checkbox"
                  checked={temp}
                  onChange={(e) => {
                    setTemp(e.target.checked);
                    if (e.target.checked) setMemory(false);
                  }}
                />{" "}
                Temporal
              </label>
            )}
            {temp && <small>Sin guardar</small>}
          </div>
          {compare && (
            <p className="hint">
              Cada modelo realiza una solicitud. La respuesta elegida se usará
              como contexto.
            </p>
          )}
          {!messages.length && !url && (
            <>
              <div className="heading">
                <h3>Ideas para empezar</h3>
                <Link href="/academia">
                  Ver ejemplos <ArrowUpRight size={14} />
                </Link>
              </div>
              <div className="prompts">
                {cards.map(([m, t, s], i) => (
                  <button
                    className="sample"
                    key={m}
                    disabled={!!busy}
                    onClick={() => choose(m, true)}
                  >
                    <Art id={i} />
                    <strong>{t}</strong>
                    <small>{s}</small>
                  </button>
                ))}
              </div>
              <div className="heading">
                <h3>
                  <Clock3 size={17} /> Actividad reciente
                </h3>
                <Link href="/biblioteca">
                  Ver todo <ArrowUpRight size={14} />
                </Link>
              </div>
              {searched.length ? (
                <StudioList items={searched.slice(0, 3)} remove={remove} />
              ) : (
                <p className="empty">
                  Tus conversaciones y creaciones se guardarán aquí.{" "}
                  <Link href="/conexiones">Configurar proveedores</Link>
                </p>
              )}
            </>
          )}
        </div>
      )}
      {section === "biblioteca" && (
        <>
          <div className="toolbar">
            <Search size={18} />
            <input
              placeholder="Buscar en el historial"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {project}
            <select
              aria-label="Tipo"
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">Todos los formatos</option>
              {modes.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
          <StudioList items={searched} remove={remove} />
        </>
      )}
      {section === "agentes" && (
        <>
          <div className="panel">
            <h2>
              <Bot /> {draft ? "Editar" : "Crear"}{" "}
              {kind === "memory" ? "memoria" : "agente"}
            </h2>
            <p className="hint">
              Los recuerdos se incluyen en los mensajes con Memoria activa.
              Evita datos sensibles.
            </p>
            <div className="toolbar">
              <select
                aria-label="Tipo de elemento"
                disabled={!!draft}
                value={kind}
                onChange={(e) => classify(e.target.value as "agent" | "memory")}
              >
                <option value="agent">Agente</option>
                <option value="memory">Memoria</option>
              </select>
              <input
                placeholder="Nombre"
                value={title}
                maxLength={120}
                onChange={(e) => name(e.target.value)}
              />
            </div>
            <textarea
              placeholder="Instrucciones o contexto de marca"
              value={body}
              onChange={(e) => describe(e.target.value)}
              maxLength={10000}
            />
            <div className="line">
              <button
                className="primary"
                onClick={() =>
                  save({ ...draft, kind, title, data: { body } })
                    .then(() => edit())
                    .catch(fail)
                }
              >
                <Check size={15} />
                Guardar
              </button>
              {draft && <button onClick={() => edit()}>Cancelar</button>}
            </div>
          </div>
          <StudioList
            items={items.filter(
              (x) => x.kind === "agent" || x.kind === "memory",
            )}
            edit={edit}
            remove={remove}
          />
          <h3>Agentes incluidos</h3>
          {presets.map((x) => (
            <p className="row" key={x.title}>
              <strong>{x.title}</strong> · {x.body}
            </p>
          ))}
        </>
      )}
      {section === "recursos" && (
        <Resources list={resources} reload={loadResources} fail={fail} />
      )}
      {section === "flujos" && (
        <Flows
          refresh={refresh}
          resources={resources}
          items={items.filter((x) => x.kind === "flow")}
          save={save}
          remove={remove}
          fail={fail}
        />
      )}
      {section === "conexiones" && <Connections client={google} />}
      {section === "academia" && (
        <>
          <div className="panel">
            <h2>
              <BookOpen />
              Tu primer lanzamiento
            </h2>
            <p>
              Conecta un proveedor, crea un producto y elígelo en el chat para
              dar contexto. Compara la propuesta con otro modelo, elige la mejor
              respuesta y guarda un PDF. Puedes encadenar estos pasos en Flujos
              de trabajo.
            </p>
            <div className="line">
              <Link href="/conexiones">Conectar IA</Link>
              <Link href="/product-builder">Crear producto</Link>
              <Link href="/flujos">Automatizar</Link>
            </div>
          </div>
          {Object.entries(examples).map(([m, v]) => (
            <Link
              key={m}
              className="row block"
              href={"/?modo=" + encodeURIComponent(m)}
            >
              <strong>{m} ↗</strong>
              <p>{v}</p>
            </Link>
          ))}
        </>
      )}
    </div>
  );
}
