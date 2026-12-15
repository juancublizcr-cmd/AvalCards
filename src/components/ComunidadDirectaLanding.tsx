import { useState, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  Crown,
  Sparkles,
  Ticket,
  ArrowRight,
  ShieldCheck,
  ZoomIn,
  Flame,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Premio } from "@/lib/premios-types";
import type { Paquete } from "@/components/StickersModal";
import type { Sorteo, Config } from "@/lib/admin-store";
import carroImg from "@/assets/premio-carro.jpg";
import motoImg from "@/assets/premio-moto.jpg";
import multistradaImg from "@/assets/premio-multistrada.jpg";
import subaruImg from "@/assets/premio-subaru.jpg";
import efectivoImg from "@/assets/premio-efectivo.jpg";

interface Props {
  premios: Premio[];
  paquetes: Paquete[];
  sorteo: Sorteo;
  config: Config;
  progreso: {
    porcentajeReal: number;
    tokensVendidos: number;
    totalMetaTokens: number;
  };
  cuentaRegresiva: {
    d: number;
    h: number;
    m: number;
    s: number;
    terminado: boolean;
  };
  onSeleccionarPaquete: (paquete: Paquete) => void;
  onVerFicha: (premio: Premio) => void;
  onFotoZoom?: (foto: { url: string; titulo: string; nivel?: string }) => void;
  onCambiarAClasico?: () => void;
  onVerGarantia?: () => void;
}

function formatNumber(val: number | string): string {
  const num = Math.round(Number(val) || 0);
  return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const formatCRC = (val: number) => `₡${formatNumber(val)}`;

export function ComunidadDirectaLanding({
  premios,
  paquetes,
  sorteo,
  config,
  progreso,
  cuentaRegresiva,
  onSeleccionarPaquete,
  onVerFicha,
  onFotoZoom,
  onCambiarAClasico,
  onVerGarantia,
}: Props) {
  const metaMinimaSorteo = Number(config.porcentajeMinimoSorteo || sorteo.porcentajeMinimo || 80);

  // Podio seleccionado: 1 (Motos), 2 (Autos), 3 (Efectivo)
  const [podioActivo, setPodioActivo] = useState<1 | 2 | 3>(2);

  // En cada podio, cuál de las 2 opciones está seleccionada (0 o 1)
  const [opcionElegida, setOpcionElegida] = useState<number>(0);

  // Lightbox local para ampliar foto al hacer clic
  const [lightboxFoto, setLightboxFoto] = useState<{ url: string; titulo: string; nivel?: string } | null>(null);

  // Paquete de tokens seleccionado (por defecto 6 tokens ₡8.000)
  const [paqueteSeleccionado, setPaqueteSeleccionado] = useState<Paquete>(() => {
    return paquetes.find((p) => p.cantidad === 6) || paquetes[1] || paquetes[0] || { cantidad: 6, precio: 8000 };
  });

  // Mapear los premios dinámicos desde la base de datos con fotos de alta fidelidad
  const podioData = useMemo(() => {
    const p1List = premios.filter(
      (p) => p.nivel?.includes("1°") || p.nivel === "Premio Mayor" || (p.nivel as string) === "1° Lugar (A Elección)"
    );
    const p2List = premios.filter(
      (p) => p.nivel?.includes("2°") || p.nivel === "Segundo Premio" || (p.nivel as string) === "2° Lugar (A Elección)"
    );
    const p3List = premios.filter(
      (p) => p.nivel?.includes("3°") || p.nivel === "Tercer Premio" || (p.nivel as string) === "3° Lugar (Efectivo)"
    );

    const findByKw = (list: Premio[], kw: string) =>
      list.find((p) => (p.nombre || "").toLowerCase().includes(kw.toLowerCase()));

    // 1.er Lugar: Multistrada vs Panigale
    const pMulti = findByKw(p1List, "multistrada") || p1List[0];
    const pPani = findByKw(p1List, "panigale") || (p1List[1] !== pMulti ? p1List[1] : undefined);

    const limpiarImg = (img?: string, fallback = "") => {
      if (!img || img.includes("consola")) return fallback;
      return img;
    };

    const opciones1 = [
      {
        id: pMulti?.id || "ducati-multistrada",
        premioOriginal: pMulti,
        nombre: pMulti?.nombre || "Ducati Multistrada V4 RS",
        subtitulo: "Touring con ADN de MotoGP · Motor Stradale",
        descripcion: "Vehículo a escoger por el favorecido del 1° Lugar con traspaso notarial y marchamo incluidos.",
        imagen: limpiarImg(pMulti?.imagen, multistradaImg),
        origen: "ducati.com",
        tag: "Maxi-Trail RS",
      },
      {
        id: pPani?.id || "ducati-panigale",
        premioOriginal: pPani,
        nombre: pPani?.nombre || "Ducati Panigale V4 S 2025",
        subtitulo: "Superbike Desmosedici Stradale · 215.5 HP",
        descripcion: "Vehículo a escoger por el favorecido del 1° Lugar con traspaso notarial y marchamo incluidos.",
        imagen: limpiarImg(pPani?.imagen, motoImg),
        origen: "ducati.com",
        tag: "Deportiva Pura",
      },
    ];

    // 2.º Lugar: Subaru WRX STI vs Mercedes GLE
    const pSubaru = findByKw(p2List, "subaru") || findByKw(p2List, "impreza") || p2List[0];
    const pMercedes = findByKw(p2List, "mercedes") || findByKw(p2List, "gle") || (p2List[1] !== pSubaru ? p2List[1] : undefined);

    const opciones2 = [
      {
        id: pSubaru?.id || "subaru-wrx",
        premioOriginal: pSubaru,
        nombre: pSubaru?.nombre || "Subaru IMPREZA* 2017 wrx STI",
        subtitulo: "Boxer Turbo AWD · Edición Japonesa de Colección",
        descripcion: "Vehículo a escoger por el favorecido del 2° Lugar con traspaso notarial y marchamo incluidos.",
        imagen: limpiarImg(pSubaru?.imagen, subaruImg),
        origen: "subaru.cr",
        tag: "AWD TURBO",
      },
      {
        id: pMercedes?.id || "mercedes-gle",
        premioOriginal: pMercedes,
        nombre: pMercedes?.nombre || "Mercedes-Benz Clase GLE 2016",
        subtitulo: "SUV Premium Full Extras · Elegancia y Confort",
        descripcion: "Vehículo a escoger por el favorecido del 2° Lugar con traspaso notarial y marchamo incluidos.",
        imagen: limpiarImg(pMercedes?.imagen, carroImg),
        origen: "mercedes-benz.com",
        tag: "SUV DE LUJO",
      },
    ];

    // 3.er Lugar: ₡4,000,000 en Efectivo
    const pEfectivo = p3List[0];

    const opciones3 = [
      {
        id: pEfectivo?.id || "efectivo-4m",
        premioOriginal: pEfectivo,
        nombre: pEfectivo?.nombre || "₡4,000,000 en Efectivo",
        subtitulo: "Transferencia Bancaria Inmediata Libre de Impuestos",
        descripcion: "Premio oficial entregado formalmente.",
        imagen: limpiarImg(pEfectivo?.imagen, efectivoImg),
        origen: "avalcommunity.cr",
        tag: "EFECTIVO DIRECTO",
      },
    ];

    return {
      1: {
        tituloNivel: "1.er Lugar · Motos de Ensueño",
        badge: "🥇 1.er Lugar",
        resumen: "2 Motos Ducati",
        opciones: opciones1,
      },
      2: {
        tituloNivel: "2.º Lugar · Autos de Alta Gama",
        badge: "🥈 2.º Lugar",
        resumen: "Subaru vs GLE",
        opciones: opciones2,
      },
      3: {
        tituloNivel: "3.er Lugar · Efectivo Garantizado",
        badge: "🥉 3.er Lugar",
        resumen: "₡4M Efectivo",
        opciones: opciones3,
      },
    };
  }, [premios]);

  const podioActual = podioData[podioActivo];
  const opcionActual = podioActual.opciones[opcionElegida] || podioActual.opciones[0];
  const pct = Math.min(100, Math.max(0, Math.round(progreso.porcentajeReal || 0)));

  const abrirFotoEnGrande = () => {
    const foto = {
      url: opcionActual.imagen,
      titulo: opcionActual.nombre,
      nivel: podioActual.tituloNivel,
    };
    if (onFotoZoom) {
      onFotoZoom(foto);
    } else {
      setLightboxFoto(foto);
    }
  };

  return (
    <div className="min-h-screen bg-[#070708] text-zinc-100 font-sans selection:bg-amber-500 selection:text-black">
      
      {/* ─── 1. NAVBAR (EXACTO A TU CAPTURA) ─── */}
      <header className="border-b border-white/10 bg-[#070708]/90 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 group">
            <img
              src="/isotipo.png"
              alt="Aval Community CR"
              className="size-7 sm:size-8 object-contain shrink-0 group-hover:scale-105 transition-transform drop-shadow-[0_0_12px_rgba(245,158,11,0.35)]"
            />
            <div className="flex items-center gap-1.5">
              <span className="text-lg font-black tracking-wider text-amber-500">
                AVAL
              </span>
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest pl-1.5 border-l border-white/20">
                COMMUNITY
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-4 sm:gap-6 text-xs text-zinc-400 font-medium">
            <Link to="/" className="text-white font-bold hover:text-amber-400 transition-colors">
              Inicio
            </Link>
            <Link to="/validar" className="hover:text-white transition-colors flex items-center gap-1">
              <Ticket className="size-3.5 text-amber-400" />
              Validar Tokens
            </Link>
            <Link to="/admin" className="hover:text-amber-400 transition-colors hidden sm:inline">
              Consola
            </Link>
          </nav>
        </div>
      </header>

      {/* ─── 2. CONTENIDO PRINCIPAL CENTRADO (EXACTO A TU CAPTURA) ─── */}
      <main className="max-w-3xl mx-auto px-4 py-3 sm:py-4 space-y-3">
        
        {/* Encabezado */}
        <div className="text-left space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-amber-500/10 text-amber-400 border border-amber-500/30">
            <Sparkles className="size-3" /> OPORTUNIDAD ACTIVA · COMUNIDAD AVAL
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight uppercase leading-tight">
            TU PRÓXIMA GRAN OPORTUNIDAD
          </h1>
          <p className="text-xs text-zinc-400 leading-snug">
            Descubre los beneficios destacados. En cada lugar, <strong className="text-white">vos escogés cuál de los dos premios te llevás</strong> como miembro oficial de Aval Community.
          </p>
        </div>

        {/* Selector de Podio (1°, 2°, 3° Lugar) */}
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((lvl) => {
            const isActive = podioActivo === lvl;
            const d = podioData[lvl as 1 | 2 | 3];
            const activeClasses =
              lvl === 1
                ? "bg-gradient-to-b from-amber-300 via-amber-400 to-yellow-500 text-black border-amber-200 shadow-[0_6px_24px_rgba(245,158,11,0.4)] -translate-y-0.5"
                : lvl === 2
                ? "bg-gradient-to-b from-zinc-100 via-zinc-300 to-zinc-400 text-black border-white/80 shadow-[0_6px_22px_rgba(255,255,255,0.25)] -translate-y-0.5"
                : "bg-gradient-to-b from-emerald-300 via-emerald-400 to-teal-500 text-black border-emerald-200 shadow-[0_6px_22px_rgba(16,185,129,0.35)] -translate-y-0.5";
            const inactiveClasses =
              lvl === 1
                ? "bg-gradient-to-b from-amber-500/[0.08] to-zinc-950 text-zinc-300 border-amber-500/25 hover:border-amber-400/60 hover:text-amber-200 hover:-translate-y-0.5"
                : lvl === 2
                ? "bg-gradient-to-b from-white/[0.06] to-zinc-950 text-zinc-300 border-white/15 hover:border-zinc-300/50 hover:text-white hover:-translate-y-0.5"
                : "bg-gradient-to-b from-emerald-500/[0.08] to-zinc-950 text-zinc-300 border-emerald-500/25 hover:border-emerald-400/60 hover:text-emerald-200 hover:-translate-y-0.5";

            return (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  setPodioActivo(lvl as 1 | 2 | 3);
                  setOpcionElegida(0);
                }}
                className={`relative overflow-hidden py-2 px-2 rounded-xl text-xs font-black transition-all duration-300 cursor-pointer border flex flex-col items-center justify-center gap-0.5 ${
                  isActive ? activeClasses : inactiveClasses
                }`}
              >
                {isActive && (
                  <>
                    <span className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent" />
                    <span className="animate-aval-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent" />
                  </>
                )}
                <span className="relative z-10 flex items-center gap-1">
                  {d.badge}
                </span>
                <span className="relative z-10 text-[10px] font-semibold opacity-90">{d.resumen}</span>
              </button>
            );
          })}
        </div>

        {/* Sección "EN ESTE LUGAR TENÉS 2 OPCIONES PARA ELEGIR" (Sin foto miniatura para que suba y quede en 1 pantalla) */}
        {podioActual.opciones.length > 1 ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs px-1">
              <span className="text-amber-400 font-bold uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Crown className="size-3.5" /> EN ESTE LUGAR TENÉS 2 OPCIONES PARA ELEGIR:
              </span>
              <span className="text-zinc-500 text-[10px]">Toca para cambiar la vista</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {podioActual.opciones.map((opc, idx) => {
                const isSelected = opcionElegida === idx;
                return (
                  <button
                    key={opc.id}
                    type="button"
                    onClick={() => setOpcionElegida(idx)}
                    className={`rounded-2xl p-2.5 text-left transition-all cursor-pointer border flex flex-col justify-between relative overflow-hidden group ${
                      isSelected
                        ? "bg-zinc-900 border-amber-500 ring-2 ring-amber-500/40 shadow-xl shadow-amber-500/10 scale-[1.01]"
                        : "bg-zinc-950 border-white/10 hover:border-white/20 opacity-75 hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-black uppercase text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                        OPCIÓN {idx === 0 ? "A" : "B"}
                      </span>
                      {isSelected ? (
                        <CheckCircle2 className="size-4 text-amber-400" />
                      ) : (
                        <span className="text-[10px] text-zinc-500 group-hover:text-zinc-300">Elegir</span>
                      )}
                    </div>

                    <div className="mt-1.5">
                      <div className="font-black text-xs sm:text-sm text-white leading-tight">
                        {opc.nombre}
                      </div>
                      <div className="text-[10px] text-zinc-400 mt-0.5 line-clamp-1">
                        {opc.subtitulo}
                      </div>
                    </div>

                    <div className="mt-1.5 pt-1 border-t border-white/5 flex items-center justify-between text-[10px]">
                      <span className="text-[9px] uppercase tracking-wider font-bold text-amber-400">{opc.tag}</span>
                      <span className="text-[9px] text-zinc-500">Traspaso y marchamo</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Visor Fotográfico Cinemático - 100% visible sin recorte y clic para ampliar */}
        <div
          onClick={abrirFotoEnGrande}
          className="relative rounded-2xl overflow-hidden border border-white/15 bg-black group shadow-2xl cursor-zoom-in select-none"
        >
          <div className="w-full aspect-[16/10] sm:aspect-[16/9] flex items-center justify-center bg-gradient-to-b from-[#111115] via-[#09090b] to-black overflow-hidden p-1.5 sm:p-2">
            <img
              src={opcionActual.imagen}
              alt={opcionActual.nombre}
              className="size-full object-contain object-center group-hover:scale-105 transition-transform duration-500 drop-shadow-[0_15px_35px_rgba(0,0,0,0.9)]"
            />
          </div>

          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 pointer-events-none">
            <span className="px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono text-zinc-300 bg-black/80 backdrop-blur-md border border-white/20">
              {opcionActual.origen}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold text-amber-400 bg-amber-500/20 backdrop-blur-md border border-amber-500/40">
              {opcionActual.tag}
            </span>
          </div>

          <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-full bg-black/85 px-2.5 py-1 text-[10px] sm:text-xs font-semibold text-zinc-200 border border-white/20 backdrop-blur shadow-md group-hover:bg-amber-500 group-hover:text-black transition-colors pointer-events-none">
            <ZoomIn className="size-3 sm:size-3.5" /> Tocar para ampliar
          </div>

          {opcionActual.premioOriginal && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onVerFicha(opcionActual.premioOriginal as Premio);
              }}
              className="absolute top-2.5 right-2.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl bg-black/80 hover:bg-white text-zinc-300 hover:text-black border border-white/20 text-[10px] sm:text-[11px] font-bold flex items-center gap-1 backdrop-blur-md transition-all cursor-pointer shadow-lg z-10"
            >
              <Sparkles className="size-3 text-amber-400" /> Ver Ficha
            </button>
          )}
        </div>

        {/* Título del Vehículo / Premio Activo */}
        <div className="text-left space-y-1 pt-0.5">
          <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight">
            {opcionActual.nombre}
          </h2>
          <p className="text-xs text-amber-400 font-semibold">
            {podioActual.tituloNivel}
            {podioActivo !== 3 ? " · Entrega con traspaso notarial y marchamo incluidos" : ""}
          </p>
          <p className="text-xs text-zinc-400 leading-relaxed pt-0.5">
            {opcionActual.descripcion}
          </p>
        </div>

        {/* Progreso de la Dinámica */}
        <div className="rounded-xl border border-white/10 bg-zinc-950 p-2.5 text-left space-y-1.5">
          <div className="text-xs font-semibold text-zinc-400">
            Progreso de la dinámica
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium">Participaciones de la comunidad</span>
            <span className="font-mono font-black text-amber-400">{pct}% cubierto</span>
          </div>
          <div className="h-1.5 w-full bg-zinc-900 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full transition-all duration-700 shadow-[0_0_10px_rgba(245,158,11,0.6)]"
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono pt-0.5">
            <span>Sorteo oficial con la Junta de Protección Social (JPS)</span>
            <span>{sorteo.fecha || "18 Dic 2026"}</span>
          </div>
        </div>

        {/* Selector de Paquetes de Tokens */}
        <div className="text-left space-y-2 pt-0.5">
          <div>
            <h3 className="text-xs font-black text-white uppercase tracking-wider">
              Elige tu paquete de tokens
            </h3>
            <p className="text-[11px] text-zinc-400">
              Selecciona cuántos tokens deseas adquirir para respaldar la comunidad y participar.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-2">
            {paquetes.slice(0, 4).map((p, idx) => {
              const isSelected = paqueteSeleccionado.cantidad === p.cantidad;
              const esPopular = p.popular || p.cantidad === 6;
              const esVip = p.cantidad >= 24;
              const tagTexto = p.tag || (p.cantidad === 6 ? (config.paqueteTagBest || "EL MEJOR · MÁS VENDIDO") : (config.paqueteTagPopular || "MÁS VENDIDO"));
              const subBadge =
                p.cantidad <= 3
                  ? "Inicio"
                  : p.cantidad === 6
                  ? "2x Chances"
                  : p.cantidad === 12
                  ? "⚡ 4x Chances"
                  : `👑 ${Math.max(2, Math.round(p.cantidad / 3))}x Chances`;

              return (
                <button
                  key={p.cantidad}
                  type="button"
                  onClick={() => setPaqueteSeleccionado(p)}
                  className={`group relative rounded-2xl p-4 sm:p-5 text-left transition-all duration-300 cursor-pointer border flex flex-col justify-between ${
                    isSelected
                      ? "-translate-y-1 border-amber-400 bg-gradient-to-b from-amber-500/20 via-amber-950/20 to-zinc-950 ring-2 ring-amber-400/60 shadow-[0_12px_30px_rgba(245,158,11,0.22)]"
                      : esVip
                      ? "border-amber-500/25 bg-gradient-to-b from-amber-500/[0.06] via-zinc-950 to-zinc-950 hover:-translate-y-0.5 hover:border-amber-400/50 hover:shadow-[0_8px_20px_rgba(245,158,11,0.12)]"
                      : "border-white/10 bg-gradient-to-b from-zinc-900/60 to-zinc-950 hover:-translate-y-0.5 hover:border-amber-500/40 hover:bg-zinc-900/80"
                  }`}
                >
                  {/* Brillo superior + marca de agua sutil dentro de la tarjeta */}
                  <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
                    {isSelected && (
                      <div className="absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-amber-300 to-transparent" />
                    )}
                    <div
                      className={`absolute -bottom-3 -right-3 transition-all duration-300 ${
                        isSelected
                          ? "text-amber-400/15 scale-110 -rotate-12"
                          : "text-white/[0.04] group-hover:text-amber-400/10 group-hover:-rotate-6"
                      }`}
                    >
                      {esVip ? <Crown className="size-20" /> : <Ticket className="size-20" />}
                    </div>
                  </div>

                  {esPopular && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 px-2.5 py-0.5 text-[9px] sm:text-[10px] font-black text-black shadow-[0_4px_14px_rgba(245,158,11,0.45)] flex items-center gap-1 whitespace-nowrap uppercase tracking-wider z-10 animate-pulse" style={{ animationDuration: "2.8s" }}>
                      <Flame className="size-2.5 fill-black text-black" /> {tagTexto}
                    </span>
                  )}

                  {/* Fila superior: Número + Check / Mini-etiqueta */}
                  <div className="relative z-10">
                    <div className="flex items-start justify-between gap-1">
                      <div
                        className={`font-display text-4xl sm:text-5xl font-black leading-none bg-gradient-to-b bg-clip-text text-transparent transition-all ${
                          isSelected
                            ? "from-amber-200 via-amber-400 to-yellow-600 drop-shadow-[0_2px_10px_rgba(245,158,11,0.35)]"
                            : "from-amber-300 via-amber-500 to-amber-600 group-hover:from-amber-200 group-hover:to-amber-500"
                        }`}
                      >
                        {p.cantidad}
                      </div>

                      {isSelected ? (
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-black shadow-sm">
                          <CheckCircle2 className="size-3.5 stroke-[2.75]" />
                        </span>
                      ) : (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-tight border ${
                            esVip
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                              : idx === 2
                              ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                              : "border-white/10 bg-white/[0.04] text-zinc-400"
                          }`}
                        >
                          {subBadge}
                        </span>
                      )}
                    </div>

                    <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-zinc-400 mt-2 leading-tight">
                      {config.paquetesTokensLabel || "Tokens Digitales Oficiales"}
                    </div>
                  </div>

                  <div className="relative z-10 mt-4 flex items-baseline justify-between gap-1">
                    <span className={`text-xl sm:text-2xl font-black font-mono tracking-tight transition-colors ${isSelected ? "text-amber-100" : "text-white"}`}>
                      {`₡${formatNumber(p.precio)}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Botón Dorado Gigante: PARTICIPAR AHORA */}
          <Button
            type="button"
            size="lg"
            onClick={() => onSeleccionarPaquete(paqueteSeleccionado)}
            className="relative overflow-hidden w-full h-13 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 hover:from-amber-400 hover:via-yellow-300 hover:to-amber-500 text-black font-black text-base shadow-[0_10px_30px_rgba(245,158,11,0.35)] transition-all cursor-pointer hover:scale-[1.01] active:scale-[0.99] tracking-wider uppercase mt-1"
          >
            {/* Fondo animado estilo confeti / partículas flotantes + destello */}
            <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <span className="animate-aval-shimmer absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent" />
              {[
                { left: "6%", top: "65%", w: "6px", h: "6px", r: "2px", c: "bg-white/50", dur: "3.4s", delay: "0s" },
                { left: "14%", top: "40%", w: "10px", h: "3px", r: "99px", c: "bg-amber-950/25", dur: "4.2s", delay: "0.6s" },
                { left: "24%", top: "75%", w: "5px", h: "5px", r: "1px", c: "bg-orange-700/35", dur: "3.8s", delay: "1.2s" },
                { left: "34%", top: "55%", w: "8px", h: "3px", r: "99px", c: "bg-white/55", dur: "4.5s", delay: "0.3s" },
                { left: "44%", top: "70%", w: "6px", h: "6px", r: "2px", c: "bg-yellow-100/60", dur: "3.6s", delay: "1.8s" },
                { left: "56%", top: "50%", w: "9px", h: "3px", r: "99px", c: "bg-amber-950/20", dur: "4.1s", delay: "0.9s" },
                { left: "66%", top: "75%", w: "5px", h: "5px", r: "1px", c: "bg-white/50", dur: "3.5s", delay: "1.5s" },
                { left: "76%", top: "45%", w: "8px", h: "3px", r: "99px", c: "bg-orange-800/30", dur: "4.3s", delay: "0.2s" },
                { left: "86%", top: "70%", w: "6px", h: "6px", r: "2px", c: "bg-white/55", dur: "3.7s", delay: "1.1s" },
                { left: "93%", top: "55%", w: "5px", h: "5px", r: "1px", c: "bg-amber-950/25", dur: "4.0s", delay: "2.1s" },
              ].map((p, i) => (
                <span
                  key={i}
                  className={`animate-aval-confetti absolute ${p.c}`}
                  style={{
                    left: p.left,
                    top: p.top,
                    width: p.w,
                    height: p.h,
                    borderRadius: p.r,
                    ["--dur" as any]: p.dur,
                    ["--delay" as any]: p.delay,
                  }}
                />
              ))}
            </span>

            <span className="relative z-10 inline-flex items-center gap-2">
              PARTICIPAR AHORA · {formatCRC(paqueteSeleccionado.precio)}
              <ArrowRight className="size-5" />
            </span>
          </Button>

          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-zinc-400">
            <span className="inline-flex items-center justify-center rounded bg-amber-500/15 border border-amber-500/40 px-1.5 py-0.5 text-[10px] font-black text-amber-400 leading-none">
              +18
            </span>
            <span className="font-semibold text-zinc-300">Exclusivo mayores de edad</span>
            <span className="text-zinc-600">·</span>
            <span className="text-zinc-500">
              Acepta SINPE Móvil y Tarjeta.{" "}
              <Link to="/terminos" className="underline hover:text-zinc-300">
                Condiciones y reglamento
              </Link>{" "}
              y{" "}
              <Link to="/privacidad" className="underline hover:text-zinc-300">
                privacidad
              </Link>
              .
            </span>
          </div>

          {/* Tarjetas de Transparencia y Respaldo / Garantía de Cumplimiento */}
          {config.mostrarTarjetasGarantia !== false && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2">
              {/* Tarjeta 1: Cierre Inmediato */}
              <div className="rounded-2xl border border-emerald-500/30 bg-[#07130c]/90 p-4 sm:p-5 space-y-2 shadow-lg">
                <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-black uppercase tracking-wider">
                  <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
                  <span>{config.garantia1Badge || `SI LLEGAMOS AL ${metaMinimaSorteo}%`}</span>
                </div>
                <h4 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  {config.garantia1Titulo || "Cierre Inmediato del Evento"}
                </h4>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  {config.garantia1Desc ||
                    `Al alcanzar el ${metaMinimaSorteo}% de la meta o más, la edición se cierra y los ganadores se definen oficialmente con la Emisión Oficial de la JPS más cercana.`}
                </p>
              </div>

              {/* Tarjeta 2: Garantía de Cumplimiento */}
              <div
                onClick={() => onVerGarantia?.()}
                className="rounded-2xl border border-amber-500/40 bg-[#130f06]/90 p-4 sm:p-5 space-y-2 shadow-lg cursor-pointer hover:border-amber-500/70 transition-all group"
                role="button"
                tabIndex={0}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-amber-400 text-xs font-black uppercase tracking-wider">
                    <ShieldCheck className="size-4 text-amber-400 shrink-0" />
                    <span>{config.garantia2Badge || "GARANTÍA DE CUMPLIMIENTO"}</span>
                  </div>
                  <span className="text-xs font-bold text-amber-400 underline decoration-amber-400/60 group-hover:decoration-amber-400 group-hover:text-amber-300 transition-colors flex items-center gap-0.5">
                    Ver respaldo →
                  </span>
                </div>
                <h4 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  {config.garantia2Titulo || "La Edición Continúa"}
                </h4>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  {config.garantia2Desc ||
                    `Si al vencer el contador aún no se alcanza el ${metaMinimaSorteo}% mínimo, la edición continúa abierta acumulando ventas y se traslada la fecha de cierre. Todos los tokens pagados conservan 100% su validez.`}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* FORMA PARTE DE AVAL */}
        <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 text-left space-y-1.5 mt-4">
          <div className="flex items-center gap-2">
            <img src="/isotipo.png" alt="Aval" className="size-4.5 object-contain shrink-0" />
            <h4 className="text-xs font-black text-amber-400 uppercase tracking-wider">
              FORMA PARTE DE AVAL
            </h4>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Participa y descubre los beneficios exclusivos de nuestra comunidad.
          </p>
          <div className="text-[11px] text-zinc-500 pt-0.5">
            Beneficios · Tokens · Traspaso Notarial · Comercios Aliados · Experiencias
          </div>
        </div>

        {/* Enlace para volver a la clásica si se desea */}
        {onCambiarAClasico && (
          <div className="text-center pt-1 pb-4">
            <button
              type="button"
              onClick={onCambiarAClasico}
              className="text-xs text-zinc-500 hover:text-amber-400 underline decoration-dotted transition-colors cursor-pointer"
            >
              ¿Deseas ver la edición extendida con galería de fotos, mini-sorteos y preguntas frecuentes? Clic aquí
            </button>
          </div>
        )}

        {/* MODAL LIGHTBOX / ZOOM DE FOTO EN PANTALLA COMPLETA */}
        <Dialog open={!!lightboxFoto} onOpenChange={(v) => { if (!v) setLightboxFoto(null); }}>
          <DialogContent className="max-w-4xl w-[95vw] border border-amber-500/40 bg-zinc-950/95 p-3 sm:p-5 shadow-2xl backdrop-blur-2xl text-foreground">
            <DialogHeader className="flex flex-row items-center justify-between pb-2 border-b border-white/10 text-left">
              <div>
                {lightboxFoto?.nivel && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 bg-amber-500/15 px-2.5 py-0.5 rounded-full border border-amber-500/40">
                    {lightboxFoto.nivel}
                  </span>
                )}
                <DialogTitle className="text-lg sm:text-2xl font-bold text-white mt-1">
                  {lightboxFoto?.titulo}
                </DialogTitle>
              </div>
            </DialogHeader>

            <div className="relative mt-2 flex items-center justify-center min-h-[40vh] max-h-[75vh] w-full overflow-hidden rounded-xl bg-black/90 p-2">
              <img
                src={lightboxFoto?.url}
                alt={lightboxFoto?.titulo}
                className="max-h-[70vh] max-w-full w-auto h-auto object-contain rounded-lg drop-shadow-[0_20px_40px_rgba(0,0,0,0.8)]"
              />
            </div>

            <div className="flex items-center justify-between pt-2 text-xs text-zinc-400">
              <span>Vehículo oficial verificado ante Notario Público</span>
              <span className="text-amber-400 font-bold">Aval Community CR</span>
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
