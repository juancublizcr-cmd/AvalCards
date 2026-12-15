import { useMemo, useState } from "react";
import {
  Calendar,
  Check,
  Clock,
  Coins,
  CreditCard,
  Crown,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Mail,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { Orden } from "@/lib/orders";
import type { Config } from "@/lib/admin-store";
import { exportarOrdenesExcel } from "@/lib/export-excel";
import { enviarCorreoConfirmacionOrden } from "@/lib/email-service";

const POR_PAGINA = 8;

const ESTADO_CLASE: Record<Orden["estado"], string> = {
  pendiente: "bg-accent text-accent-foreground",
  aprobada: "bg-success/15 text-success",
  rechazada: "bg-destructive/10 text-destructive",
};

function formatearFechaHora(fechaStr?: string) {
  if (!fechaStr) return { fecha: "Sin fecha", hora: "-" };
  try {
    const d = new Date(fechaStr);
    if (isNaN(d.getTime())) return { fecha: fechaStr, hora: "-" };
    const fecha = d.toLocaleDateString("es-CR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const hora = d.toLocaleTimeString("es-CR", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    return { fecha, hora };
  } catch {
    return { fecha: fechaStr, hora: "-" };
  }
}

export function PagosSection({
  ordenes,
  onEstado,
  onQuitarSuperToken,
  config,
}: {
  ordenes: Orden[];
  onEstado: (id: string, estado: Orden["estado"]) => void;
  onQuitarSuperToken?: (id: string, nuevoPrecio: number) => void | Promise<void>;
  config?: Config;
}) {
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState<string>("todos");
  const [filtroMetodo, setFiltroMetodo] = useState<string>("todos");
  const [pagina, setPagina] = useState(1);
  const [detalle, setDetalle] = useState<Orden | null>(null);
  const [ordenARechazar, setOrdenARechazar] = useState<Orden | null>(null);
  const [enviandoCorreoId, setEnviandoCorreoId] = useState<string | null>(null);

  const superMoneda = config?.supertokenMoneda || "CRC";
  const superSimbolo = superMoneda === "CRC" ? "₡" : "$";
  const superPremio1 = (config?.supertokenPremioPrimeroUsd || config?.supertokenPremioUsd || 4500000).toLocaleString("es-CR");
  const superPremio2 = (config?.supertokenPremioSegundoUsd || 2500000).toLocaleString("es-CR");
  const superPremio3 = (config?.supertokenPremioTerceroUsd || 1500000).toLocaleString("es-CR");

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ordenes.filter((o) => {
      const metodoActual = o.metodo_pago || "sinpe";
      const cumpleMetodo = filtroMetodo === "todos" || metodoActual === filtroMetodo;
      const cumpleEstado = estado === "todos" || o.estado === estado;
      const cumpleBusqueda =
        t === "" ||
        o.nombre.toLowerCase().includes(t) ||
        o.email.toLowerCase().includes(t) ||
        o.telefono.includes(t) ||
        o.id.toLowerCase().includes(t) ||
        (o.transaccion_id && o.transaccion_id.toLowerCase().includes(t));

      return cumpleMetodo && cumpleEstado && cumpleBusqueda;
    });
  }, [ordenes, q, estado, filtroMetodo]);

  const paginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const actual = Math.min(pagina, paginas);
  const visibles = filtradas.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA);

  const handleExportarExcel = () => {
    if (filtradas.length === 0) {
      toast.error("No hay órdenes para exportar");
      return;
    }
    exportarOrdenesExcel(filtradas);
    toast.success("¡Órdenes y números exportados a Excel!");
  };

  const decidir = (o: Orden, nuevo: Orden["estado"]) => {
    onEstado(o.id, nuevo);
    setDetalle(null);
    if (nuevo === "aprobada") {
      toast.success("Transacción aprobada", {
        description: `Se actualizó la orden ${o.id} en la base de datos.`,
      });
    } else if (nuevo === "pendiente") {
      toast.info("Orden devuelta a pendiente", {
        description: `La orden ${o.id} volvió a revisión pendiente.`,
      });
    } else {
      toast.error("Transacción rechazada", {
        description: `La orden ${o.id} fue marcada como rechazada.`,
        action: {
          label: "Deshacer",
          onClick: () => decidir(o, "pendiente"),
        },
      });
    }
  };

  const reenviarCorreoAdmin = async (o: Orden) => {
    if (!o.email || !o.email.includes("@")) {
      toast.error("Esta orden no tiene un correo electrónico válido");
      return;
    }
    setEnviandoCorreoId(o.id);
    try {
      const res = await enviarCorreoConfirmacionOrden({
        apiKey: config?.resendApiKey,
        from: config?.resendFromEmail,
        to: o.email.trim(),
        orden: {
          id: o.id,
          nombre: o.nombre,
          telefono: o.telefono,
          email: o.email.trim(),
          cantidad: o.cantidad,
          precio: o.precio,
          numeros: o.numeros || [],
          estado: o.estado,
          supertoken: o.supertoken ?? false,
          monto_supertoken: o.monto_supertoken ?? 0,
          metodo_pago: o.metodo_pago,
          fecha: o.fecha,
        },
        tipo: o.estado === "aprobada" ? "aprobada" : "compra_nueva",
      });
      if (res.ok) {
        toast.success("Correo reenviado con éxito", {
          description: `Se envió la tarjeta de tokens de la orden ${o.id} a ${o.email}.`,
        });
      } else {
        toast.error("No se pudo enviar el correo", {
          description: res.error || "Verifica la configuración de Resend.",
        });
      }
    } catch (err: any) {
      toast.error("Error al reenviar correo", {
        description: err?.message || "Intenta nuevamente.",
      });
    } finally {
      setEnviandoCorreoId(null);
    }
  };

  const badgeMetodo = (m?: string) => {
    if (m === "tarjeta") {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
          <CreditCard className="size-3" /> Tarjeta (TiloPay)
        </span>
      );
    }
    if (m === "paypal") {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-xs font-semibold text-sky-400">
          🅿️ PayPal
        </span>
      );
    }
    if (m === "applepay") {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-zinc-600 bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-100">
          🍏 Apple Pay
        </span>
      );
    }
    if (m === "googlepay") {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-400">
          🌐 Google Pay
        </span>
      );
    }
    if (m === "crypto") {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-500">
          <Coins className="size-3" /> Cripto (USDT)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-500">
        <Smartphone className="size-3" /> SINPE Móvil
      </span>
    );
  };

  const metricasPagos = useMemo(() => {
    const aprobadas = ordenes.filter((o) => o.estado === "aprobada");
    const pendientes = ordenes.filter((o) => o.estado === "pendiente");
    const tokensVendidos = aprobadas.reduce((sum, o) => sum + (o.cantidad || 0), 0);
    const totalRecaudado = aprobadas.reduce((sum, o) => sum + (o.precio || 0), 0);
    const tokensPendientes = pendientes.reduce((sum, o) => sum + (o.cantidad || 0), 0);
    const montoPendiente = pendientes.reduce((sum, o) => sum + (o.precio || 0), 0);

    return {
      aprobadasCount: aprobadas.length,
      pendientesCount: pendientes.length,
      tokensVendidos,
      totalRecaudado,
      tokensPendientes,
      montoPendiente,
    };
  }, [ordenes]);

  return (
    <div className="space-y-6">
      {/* TARJETAS MÉTRICAS EN GRANDE DE TOKENS Y PAGOS */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-card via-card to-primary/10 p-5 shadow-sm">
          <span className="text-xs uppercase tracking-wider font-bold text-muted-foreground flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-primary inline-block" /> Tokens Vendidos
          </span>
          <div className="mt-2 text-4xl font-black font-display text-primary tracking-tight">
            {metricasPagos.tokensVendidos.toLocaleString("es-CR")}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Tokens asignados y aprobados en total
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <span className="text-xs uppercase tracking-wider font-bold text-muted-foreground flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-500 inline-block" /> Total Recaudado
          </span>
          <div className="mt-2 text-3xl font-black text-foreground">
            ₡{metricasPagos.totalRecaudado.toLocaleString("es-CR")}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            En {metricasPagos.aprobadasCount} transacción(es) confirmadas
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <span className="text-xs uppercase tracking-wider font-bold text-muted-foreground flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-amber-500 inline-block" /> Tokens en Revisión
          </span>
          <div className="mt-2 text-3xl font-black text-amber-400">
            {metricasPagos.tokensPendientes.toLocaleString("es-CR")}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {metricasPagos.pendientesCount} orden(es) por aprobar
            {metricasPagos.montoPendiente > 0 && ` (₡${metricasPagos.montoPendiente.toLocaleString("es-CR")})`}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <span className="text-xs uppercase tracking-wider font-bold text-muted-foreground flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-blue-500 inline-block" /> Total de Órdenes
          </span>
          <div className="mt-2 text-3xl font-black text-foreground">
            {ordenes.length}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Registradas en Supabase
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="font-semibold text-lg">Registro de Pagos y Transacciones</h2>
            <p className="text-xs text-muted-foreground">
              {filtradas.length} transacción(es) · SINPE, Tarjetas, PayPal, Apple Pay, Google Pay y Cripto
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportarExcel} className="gap-1.5 border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10">
            <FileSpreadsheet className="size-4 text-emerald-500" /> Exportar a Excel
          </Button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPagina(1);
              }}
              placeholder="Buscar cliente, orden, teléfono o TXID"
              className="w-60 pl-9"
            />
          </div>

          <Select
            value={filtroMetodo}
            onValueChange={(v) => {
              setFiltroMetodo(v);
              setPagina(1);
            }}
          >
            <SelectTrigger className="w-38">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los Métodos</SelectItem>
              <SelectItem value="sinpe">SINPE Móvil</SelectItem>
              <SelectItem value="tarjeta">Tarjeta TiloPay</SelectItem>
              <SelectItem value="paypal">PayPal</SelectItem>
              <SelectItem value="applepay">Apple Pay</SelectItem>
              <SelectItem value="googlepay">Google Pay</SelectItem>
              <SelectItem value="crypto">Cripto USDT</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={estado}
            onValueChange={(v) => {
              setEstado(v);
              setPagina(1);
            }}
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="pendiente">Pendientes</SelectItem>
              <SelectItem value="aprobada">Aprobados</SelectItem>
              <SelectItem value="rechazada">Rechazados</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-left text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">Orden</th>
              <th className="px-5 py-3 font-medium">Fecha y Hora</th>
              <th className="px-5 py-3 font-medium">Cliente</th>
              <th className="px-5 py-3 font-medium">Método de Pago</th>
              <th className="px-5 py-3 font-medium">Teléfono</th>
              <th className="px-5 py-3 font-medium">Paquete</th>
              <th className="px-5 py-3 font-medium">Estado</th>
              <th className="px-5 py-3 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((o) => {
              const fh = formatearFechaHora(o.fecha);
              return (
              <tr key={o.id} className="border-t border-border">
                <td className="px-5 py-4 font-mono text-xs font-bold">
                  <div>{o.id}</div>
                  {o.supertoken && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 border border-amber-500/40 px-1.5 py-0.5 text-[9px] font-bold text-amber-500 mt-1">
                      <Crown className="size-2.5" /> SuperToken VIP
                    </span>
                  )}
                </td>
                <td className="px-5 py-4 whitespace-nowrap">
                  <div className="font-medium text-xs text-foreground flex items-center gap-1.5">
                    <Calendar className="size-3.5 text-primary" />
                    <span>{fh.fecha}</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                    <Clock className="size-3 text-muted-foreground/70" />
                    <span className="font-mono">{fh.hora}</span>
                  </div>
                </td>
                <td className="px-5 py-4">
                  <div className="font-medium">{o.nombre}</div>
                  <div className="text-xs text-muted-foreground">{o.email}</div>
                </td>
                <td className="px-5 py-4">{badgeMetodo(o.metodo_pago)}</td>
                <td className="px-5 py-4 font-mono">{o.telefono}</td>
                <td className="px-5 py-4">
                  <div>{o.cantidad} Tokens</div>
                  <div className="text-xs text-muted-foreground">
                    ₡{o.precio.toLocaleString("es-CR")}
                  </div>
                </td>
                <td className="px-5 py-4">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${ESTADO_CLASE[o.estado]}`}
                  >
                    {o.estado}
                  </span>
                </td>
                <td className="px-5 py-4">
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => setDetalle(o)}>
                      <Eye /> Ver Detalle
                    </Button>
                    {o.estado === "pendiente" ? (
                      <>
                        <Button variant="success" size="sm" onClick={() => decidir(o, "aprobada")}>
                          <Check /> Aprobar
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => setOrdenARechazar(o)}
                        >
                          <X /> Rechazar
                        </Button>
                      </>
                    ) : o.estado === "rechazada" ? (
                      <>
                        <Button variant="success" size="sm" onClick={() => decidir(o, "aprobada")}>
                          <Check /> Reactivar y Aprobar
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => decidir(o, "pendiente")}>
                          <RotateCcw /> A Pendiente
                        </Button>
                      </>
                    ) : null}
                  </div>
                </td>
              </tr>
            );
            })}
            {visibles.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-5 py-10 text-center text-muted-foreground">
                  Sin resultados para los filtros aplicados.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between border-t border-border px-5 py-3 text-sm">
        <span className="text-muted-foreground">
          Página {actual} de {paginas}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={actual <= 1}
            onClick={() => setPagina(actual - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={actual >= paginas}
            onClick={() => setPagina(actual + 1)}
          >
            Siguiente
          </Button>
        </div>
      </div>

      {/* Drawer de Detalle de Transacción */}
      <Sheet open={!!detalle} onOpenChange={(v) => !v && setDetalle(null)}>
        <SheetContent side="right" className="admin-light w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Detalle de Transacción · {detalle?.id}</SheetTitle>
            <SheetDescription>Revisión de cobro, comprobante y Tokens</SheetDescription>
          </SheetHeader>
          {detalle ? (
            <div className="space-y-4 px-4 pb-6">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Dato label="Cliente" valor={detalle.nombre} />
                <Dato
                  label="Fecha y Hora de Pago"
                  valor={`${formatearFechaHora(detalle.fecha).fecha} · ${formatearFechaHora(detalle.fecha).hora}`}
                />
                <Dato label="Teléfono" valor={detalle.telefono} />
                <Dato label="Correo" valor={detalle.email} />
                <Dato
                  label="Monto"
                  valor={`₡${detalle.precio.toLocaleString("es-CR")} · ${detalle.cantidad} Tokens`}
                />
                <Dato
                  label="Método de Pago"
                  valor={
                    detalle.metodo_pago === "tarjeta"
                      ? "Tarjeta Débito/Crédito (TiloPay)"
                      : detalle.metodo_pago === "crypto"
                        ? "Criptomonedas (USDT)"
                        : "SINPE Móvil"
                  }
                />
                <Dato
                  label="ID Transacción / TXID"
                  valor={detalle.transaccion_id || "N/A (SINPE tradicional)"}
                />
              </div>

              {detalle.email && detalle.email.includes("@") && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={enviandoCorreoId === detalle.id}
                  onClick={() => void reenviarCorreoAdmin(detalle)}
                  className="w-full h-auto py-2.5 px-4 whitespace-normal text-center gap-2 border-primary/40 bg-primary/5 text-primary hover:bg-primary/15 font-bold cursor-pointer"
                >
                  {enviandoCorreoId === detalle.id ? (
                    <Loader2 className="size-4 shrink-0 animate-spin" />
                  ) : (
                    <Mail className="size-4 shrink-0" />
                  )}
                  <span>
                    {enviandoCorreoId === detalle.id
                      ? "Enviando correo..."
                      : "Reenviar Correo de Tokens"}
                  </span>
                </Button>
              )}

              {detalle.supertoken && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border-2 border-amber-500/50 bg-amber-500/15 p-3.5 text-xs text-amber-500 font-medium shadow-sm">
                  <div className="flex items-center gap-3">
                    <Crown className="size-5 text-amber-500 shrink-0" />
                    <div>
                      <strong className="block text-sm">SuperToken VIP Activo</strong>
                      <span>Esta orden califica para bonos en efectivo: {superSimbolo}{superPremio1} (1° Lugar), {superSimbolo}{superPremio2} (2° Lugar) y {superSimbolo}{superPremio3} (3° Lugar).</span>
                    </div>
                  </div>
                  {onQuitarSuperToken && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="shrink-0 border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive hover:text-destructive-foreground font-bold cursor-pointer"
                      onClick={() => {
                        const extra =
                          detalle.monto_supertoken && detalle.monto_supertoken > 0
                            ? detalle.monto_supertoken
                            : 0;
                        const nuevoPrecio = Math.max(0, (detalle.precio || 0) - extra);
                        void onQuitarSuperToken(detalle.id, nuevoPrecio);
                        setDetalle({
                          ...detalle,
                          supertoken: false,
                          monto_supertoken: 0,
                          precio: nuevoPrecio,
                        });
                      }}
                    >
                      <X className="size-3.5" /> Quitar SuperToken
                    </Button>
                  )}
                </div>
              )}

              {/* Vista según método de pago */}
              {detalle.metodo_pago === "tarjeta" ? (
                <div className="rounded-xl border border-primary/40 bg-primary/10 p-4 text-center space-y-2">
                  <ShieldCheck className="size-8 text-primary mx-auto" />
                  <div className="font-bold text-sm text-primary">Transacción Aprobada por TiloPay</div>
                  <p className="text-xs text-muted-foreground font-mono">
                    Autorización: {detalle.transaccion_id || "TILO-AUTH-OK"}
                  </p>
                </div>
              ) : detalle.metodo_pago === "crypto" ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2 text-xs">
                  <div className="font-bold text-amber-500 flex items-center gap-1.5">
                    <Coins className="size-4" /> Depósito Blockchain USDT
                  </div>
                  <div className="font-mono text-[11px] break-all bg-card p-2 rounded border">
                    TXID: {detalle.transaccion_id || "Pendiente de confirmación"}
                  </div>
                </div>
              ) : detalle.comprobante_url ? (
                <div>
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">Comprobante SINPE Móvil:</p>
                  <img
                    src={detalle.comprobante_url}
                    alt={`Comprobante de ${detalle.nombre}`}
                    className="w-full rounded-lg border border-border object-contain max-h-96"
                  />
                </div>
              ) : (
                <div className="flex h-32 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
                  Sin imagen adjunta
                </div>
              )}

              <div>
                <p className="mb-2 text-sm font-medium">Tokens Asignados ({detalle.cantidad})</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {detalle.numeros.map((n) => (
                    <span
                      key={n}
                      className="rounded border border-primary/30 bg-secondary px-2 py-1 text-center font-mono text-xs font-bold text-primary"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>

              {detalle.estado === "pendiente" ? (
                <div className="flex gap-2 pt-2">
                  <Button
                    variant="success"
                    className="flex-1"
                    onClick={() => decidir(detalle, "aprobada")}
                  >
                    <Check /> Aprobar Transacción
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1"
                    onClick={() => setOrdenARechazar(detalle)}
                  >
                    <X /> Rechazar
                  </Button>
                </div>
              ) : detalle.estado === "rechazada" ? (
                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <Button
                    variant="success"
                    className="flex-1"
                    onClick={() => decidir(detalle, "aprobada")}
                  >
                    <Check /> Reactivar y Aprobar
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => decidir(detalle, "pendiente")}
                  >
                    <RotateCcw /> Devolver a Pendiente
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <AlertDialog open={Boolean(ordenARechazar)} onOpenChange={(open) => { if (!open) setOrdenARechazar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Rechazar orden {ordenARechazar?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              Vas a marcar como rechazada la orden de{" "}
              <strong className="text-foreground">{ordenARechazar?.nombre}</strong> ({ordenARechazar?.cantidad} tokens · ₡{(ordenARechazar?.precio || 0).toLocaleString("es-CR")}). Si te equivocas, luego podrás reactivarla desde la tabla o el detalle.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (ordenARechazar) {
                  decidir(ordenARechazar, "rechazada");
                  setOrdenARechazar(null);
                }
              }}
            >
              Confirmar Rechazo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </div>
    </div>
  );
}

function Dato({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="rounded-lg border border-border bg-secondary/50 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium text-xs break-all">{valor}</div>
    </div>
  );
}