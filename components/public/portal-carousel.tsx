"use client";

import { useEffect, useRef } from "react";

const portals = [
  { name: "ComprasNet", alt: "Logo do portal ComprasNet", src: "/icons/portals/comprasnet.svg" },
  { name: "Portal de Compras Públicas", alt: "Logo do portal Portal de Compras Públicas", src: "/icons/portals/portal-de-compras.svg" },
  { name: "Licitanet", alt: "Logo do portal Licitanet", src: "/icons/portals/licitanet.svg" },
  { name: "BLL Compras", alt: "Logo do portal BLL Compras", src: "/icons/portals/bll.svg" },
  { name: "BNC", alt: "Logo do portal BNC", src: "/icons/portals/bnc.svg" },
  { name: "BBM Net", alt: "Logo do portal BBM Net", src: "/icons/portals/bbm-net.svg" },
  { name: "Licitações-e", alt: "Logo do portal Licitações-e", src: "/icons/portals/licitacoes-e.svg" },
  { name: "LicitaMais Brasil", alt: "Logo do portal LicitaMais Brasil", src: "/icons/portals/licita-mais-brasil.svg" },
  { name: "Banrisul", alt: "Logo do portal Banrisul", src: "/icons/portals/banrisul.svg" },
  { name: "Compras RS", alt: "Logo do portal Compras RS", src: "/icons/portals/compras-rs.svg" },
  { name: "e-LIC SC", alt: "Logo do portal e-LIC SC", src: "/icons/portals/e-lic.svg" },
  { name: "SIADES", alt: "Logo do portal SIADES", src: "/icons/portals/siades.svg" },
  { name: "Compras RJ", alt: "Logo do portal Compras RJ", src: "/icons/portals/compras-rj.svg" },
  { name: "Compras MT", alt: "Logo do portal Compras MT", src: "/icons/portals/compras-mt.svg" },
  { name: "Compras MG", alt: "Logo do portal Compras MG", src: "/icons/portals/compras-mg.svg" },
  { name: "e-Compras AM", alt: "Logo do portal e-Compras AM", src: "/icons/portals/e-compras-am.svg" },
  { name: "SISLOG", alt: "Logo do portal SISLOG", src: "/icons/portals/sislog.svg" },
  { name: "PE Integrado", alt: "Logo do portal PE Integrado", src: "/icons/portals/pe-integrado.svg" },
  { name: "FIRJAN", alt: "Logo do portal FIRJAN", src: "/icons/portals/firjan.svg" },
  { name: "SEST SENAT", alt: "Logo do portal SEST SENAT", src: "/icons/portals/sest-senat.svg" },
  { name: "FIERGS", alt: "Logo do portal FIERGS", src: "/icons/portals/fiergs.svg" },
  { name: "FIEMS", alt: "Logo do portal FIEMS", src: "/icons/portals/fiems.svg" },
  { name: "FIEMG", alt: "Logo do portal FIEMG", src: "/icons/portals/fiemg.svg" },
  { name: "FIEB", alt: "Logo do portal FIEB", src: "/icons/portals/fieb.svg" },
  { name: "FIESC", alt: "Logo do portal FIESC", src: "/icons/portals/fiesc.svg" },
  { name: "SFIEMT", alt: "Logo do portal SFIEMT", src: "/icons/portals/sfiemt.svg" },
  { name: "SFIEC", alt: "Logo do portal SFIEC", src: "/icons/portals/sfiec.svg" },
  { name: "SENAI CETIQT", alt: "Logo do portal SENAI CETIQT", src: "/icons/portals/senai-cetiqt.svg" },
  { name: "Itaipu", alt: "Logo do portal Itaipu", src: "/icons/portals/itaipu.svg" },
  { name: "Piracicaba", alt: "Logo do portal Piracicaba", src: "/icons/portals/piracicaba.svg" },
  { name: "Licitar Digital", alt: "Logo do portal Licitar Digital", src: "/icons/portals/licitar-digital.svg" },
  { name: "Compras BR", alt: "Logo do portal Compras BR", src: "/icons/portals/compras-br.svg" },
];

export function PortalCarousel() {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let raf: number;
    let pos = 0;
    const speed = 0.5;
    const tick = () => {
      pos -= speed;
      if (Math.abs(pos) >= el.scrollWidth / 2) pos = 0;
      el.style.transform = `translateX(${pos}px)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const doubled = [...portals, ...portals];

  return (
    <section className="w-full bg-bg-warm py-10 flex flex-col gap-6 items-center justify-center px-4 overflow-hidden">
      <p className="text-teal font-semibold text-sm tracking-[4px] uppercase opacity-70 w-full text-center">
        ENCONTRE LICITAÇÕES EM TODO O BRASIL
      </p>
      <div className="w-full overflow-hidden">
        <div
          ref={scrollRef}
          className="flex gap-8 items-center opacity-70 hover:opacity-100 transition-opacity"
        >
          {doubled.map((p, i) => (
            <div key={`${p.name}-${i}`} className="flex items-center gap-1 px-2 h-8 shrink-0">
              <div className="relative w-[30px] h-[30px] shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  alt={p.alt}
                  loading="lazy"
                  decoding="async"
                  className="object-contain"
                  style={{ position: "absolute", height: "100%", width: "100%", left: 0, top: 0, right: 0, bottom: 0, color: "transparent" }}
                  src={p.src}
                />
              </div>
              <span className="text-teal text-sm font-normal whitespace-nowrap">{p.name}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
