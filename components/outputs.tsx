import Image from "next/image";
import { useState } from "react";
import { Copy, Download, Printer, Volume2, Trophy } from "lucide-react";
import { type Message, type Mode } from "@/lib/studio";
import { download } from "@/lib/studio-client";
export function Media({ url, mode }: { url: string; mode?: Mode }) {
  return (
    <div className="media">
      {mode === "Imagen" ? (
        <Image
          unoptimized
          width={1024}
          height={1024}
          style={{ height: "auto", width: "auto" }}
          src={url}
          alt="Resultado generado"
        />
      ) : mode === "Vídeo" || mode === "Doblaje" ? (
        <video controls src={url} />
      ) : (
        <audio controls src={url} />
      )}
      <a download={"estudio-" + mode} href={url}>
        <Download size={15} /> Descargar
      </a>
    </div>
  );
}
export function Answer({ m, vote }: { m: Message; vote?: () => void }) {
  const [copy, set] = useState("Copiar");
  const code = m.mode === "Código";
  const body = code
    ? m.content.replace(/^\s*```(?:html)?\s*|```\s*$/gi, "")
    : m.content;
  return (
    <article className={"answer " + (m.winner ? "won" : "")}>
      <strong>{m.model || "Estudio"}</strong>
      {code && (
        <iframe
          sandbox=""
          referrerPolicy="no-referrer"
          title="Vista previa estática"
          srcDoc={
            "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'\">" +
            body.replace(/<meta[^>]*>/gi, "")
          }
        />
      )}
      {code ? (
        <details>
          <summary>
            Ver código · scripts desactivados en la vista previa
          </summary>
          <pre>{body}</pre>
        </details>
      ) : (
        <p>{body}</p>
      )}
      <footer>
        {vote && (
          <button className="soft" onClick={vote}>
            <Trophy size={14} />
            {m.winner ? "Elegida" : "Elegir"}
          </button>
        )}
        <button
          title={copy}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(body);
              set("Copiado");
            } catch {
              set("Selecciona el texto para copiar");
            }
          }}
        >
          <Copy size={14} />
          {copy}
        </button>
        <button
          onClick={() => download(body, code ? "pagina.html" : "respuesta.txt")}
        >
          <Download size={14} />
          Guardar
        </button>
        {!code && (
          <>
            <button
              title="Leer en voz alta"
              onClick={() => {
                if (!window.speechSynthesis) return;
                if (speechSynthesis.speaking) speechSynthesis.cancel();
                else speechSynthesis.speak(new SpeechSynthesisUtterance(body));
              }}
            >
              <Volume2 size={15} />
            </button>
            <button
              title="Imprimir o guardar PDF"
              onClick={() => {
                const el = document.createElement("section");
                el.className = "print-sheet";
                el.textContent = body;
                document.body.appendChild(el);
                window.print();
                el.remove();
              }}
            >
              <Printer size={14} />
              PDF
            </button>
          </>
        )}
      </footer>
    </article>
  );
}
