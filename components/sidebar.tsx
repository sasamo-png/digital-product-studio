"use client";
import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Layers, PanelLeft, X, ArrowUpRight } from "lucide-react";
import { navItems } from "@/lib/navigation";
export function Sidebar() {
  const path = usePathname();
  const [open, set] = useState(false);
  return (
    <>
      <header className="mob">
        <button aria-label="Mostrar menú" onClick={() => set(true)}>
          <PanelLeft />
        </button>
        Digital Product Studio
      </header>
      {open && (
        <button
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-slate-900/30"
          onClick={() => set(false)}
        />
      )}
      <aside className={"rail " + (open ? "opened" : "")}>
        <Link href="/" onClick={() => set(false)} className="brand">
          <span>
            <Layers size={21} />
          </span>
          Digital Product
          <br />
          Studio
        </Link>
        {open && (
          <button className="absolute right-3 top-6" onClick={() => set(false)}>
            <X />
          </button>
        )}
        <nav>
          {navItems.map(({ title, href, icon: Icon }) => (
            <div key={href}>
              {href === "/" && <small>Espacio de trabajo</small>}
              {href === "/dashboard" && <small>Negocio</small>}
              {href === "/settings" && <small>Preferencias</small>}
              <Link
                onClick={() => set(false)}
                href={href}
                aria-current={path === href ? "page" : undefined}
              >
                <Icon size={17} />
                {title}
              </Link>
            </div>
          ))}
        </nav>
        <Link
          href="/inicio"
          onClick={() => set(false)}
          className="flex items-center gap-2 px-4 py-4 text-xs text-slate-400"
        >
          Guía de módulos <ArrowUpRight size={14} />
        </Link>
      </aside>
    </>
  );
}
