import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { useApiKey } from "@/lib/use-api-key";
import { Plug } from "lucide-react";
const services = {
  Gmail: [
    "gmail.readonly gmail.compose",
    "Buscar correos",
    "Crear borrador",
    "Enviar correo",
  ],
  Drive: ["drive.file", "Listar archivos", "Crear archivo de texto"],
  Calendar: ["calendar.events", "Próximos eventos", "Crear evento"],
  YouTube: [
    "youtube",
    "Mis canales",
    "Mis listas",
    "Crear lista privada",
    "Añadir vídeo",
  ],
  Meet: [
    "meetings.space.created meetings.space.readonly",
    "Grabaciones",
    "Transcripciones",
    "Crear enlace",
  ],
  Sheets: [
    "spreadsheets",
    "Leer hoja",
    "Crear hoja",
    "Añadir fila",
    "Actualizar rango",
  ],
  Docs: [
    "documents",
    "Leer documento",
    "Crear documento",
    "Añadir texto",
    "Reemplazar texto",
  ],
  Slides: [
    "presentations",
    "Leer presentación",
    "Crear presentación",
    "Añadir diapositiva",
    "Reemplazar texto",
  ],
};
type Service = keyof typeof services;
type GIS = {
  accounts: {
    oauth2: {
      initTokenClient: (config: object) => { requestAccessToken: () => void };
      revoke: (token: string, cb: () => void) => void;
    };
  };
};
const gis = () =>
  (window as unknown as { google?: GIS }).google?.accounts.oauth2;
async function connect(client: string, app: Service): Promise<string> {
  if (!gis())
    await new Promise<void>((ok, no) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = () => ok();
      s.onerror = no;
      document.head.append(s);
    });
  return new Promise((ok, no) =>
    gis()
      ?.initTokenClient({
        client_id: client,
        include_granted_scopes: false,
        scope: services[app][0]
          .split(" ")
          .map((s) => "https://www.googleapis.com/auth/" + s)
          .join(" "),
        callback: (r: { access_token?: string }) =>
          r.access_token
            ? ok(r.access_token)
            : no(Error("Google no autorizó el acceso.")),
        error_callback: () => no(Error("Se canceló la conexión.")),
      })
      .requestAccessToken(),
  );
}
export function Connections({ client }: { client: string }) {
  const router = useRouter();
  const { hasKey } = useApiKey();
  const [app, choose] = useState<Service>("Gmail"),
    [index, setIndex] = useState(1),
    [token, auth] = useState(""),
    [id, identify] = useState(""),
    [title, name] = useState(""),
    [body, write] = useState(""),
    [out, result] = useState(""),
    [date, schedule] = useState(""),
    [msg, status] = useState("");
  const action = services[app][index],
    isRead =
      /^(Buscar|Listar|Leer|Próximos|Mis |Grabaciones|Transcripciones)/.test(
        action,
      );
  async function execute() {
    try {
      const key = id.match(/\/d\/([\w-]+)/)?.[1] || id;
      const ref = encodeURIComponent(key);
      if (
        !isRead &&
        !confirm(
          [
            app + " · " + action,
            id,
            title,
            body,
            date,
            "¿Confirmas esta operación en Google?",
          ]
            .filter(Boolean)
            .join("\n"),
        )
      )
        return;
      if (!token) throw Error("Conecta la aplicación antes de continuar.");
      const api = async (
        url: string,
        data?: object,
        method = "POST",
        plain = false,
      ) => {
        const r = await fetch("https://" + url, {
          method: data ? method : "GET",
          redirect: "error",
          headers: {
            Authorization: "Bearer " + token,
            ...(data
              ? { "Content-Type": plain ? "text/plain" : "application/json" }
              : {}),
          },
          body: data ? (plain ? body : JSON.stringify(data)) : undefined,
        });
        if (!r.ok)
          throw Error(
            "Google devolvió " +
              r.status +
              ". Revisa la autorización, el identificador y los campos.",
          );
        return r.json();
      };
      let data;
      if (app === "Gmail") {
        const base = "gmail.googleapis.com/gmail/v1/users/me/";
        if (isRead) {
          const r = await api(
            base + "messages?maxResults=5&q=" + encodeURIComponent(id),
          );
          data = await Promise.all(
            (r.messages || []).map((m: { id: string }) =>
              api(base + "messages/" + m.id + "?format=full").then((x) => ({
                from: x.payload.headers.find(
                  (v: { name: string }) => v.name === "From",
                )?.value,
                subject: x.payload.headers.find(
                  (v: { name: string }) => v.name === "Subject",
                )?.value,
                text: x.snippet,
              })),
            ),
          );
        } else {
          if (!/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(id))
            throw Error("Introduce un correo de destino.");
          const b64 = (t: string) =>
            btoa(
              Array.from(new TextEncoder().encode(t), (v) =>
                String.fromCharCode(v),
              ).join(""),
            );
          const raw = b64(
            "To: " +
              id +
              "\r\nSubject: =?UTF-8?B?" +
              b64(title) +
              "?=\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" +
              body,
          )
            .replaceAll("+", "-")
            .replaceAll("/", "_")
            .replace(/=+$/, "");
          data =
            index === 2
              ? await api(base + "drafts", { message: { raw } })
              : await api(base + "messages/send", { raw });
        }
      } else if (app === "Drive") {
        const base = "www.googleapis.com/drive/v3/files";
        if (key && !/^[\w-]+$/.test(key))
          throw Error("Indica el ID de carpeta.");
        const folder = key || "root";
        if (isRead)
          data = await api(
            base +
              "?q=" +
              encodeURIComponent(
                "'" + folder + "' in parents and trashed=false",
              ),
          );
        else {
          const created = await api(base, {
            name: title,
            parents: [folder],
            mimeType: "text/plain",
          });
          data = await api(
            "www.googleapis.com/upload/drive/v3/files/" +
              created.id +
              "?uploadType=media",
            {},
            "PATCH",
            true,
          );
        }
      } else if (app === "Calendar") {
        const base = "www.googleapis.com/calendar/v3/calendars/primary/events";
        const start = new Date(date || Date.now());
        data = isRead
          ? await api(
              base +
                "?singleEvents=true&orderBy=startTime&maxResults=15&timeMin=" +
                start.toISOString(),
            )
          : await api(base + "?sendUpdates=all", {
              summary: title,
              description: body,
              start: { dateTime: start.toISOString() },
              end: { dateTime: new Date(+start + 3600000).toISOString() },
              attendees: id ? [{ email: id }] : [],
            });
      } else if (app === "YouTube") {
        const base = "www.googleapis.com/youtube/v3/";
        data = isRead
          ? await api(
              base +
                (index === 1 ? "channels" : "playlists") +
                "?part=snippet&mine=true",
            )
          : index === 3
            ? await api(base + "playlists?part=snippet,status", {
                snippet: { title },
                status: { privacyStatus: "private" },
              })
            : await api(base + "playlistItems?part=snippet", {
                snippet: {
                  playlistId: key,
                  resourceId: { kind: "youtube#video", videoId: title },
                },
              });
      } else if (app === "Meet") {
        data = isRead
          ? await api(
              "meet.googleapis.com/v2/conferenceRecords/" +
                ref +
                (index === 1 ? "/recordings" : "/transcripts"),
            )
          : await api("meet.googleapis.com/v2/spaces", {});
      } else if (app === "Sheets") {
        const base = "sheets.googleapis.com/v4/spreadsheets",
          values =
            base +
            "/" +
            ref +
            "/values/" +
            encodeURIComponent(title || "A1:Z50");
        data = isRead
          ? await api(values)
          : index === 2
            ? await api(base, { properties: { title } })
            : await api(
                values +
                  (index === 3 ? ":append" : "") +
                  "?valueInputOption=RAW",
                { values: [body.split("|")] },
                index === 3 ? "POST" : "PUT",
              );
      } else {
        const docs = app === "Docs",
          base = docs
            ? "docs.googleapis.com/v1/documents"
            : "slides.googleapis.com/v1/presentations";
        data = isRead
          ? await api(base + "/" + ref)
          : index === 2
            ? await api(base, { title })
            : await api(base + "/" + ref + ":batchUpdate", {
                requests: [
                  index === 4
                    ? {
                        replaceAllText: {
                          containsText: { text: title, matchCase: true },
                          replaceText: body,
                        },
                      }
                    : docs
                      ? { insertText: { endOfSegmentLocation: {}, text: body } }
                      : {
                          createSlide: {
                            slideLayoutReference: { predefinedLayout: "BLANK" },
                          },
                        },
                ],
              });
      }
      result(JSON.stringify(data, null, 2).slice(0, 40000));
    } catch (e) {
      result((e as Error).message);
    }
  }
  return (
    <>
      <div className="panel">
        <h2>Proveedores de IA</h2>
        <p>
          OpenAI · {hasKey ? "Clave guardada" : "Sin conectar"} ·{" "}
          <Link href="/settings">Gestionar en Ajustes ↗</Link>
        </p>
        <p className="hint">
          OpenRouter ofrece otros modelos de texto, imagen y vídeo. ElevenLabs
          genera y transforma audio. Sus claves se guardan solo durante esta
          pestaña. Cada servicio factura el uso por separado.
        </p>
        {["router", "eleven"].map((k, i) => (
          <form
            className="toolbar"
            key={k}
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const key = String(new FormData(form).get("key")).trim();
              if (!key) return;
              sessionStorage.setItem("dps." + k, key);
              form.reset();
              status("Clave guardada para esta pestaña.");
            }}
          >
            <input
              type="password"
              name="key"
              autoComplete="off"
              placeholder={i ? "Clave de ElevenLabs" : "Clave de OpenRouter"}
            />
            <button className="soft">Guardar</button>
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem("dps." + k);
                status("Clave eliminada.");
              }}
            >
              Olvidar
            </button>
          </form>
        ))}
        <small role="status">{msg}</small>
      </div>
      <div className="panel">
        <h2>
          <Plug />
          Google Workspace y YouTube
        </h2>
        <p className="hint">
          Elige una aplicación y autoriza su acceso. Solo se lee al ejecutar.
          Revisa el contenido antes de pasarlo al chat.
        </p>
        <div className="toolbar">
          <select
            aria-label="Aplicación"
            value={app}
            onChange={(e) => {
              choose(e.target.value as Service);
              setIndex(1);
              auth("");
              result("");
              identify("");
              name("");
              write("");
            }}
          >
            {Object.keys(services).map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <select
            aria-label="Acción"
            value={index}
            onChange={(e) => {
              setIndex(+e.target.value);
              result("");
            }}
          >
            {services[app].slice(1).map((a, i) => (
              <option value={i + 1} key={a}>
                {a}
              </option>
            ))}
          </select>
          {token ? (
            <button
              onClick={() => {
                if (confirm("¿Revocar el acceso de esta aplicación en Google?"))
                  gis()?.revoke(token, () => {
                    auth("");
                    result("");
                  });
              }}
            >
              Desconectar
            </button>
          ) : (
            <button
              disabled={!client}
              className="soft"
              onClick={() =>
                connect(client, app)
                  .then(auth)
                  .catch(() => result("Google no autorizó el acceso."))
              }
            >
              Conectar
            </button>
          )}
        </div>
        {!client ? (
          <p>
            Falta el identificador OAuth de Google. Configura GOOGLE_CLIENT_ID
            en el servidor.
          </p>
        ) : (
          <>
            <input
              placeholder={
                app === "Gmail"
                  ? isRead
                    ? "Búsqueda de correo"
                    : "Correo del destinatario"
                  : app === "Calendar"
                    ? "Invitado opcional · se enviará invitación"
                    : app === "Drive"
                      ? "ID de carpeta opcional"
                      : app === "Meet"
                        ? "ID del registro de conferencia"
                        : "Enlace o ID del recurso"
              }
              value={id}
              onChange={(e) => identify(e.target.value)}
            />
            {app === "Calendar" && (
              <label>
                Inicio · evento de 1 hora{" "}
                <input
                  type="datetime-local"
                  value={date}
                  onChange={(e) => schedule(e.target.value)}
                />
              </label>
            )}
            <input
              placeholder={
                index === 4 && ["Docs", "Slides"].includes(app)
                  ? "Texto que se sustituirá"
                  : "Título, asunto, rango o ID de vídeo"
              }
              value={title}
              onChange={(e) => name(e.target.value)}
            />
            {!isRead && (
              <textarea
                placeholder="Contenido · separa columnas con |"
                value={body}
                onChange={(e) => write(e.target.value)}
              />
            )}
            <button className="primary" disabled={!token} onClick={execute}>
              {isRead ? action : "Revisar y confirmar"}
            </button>
            {out && (
              <>
                <pre>{out}</pre>
                <button
                  onClick={() => {
                    sessionStorage.setItem("dps.import", out);
                    router.push("/");
                  }}
                >
                  Preparar en el chat
                </button>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
