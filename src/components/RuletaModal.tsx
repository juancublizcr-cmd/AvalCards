import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  CheckCircle2,
  Coins,
  CreditCard,
  Crown,
  Dices,
  Flame,
  HelpCircle,
  Loader2,
  PartyPopper,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Ticket,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import confetti from "canvas-confetti";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  RULETA_PREMIOS_DEFAULT,
  type PremioRuleta,
  type RaspaConfig,
} from "@/lib/admin-store";
import {
  consumirUnGiro,
  guardarGiros,
  obtenerGirosLocales,
  recargarGirosManual,
} from "@/lib/giros-store";
import { fetchOrdenesPorTelefono } from "@/lib/orders";

export interface ParticipanteRuleta {
  token: string;
  nombre: string;
  telefono: string;
  ordenId: string;
}

interface RuletaModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config?: RaspaConfig;
  telefonoSoporte?: string;
  participantesDisponibles?: ParticipanteRuleta[];
}

export function RuletaModal({
  open,
  onOpenChange,
  config,
  telefonoSoporte = "63842433",
  participantesDisponibles,
}: RuletaModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const anguloRef = useRef<number>(0);
  const animFrameId = useRef<number | null>(null);

  const [estado, setEstado] = useState<"listo" | "girando" | "frenando" | "resultado">("listo");
  const [ticketFolio, setTicketFolio] = useState<string>(
    "RLT-" + Math.floor(10000 + Math.random() * 90000) + "-CR",
  );
  const [verTransparencia, setVerTransparencia] = useState(false);
  const [premioGanado, setPremioGanado] = useState<PremioRuleta | null>(null);
  const [girosDisponibles, setGirosDisponibles] = useState(0);
  const [esModoDemo, setEsModoDemo] = useState(false);

  // Pantalla de validación / compra
  const [mostrarCanje, setMostrarCanje] = useState(false);
  const [mostrarPagoDirecto, setMostrarPagoDirecto] = useState(false);
  const [telefonoCanje, setTelefonoCanje] = useState("");
  const [validandoTelefono, setValidandoTelefono] = useState(false);

  // Modo Sorteo con Clientes Aprobados (solo cuando se carga en Admin)
  const [clientesCargados, setClientesCargados] = useState(false);
  const [excluidosTokens, setExcluidosTokens] = useState<Set<string>>(new Set());
  const [participanteTicker, setParticipanteTicker] = useState<ParticipanteRuleta | null>(null);
  const [ganadorToken, setGanadorToken] = useState<ParticipanteRuleta | null>(null);

  const poolActivo = useMemo(
    () => (participantesDisponibles || []).filter((p) => !excluidosTokens.has(p.token)),
    [participantesDisponibles, excluidosTokens],
  );
  const clientesUnicosCount = useMemo(
    () => new Set(poolActivo.map((p) => p.telefono)).size,
    [poolActivo],
  );

  useEffect(() => {
    if (!clientesCargados || poolActivo.length === 0) return;
    if (estado !== "girando" && estado !== "frenando") return;
    const id = window.setInterval(() => {
      const rand = poolActivo[Math.floor(Math.random() * poolActivo.length)];
      setParticipanteTicker(rand);
    }, 70);
    return () => window.clearInterval(id);
  }, [clientesCargados, poolActivo, estado]);

  const premios: PremioRuleta[] =
    config?.ruletaPremios && config.ruletaPremios.length > 0
      ? config.ruletaPremios
      : RULETA_PREMIOS_DEFAULT;

  const numSectores = premios.length;
  const anguloSector = (2 * Math.PI) / numSectores;

  // Dibujar la Ruleta en Canvas
  const dibujarRuleta = useCallback(
    (anguloOffset: number = 0) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const size = 340;
      const centroX = size / 2;
      const centroY = size / 2;
      const radio = size / 2 - 15;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(canvas.width / size, canvas.height / size);

      // Sombra exterior
      ctx.save();
      ctx.shadowColor = "rgba(245, 158, 11, 0.4)";
      ctx.shadowBlur = 25;
      ctx.beginPath();
      ctx.arc(centroX, centroY, radio + 8, 0, 2 * Math.PI);
      ctx.fillStyle = "#18181b";
      ctx.fill();
      ctx.restore();

      // Borde Dorado de Casino
      ctx.beginPath();
      ctx.arc(centroX, centroY, radio + 6, 0, 2 * Math.PI);
      ctx.lineWidth = 10;
      ctx.strokeStyle = "#d97706";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(centroX, centroY, radio + 1, 0, 2 * Math.PI);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#fef08a";
      ctx.stroke();

      // Sectores
      for (let i = 0; i < numSectores; i++) {
        const p = premios[i];
        const inicio = anguloOffset + i * anguloSector;
        const fin = inicio + anguloSector;

        ctx.beginPath();
        ctx.moveTo(centroX, centroY);
        ctx.arc(centroX, centroY, radio, inicio, fin);
        ctx.closePath();

        ctx.fillStyle = p.color || (i % 2 === 0 ? "#ea580c" : "#18181b");
        ctx.fill();

        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#fbbf24";
        ctx.stroke();

        // Texto e Icono (en 2 líneas claras si es largo, sin cortar feo)
        ctx.save();
        ctx.translate(centroX, centroY);
        ctx.rotate(inicio + anguloSector / 2);

        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = "rgba(0,0,0,0.9)";
        ctx.shadowBlur = 4;

        ctx.font = "17px sans-serif";
        ctx.fillText(p.icono || "🎁", radio - 12, 0);

        const palabras = (p.nombre || "").trim().split(/\s+/);
        let linea1 = "";
        let linea2 = "";
        for (const pal of palabras) {
          if ((linea1 + " " + pal).trim().length <= 13 && !linea2) {
            linea1 = (linea1 + " " + pal).trim();
          } else {
            linea2 = (linea2 + " " + pal).trim();
          }
        }
        if (linea2.length > 14) linea2 = linea2.slice(0, 13) + "…";

        ctx.font = "bold 10.5px system-ui, -apple-system, sans-serif";
        if (linea2) {
          ctx.fillText(linea1, radio - 34, -6);
          ctx.fillText(linea2, radio - 34, 7);
        } else {
          ctx.fillText(linea1, radio - 34, 0);
        }

        ctx.restore();
      }

      // Bombillos de casino
      const numLuces = 24;
      for (let l = 0; l < numLuces; l++) {
        const angLuz = (l * 2 * Math.PI) / numLuces;
        const luzX = centroX + (radio + 6) * Math.cos(angLuz);
        const luzY = centroY + (radio + 6) * Math.sin(angLuz);

        ctx.beginPath();
        ctx.arc(luzX, luzY, 3, 0, 2 * Math.PI);
        ctx.fillStyle = l % 2 === 0 ? "#fef08a" : "#ffffff";
        ctx.shadowColor = "#fef08a";
        ctx.shadowBlur = 6;
        ctx.fill();
      }

      // Centro Dorado
      ctx.beginPath();
      ctx.arc(centroX, centroY, 28, 0, 2 * Math.PI);
      ctx.fillStyle = "#18181b";
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#f59e0b";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(centroX, centroY, 20, 0, 2 * Math.PI);
      const gradCentro = ctx.createRadialGradient(centroX, centroY, 2, centroX, centroY, 20);
      gradCentro.addColorStop(0, "#fef08a");
      gradCentro.addColorStop(1, "#d97706");
      ctx.fillStyle = gradCentro;
      ctx.fill();

      ctx.font = "14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("🔥", centroX, centroY);
      ctx.restore();
    },
    [premios, numSectores, anguloSector],
  );

  // Inicializar al abrir
  useEffect(() => {
    if (open) {
      if (animFrameId.current) cancelAnimationFrame(animFrameId.current);
      setEstado("listo");
      setPremioGanado(null);
      setMostrarCanje(false);
      setMostrarPagoDirecto(false);
      const giros = obtenerGirosLocales();
      setGirosDisponibles(giros);
      setTicketFolio("RLT-" + Math.floor(10000 + Math.random() * 90000) + "-CR");

      const t1 = setTimeout(() => dibujarRuleta(anguloRef.current), 50);
      const t2 = setTimeout(() => dibujarRuleta(anguloRef.current), 150);
      const t3 = setTimeout(() => dibujarRuleta(anguloRef.current), 300);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    } else {
      if (animFrameId.current) cancelAnimationFrame(animFrameId.current);
    }
  }, [open, dibujarRuleta]);

  // Validar teléfono de compra
  const canjearConTelefono = async () => {
    const tel = telefonoCanje.replace(/\D/g, "");
    if (tel.length < 8) {
      toast.error("Ingresa un número de teléfono válido (8 dígitos)");
      return;
    }
    setValidandoTelefono(true);
    try {
      const ordenes = await fetchOrdenesPorTelefono(tel);
      if (ordenes && ordenes.length > 0) {
        // Calcular giros por compras válidas
        let totalGiros = 0;
        ordenes.forEach((o) => {
          const qty = o.cantidad || o.stickers?.length || 4;
          if (qty >= 24) totalGiros += 6;
          else if (qty >= 12) totalGiros += 3;
          else if (qty >= 8) totalGiros += 2;
          else totalGiros += 1;
        });

        guardarGiros({
          giros: totalGiros,
          telefono: tel,
          nombre: ordenes[0].nombre,
          tipo: "bono_tokens",
        });
        setGirosDisponibles(totalGiros);
        setMostrarCanje(false);
        toast.success(`¡Encontramos tu compra! Tienes ${totalGiros} giros disponibles 🎉`);
      } else {
        // Si no tiene orden previa
        toast.info("No encontramos órdenes registradas con este teléfono", {
          description: "Puedes comprar tokens del sorteo o comprar un tiro individual por ₡1,000.",
        });
      }
    } catch {
      toast.error("Error validando teléfono");
    } finally {
      setValidandoTelefono(false);
    }
  };

  // Activar 1 Giro por Compra Rápida
  const activarGiroRapido = () => {
    recargarGirosManual(1, "", "compra_individual");
    setGirosDisponibles(obtenerGirosLocales());
    setMostrarPagoDirecto(false);
    toast.success("¡1 Giro Oficial Habilitado! Presiona GIRAR 🎡");
  };

  // Activar Giro Demo
  const activarDemo = () => {
    setEsModoDemo(true);
    iniciarGiroReal();
  };

  // Iniciar Giro
  const iniciarGiro = () => {
    if (girosDisponibles <= 0 && !esModoDemo) {
      // Si no le quedan giros gratis, salir del resultado y abrir la opción de pago SINPE
      setEstado("listo");
      setPremioGanado(null);
      setMostrarCanje(false);
      setMostrarPagoDirecto(true);
      return;
    }

    if (!esModoDemo) {
      const rest = consumirUnGiro();
      setGirosDisponibles(rest);
    }

    iniciarGiroReal();
  };

  const iniciarGiroReal = () => {
    if (estado !== "listo" && estado !== "resultado") return;

    const nuevoFolio = "RLT-" + Math.floor(10000 + Math.random() * 90000) + "-CR";
    setTicketFolio(nuevoFolio);
    setEstado("girando");
    setPremioGanado(null);
    setGanadorToken(null);

    const velocidadGiro = 0.28; // Rápida constante

    const loopGiro = () => {
      anguloRef.current = (anguloRef.current + velocidadGiro) % (2 * Math.PI);
      dibujarRuleta(anguloRef.current);

      if (typeof navigator !== "undefined" && "vibrate" in navigator && Math.random() < 0.15) {
        navigator.vibrate(3);
      }

      animFrameId.current = requestAnimationFrame(loopGiro);
    };

    animFrameId.current = requestAnimationFrame(loopGiro);
  };

  // Detener Ruleta Inmediato
  const detenerRuleta = () => {
    if (estado !== "girando") return;
    if (animFrameId.current) cancelAnimationFrame(animFrameId.current);

    setEstado("frenando");

    // Sector exacto pasando por el puntero
    const anguloPuntero = (3 * Math.PI) / 2;
    const anguloNormalizado = (anguloRef.current % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);

    let diff = anguloPuntero - anguloNormalizado;
    if (diff < 0) diff += 2 * Math.PI;

    const indiceActual = Math.floor(diff / anguloSector) % numSectores;
    const premioElegido = premios[indiceActual];

    const centroSector = indiceActual * anguloSector + anguloSector / 2;
    const anguloFinalSector = (3 * Math.PI) / 2 - centroSector;

    const rotacionInicial = anguloRef.current;
    let delta = anguloFinalSector - (rotacionInicial % (2 * Math.PI));
    if (delta < 0) delta += 2 * Math.PI;

    const rotacionTotal = rotacionInicial + delta;
    const duracion = 350; // Frenado seco instantáneo
    const inicioTiempo = performance.now();

    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate([20, 30, 40]);
    }

    const animarFrenado = (tiempoActual: number) => {
      const transcurrido = tiempoActual - inicioTiempo;
      const progreso = Math.min(transcurrido / duracion, 1);

      const easeOut = 1 - Math.pow(1 - progreso, 4);
      const anguloFrame = rotacionInicial + (rotacionTotal - rotacionInicial) * easeOut;
      anguloRef.current = anguloFrame;

      dibujarRuleta(anguloFrame);

      if (progreso < 1) {
        animFrameId.current = requestAnimationFrame(animarFrenado);
      } else {
        setEstado("resultado");
        setPremioGanado(premioElegido);

        if (clientesCargados && poolActivo.length > 0) {
          const elegido = poolActivo[Math.floor(Math.random() * poolActivo.length)];
          setGanadorToken(elegido);
          setParticipanteTicker(elegido);
        }

        if (premioElegido.esGanador) {
          try {
            void confetti({
              particleCount: 90,
              spread: 70,
              origin: { y: 0.6 },
              colors: ["#f59e0b", "#10b981", "#ffffff", "#ec4899"],
            });
          } catch {}
        }
      }
    };

    animFrameId.current = requestAnimationFrame(animarFrenado);
  };

  // Reclamar premio
  const reclamarPremio = () => {
    if (!premioGanado) return;
    const tipoGiro = esModoDemo ? "Modo Demostración" : "Giro Oficial";
    const texto = encodeURIComponent(
      `¡Hola Aval Community CR! 🎡 Acabo de jugar la Ruleta de la Fortuna (${tipoGiro} · Folio: #${ticketFolio}) y resulté GANADOR de: *${premioGanado.nombre}*. ¿Cómo coordino mi entrega / SINPE?`,
    );
    const tel = telefonoSoporte.replace(/\D/g, "");
    window.open(`https://wa.me/506${tel}?text=${texto}`, "_blank");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[94vw] max-w-[94vw] sm:max-w-lg border border-amber-500/40 bg-zinc-950 text-foreground p-4 sm:p-6 shadow-[0_0_50px_rgba(245,158,11,0.25)] max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-2xl">
        <DialogHeader className="text-center sm:text-center px-4 pt-2 min-w-0">
          <div className="mx-auto flex flex-wrap items-center justify-center gap-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-400">
              <Sparkles className="size-3.5 shrink-0" /> Ruleta de la Fortuna Express
            </div>
            {girosDisponibles > 0 ? (
              <div className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-400">
                <Ticket className="size-3.5 shrink-0" /> {girosDisponibles} {girosDisponibles === 1 ? "Giro" : "Giros"}
              </div>
            ) : (
              <div className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-mono text-zinc-400">
                <ShieldCheck className="size-3.5 shrink-0 text-emerald-400" /> #{ticketFolio}
              </div>
            )}
          </div>
          <DialogTitle className="font-display text-2xl sm:text-4xl text-white tracking-wide mt-2 break-words">
            {config?.ruletaTitulo || "Ruleta de la Fortuna"}
          </DialogTitle>
          <p className="text-xs sm:text-sm text-zinc-400 leading-snug">
            {estado === "girando"
              ? "🔥 ¡La ruleta está girando a toda velocidad! Presiona DETENER en el segundo que elijas."
              : config?.ruletaSubtitulo || "¡Tú controlas cuándo girar y cuándo DETENER la ruleta para ganar!"}
          </p>
        </DialogHeader>

        <div className="space-y-4 pt-1 min-w-0">
          {/* Selector opcional de Clientes Aprobados (solo visible en Admin cuando hay datos) */}
          {participantesDisponibles && participantesDisponibles.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-zinc-900/80 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              {clientesCargados ? (
                <>
                  <div className="flex items-center gap-2 text-emerald-400 font-bold">
                    <Users className="size-4 shrink-0" />
                    <span>
                      {clientesUnicosCount} clientes aprobados · {poolActivo.length} tokens
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {excluidosTokens.size > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setExcluidosTokens(new Set())}
                        className="h-7 px-2 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Restaurar ({excluidosTokens.size})
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setClientesCargados(false);
                        setGanadorToken(null);
                        setParticipanteTicker(null);
                      }}
                      className="h-7 px-2.5 text-[11px] border-zinc-700 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                    >
                      Quitar clientes
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-zinc-400 text-[11px]">
                    Modo normal (solo prueba de premios)
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setClientesCargados(true);
                      setEsModoDemo(true);
                      toast.success("Clientes aprobados cargados", {
                        description: `${clientesUnicosCount} clientes activos (${poolActivo.length} tokens aprobados).`,
                      });
                    }}
                    className="h-7 px-2.5 text-[11px] gap-1.5 border-amber-500/50 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 font-bold cursor-pointer"
                  >
                    <Users className="size-3.5" /> Cargar Clientes Aprobados ({poolActivo.length} tokens)
                  </Button>
                </>
              )}
            </div>
          )}

          {/* Contenedor de la Ruleta con Puntero */}
          <div className="relative mx-auto flex items-center justify-center size-[270px] sm:size-[330px]">
            <div className="absolute -top-1.5 z-20 flex flex-col items-center filter drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)]">
              <div className="size-5 sm:size-6 bg-gradient-to-b from-yellow-300 to-amber-500 rotate-45 rounded-xs border-2 border-white" />
              <div className="w-1.5 h-3 bg-amber-600 rounded-b-full -mt-1" />
            </div>

            <canvas
              ref={canvasRef}
              width={680}
              height={680}
              className="size-full rounded-full select-none"
            />
          </div>

          {/* Tómbola en vivo del Token mientras gira (solo si se cargaron clientes aprobados) */}
          {clientesCargados && (estado === "girando" || estado === "frenando") && participanteTicker && (
            <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-center animate-pulse">
              <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                Sorteando Token Oficial Aprobado...
              </div>
              <div className="font-mono text-base font-black text-white mt-0.5 truncate">
                #{participanteTicker.token} · {participanteTicker.nombre}
              </div>
            </div>
          )}

          {/* BOTONES INTERACTIVOS: GIRAR / DETENER / RESULTADO */}
          {estado === "resultado" && premioGanado ? (
            <div className="animate-in fade-in-50 zoom-in-95 duration-300 rounded-xl border border-zinc-800 bg-zinc-900/90 p-4 text-center space-y-3">
              {clientesCargados && ganadorToken ? (
                <>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/50 px-3 py-1 text-xs font-bold">
                    <Trophy className="size-4" /> ¡RESULTADO DEL SORTEO!
                  </div>
                  <h3 className="font-display text-2xl text-white font-bold">
                    {premioGanado.nombre}
                  </h3>
                  <div className="rounded-xl border-2 border-amber-500/60 bg-amber-500/10 p-3 space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-amber-400 font-black">
                      Token Ganador (Cliente Aprobado)
                    </div>
                    <div className="font-mono text-2xl font-black text-amber-300 tracking-widest">
                      #{ganadorToken.token}
                    </div>
                    <div className="text-sm font-bold text-white">
                      {ganadorToken.nombre}
                    </div>
                    <div className="text-xs text-zinc-400 font-mono">
                      Tel: {ganadorToken.telefono} · Orden {ganadorToken.ordenId}
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setExcluidosTokens((prev) => new Set(prev).add(ganadorToken.token));
                        toast.info(`Token #${ganadorToken.token} apartado para el siguiente giro.`);
                        iniciarGiroReal();
                      }}
                      className="flex-1 h-auto py-2.5 px-3 whitespace-normal text-center gap-1.5 border-amber-500/40 text-amber-400 hover:bg-amber-500/10 text-xs font-bold cursor-pointer"
                    >
                      <RotateCcw className="size-3.5 shrink-0" /> Apartar y Girar Otro
                    </Button>
                    <Button
                      type="button"
                      variant="hero"
                      size="sm"
                      onClick={() => {
                        const msg = encodeURIComponent(
                          `¡Felicidades ${ganadorToken.nombre}! 🎉 Tu token oficial #${ganadorToken.token} (Orden ${ganadorToken.ordenId}) resultó ganador en la Ruleta de Aval Community CR: *${premioGanado.nombre}*.`,
                        );
                        window.open(`https://wa.me/506${ganadorToken.telefono.replace(/\D/g, "")}?text=${msg}`, "_blank");
                      }}
                      className="flex-1 h-auto py-2.5 px-3 whitespace-normal text-center gap-1.5 font-bold text-xs cursor-pointer"
                    >
                      <PartyPopper className="size-3.5 shrink-0" /> Avisar por WhatsApp
                    </Button>
                  </div>
                </>
              ) : premioGanado.esGanador ? (
                <>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/50 px-3 py-1 text-xs font-bold">
                    <Trophy className="size-4" /> ¡PREMIO GANADO EN LA RULETA!
                  </div>
                  <h3 className="font-display text-2xl text-white font-bold">
                    {premioGanado.nombre}
                  </h3>
                  <div className="text-[11px] font-mono text-zinc-400">
                    Comprobante Oficial: <strong className="text-emerald-400">#{ticketFolio}</strong>
                  </div>
                  <Button
                    variant="hero"
                    size="lg"
                    onClick={reclamarPremio}
                    className="w-full h-auto py-3 px-4 whitespace-normal text-center gap-2 shadow-[var(--shadow-fire)] font-bold text-sm sm:text-base cursor-pointer"
                  >
                    <PartyPopper className="size-5 shrink-0" /> ¡Reclamar por WhatsApp!
                  </Button>
                </>
              ) : (
                <>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/50 px-3 py-1 text-xs font-bold">
                    <Zap className="size-4" /> {premioGanado.nombre}
                  </div>
                  <p className="text-xs text-zinc-300">
                    Detuviste la ruleta muy cerca del premio mayor. ¡Vuelve a intentarlo!
                  </p>
                </>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={clientesCargados ? iniciarGiroReal : iniciarGiro}
                className="w-full h-auto py-2.5 px-3 whitespace-normal text-center gap-2 border-zinc-700 hover:bg-zinc-800 text-xs cursor-pointer font-bold"
              >
                <RotateCcw className="size-3.5 shrink-0" />{" "}
                {clientesCargados
                  ? "Volver a Girar con Clientes Aprobados"
                  : `Volver a Girar ${girosDisponibles > 0 ? `(${girosDisponibles} restantes)` : "(₡1 000)"}`}
              </Button>
            </div>
          ) : estado === "girando" ? (
            <div className="pt-1">
              <Button
                type="button"
                variant="destructive"
                onClick={detenerRuleta}
                className="w-full h-auto py-3.5 px-4 whitespace-normal text-center gap-2 font-bold text-sm sm:text-base bg-gradient-to-r from-red-600 via-rose-500 to-red-600 hover:from-red-700 hover:to-red-700 shadow-[0_0_30px_rgba(239,68,68,0.5)] border-2 border-red-300 animate-pulse cursor-pointer"
              >
                <Square className="size-5 shrink-0 fill-white" />
                <span>🛑 ¡DETENER RULETA AHORA!</span>
              </Button>
            </div>
          ) : estado === "frenando" ? (
            <div className="pt-1">
              <Button
                disabled
                className="w-full h-auto py-3.5 px-4 whitespace-normal text-center gap-2 font-bold text-sm sm:text-base bg-zinc-800 text-zinc-300 border border-zinc-700"
              >
                <Loader2 className="size-5 shrink-0 animate-spin text-amber-400" />
                <span>Frenando ruleta en seco...</span>
              </Button>
            </div>
          ) : clientesCargados && poolActivo.length > 0 ? (
            <div className="pt-1">
              <Button
                type="button"
                variant="hero"
                onClick={iniciarGiroReal}
                className="w-full h-auto py-3.5 px-4 whitespace-normal text-center gap-2 shadow-[var(--shadow-fire)] font-bold text-sm sm:text-base leading-tight cursor-pointer"
              >
                <Play className="size-5 shrink-0 fill-white" />
                <span>🎡 ¡GIRAR CON CLIENTES APROBADOS ({poolActivo.length} TOKENS)!</span>
              </Button>
            </div>
          ) : girosDisponibles > 0 ? (
            <div className="pt-1">
              <Button
                variant="hero"
                onClick={iniciarGiro}
                className="w-full h-auto py-3.5 px-4 whitespace-normal text-center gap-2 shadow-[var(--shadow-fire)] font-bold text-sm sm:text-base leading-tight cursor-pointer"
              >
                <Play className="size-5 shrink-0 fill-white" />
                <span>🎡 ¡GIRAR RULETA AHORA ({girosDisponibles} {girosDisponibles > 1 ? "GIROS" : "GIRO"})!</span>
              </Button>
            </div>
          ) : (
            /* SI NO TIENE GIROS: PANEL DEL MODELO HÍBRIDO */
            <div className="space-y-3 pt-1">
              {mostrarCanje ? (
                <div className="rounded-2xl border-2 border-amber-500/50 bg-secondary/80 p-4 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm text-foreground flex items-center gap-1.5">
                      <Smartphone className="size-4 text-amber-500" /> Canjear Giros de mi Compra de Tokens:
                    </h4>
                    <button
                      type="button"
                      onClick={() => setMostrarCanje(false)}
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      Volver
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      type="tel"
                      placeholder="Ej: 8888-8888"
                      value={telefonoCanje}
                      onChange={(e) => setTelefonoCanje(e.target.value)}
                      className="text-sm font-bold"
                    />
                    <Button
                      variant="hero"
                      onClick={canjearConTelefono}
                      disabled={validandoTelefono}
                      className="shrink-0 font-bold"
                    >
                      {validandoTelefono ? <Loader2 className="animate-spin size-4" /> : "Validar"}
                    </Button>
                  </div>
                </div>
              ) : mostrarPagoDirecto ? (
                <div className="rounded-2xl border-2 border-emerald-500/50 bg-secondary/80 p-4 space-y-3 animate-in fade-in text-center">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-xs sm:text-sm text-emerald-400 flex items-center gap-1.5 text-left">
                      <CreditCard className="size-4 shrink-0" />
                      <span>
                        1 Giro Express (<span className="whitespace-nowrap">₡1 000</span>)
                      </span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => setMostrarPagoDirecto(false)}
                      className="text-xs text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                    >
                      Volver
                    </button>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Transfiere <strong className="whitespace-nowrap text-white">₡1 000</strong> por SINPE Móvil al:
                    <br />
                    <strong className="text-sm font-mono tracking-wider text-emerald-400 select-all">
                      {telefonoSoporte.replace(/-/g, "")}
                    </strong>
                  </p>
                  <Button
                    variant="hero"
                    size="sm"
                    onClick={activarGiroRapido}
                    className="w-full h-auto py-2.5 px-3 whitespace-normal text-center gap-2 font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="size-4 shrink-0" />
                    <span>¡Ya realicé mi SINPE, Habilitar mi Giro!</span>
                  </Button>
                </div>
              ) : (
                <div className="grid gap-2">
                  <Button
                    variant="hero"
                    onClick={() => setMostrarPagoDirecto(true)}
                    className="w-full h-auto py-3 px-4 whitespace-normal text-center gap-2 shadow-[var(--shadow-fire)] font-bold text-xs sm:text-sm leading-tight cursor-pointer"
                  >
                    <CreditCard className="size-4 shrink-0" />
                    <span>Comprar 1 Tiro Rápido (₡1 000 SINPE / Tarjeta)</span>
                  </Button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setMostrarCanje(true)}
                      className="w-full h-auto py-2 px-3 whitespace-normal text-center gap-1.5 border-amber-500/40 text-amber-400 hover:bg-amber-500/10 text-xs font-semibold cursor-pointer"
                    >
                      <Ticket className="size-3.5 shrink-0" /> Canjear mis Tokens
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={activarDemo}
                      className="w-full h-auto py-2 px-3 whitespace-normal text-center text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      🎮 Giro Demo de Prueba
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Insignia de Transparencia */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-3 text-center text-[11px] text-zinc-400 flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-left">
              <ShieldCheck className="size-4 text-emerald-400 shrink-0" />
              <span>
                <strong>Control Manual y Azar RNG:</strong> Tú decides el momento exacto en que detienes el giro.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setVerTransparencia(!verTransparencia)}
              className="text-[10px] text-amber-400 hover:underline shrink-0 font-semibold cursor-pointer"
            >
              {verTransparencia ? "Ocultar Detalles" : "¿Cómo es justo?"}
            </button>
          </div>

          {verTransparencia && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 text-xs text-zinc-300 space-y-2 animate-in fade-in">
              <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                <ShieldCheck className="size-4" /> Transparencia y Control del Jugador:
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-zinc-400">
                <li><strong>Control de Parada Manual:</strong> La ruleta no se detiene sola; tú presionas el botón de DETENER cuando lo decidas.</li>
                <li><strong>Inercia y Desaceleración Seca:</strong> Al presionar DETENER, la rueda frena de inmediato en el sector exacto.</li>
                <li><strong>Folio Único Inmutable:</strong> Cada giro queda sellado con su código oficial <code>#{ticketFolio}</code>.</li>
              </ul>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
