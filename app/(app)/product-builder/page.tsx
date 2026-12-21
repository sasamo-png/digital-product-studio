"use client";
import { useState, useEffect } from "react";
import { json } from "@/lib/studio-client";
import Link from "next/link";
type Product = {
  id?: string;
  title: string;
  description: string;
  niche: string;
  price: number;
  type: string;
  status: string;
};
const empty = {
  title: "",
  description: "",
  niche: "",
  price: 0,
  type: "ebook",
  status: "draft",
};
export default function Products() {
  const [list, put] = useState<Product[]>([]),
    [draft, set] = useState<Product>(empty),
    [error, err] = useState("");
  useEffect(() => {
    json("/api/products")
      .then(put)
      .catch((e) => err(e.message));
  }, []);
  return (
    <div className="studio">
      <h1>Productos</h1>
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            err("");
            const item = await json("/api/products", {
              method: "POST",
              body: JSON.stringify(draft),
            });
            put([item, ...list.filter((p) => p.id !== item.id)]);
            set(empty);
          } catch (e) {
            err((e as Error).message);
          }
        }}
      >
        <h2>{draft.id ? "Editar producto" : "Nuevo producto"}</h2>
        <input
          required
          placeholder="Nombre del producto"
          value={draft.title}
          onChange={(e) => set({ ...draft, title: e.target.value })}
        />
        <textarea
          placeholder="Promesa, beneficios y público"
          value={draft.description || ""}
          onChange={(e) => set({ ...draft, description: e.target.value })}
        />
        <div className="toolbar">
          <input
            placeholder="Nicho"
            value={draft.niche || ""}
            onChange={(e) => set({ ...draft, niche: e.target.value })}
          />
          <label>
            Precio (€){" "}
            <input
              type="number"
              step=".01"
              min={0}
              value={draft.price}
              onChange={(e) => set({ ...draft, price: Number(e.target.value) })}
            />
          </label>
          <select
            aria-label="Formato"
            value={draft.type}
            onChange={(e) => set({ ...draft, type: e.target.value })}
          >
            {Object.entries({
              ebook: "Ebook",
              course: "Curso",
              template: "Plantilla",
              service: "Servicio",
              other: "Otro",
            }).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
          <select
            aria-label="Estado"
            value={draft.status}
            onChange={(e) => set({ ...draft, status: e.target.value })}
          >
            <option value="draft">Borrador</option>
            <option value="published">En venta</option>
            <option value="archived">Archivado</option>
          </select>
        </div>
        <div className="line">
          <button className="primary">Guardar producto</button>
          {draft.id && (
            <button type="button" onClick={() => set(empty)}>
              Cancelar
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
      {list.map((p) => (
        <div className="row toolbar" key={p.id}>
          <strong>{p.title}</strong>
          {p.price} €<button onClick={() => set(p)}>Editar</button>
          <Link href={"/?producto=" + p.id}>Abrir en el estudio ↗</Link>
        </div>
      ))}
    </div>
  );
}
