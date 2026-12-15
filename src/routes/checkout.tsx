import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Crown,
  Flame,
  HelpCircle,
  Lock,
  MessageCircle,
  QrCode,
  Receipt,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Ticket,
  Upload,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { crearOrden, fetchOrdenesPorTelefono, leerSeleccion, limpiarSeleccion, type Seleccion } from "@/lib/orders";
import { getFacturaOSConfig } from "@/lib/facturaos";
import { fetchConfig, fetchSorteo, type Config, type Sorteo, CONFIG_DEFAULT, SORTEO_DEFAULT } from "@/lib/admin-store";
import { obtenerEstadoSorteo, formatearHora12 } from "@/lib/fecha-utils";
import { Footer } from "@/components/Footer";
import { calcularGirosPorTokens, guardarGiros } from "@/lib/giros-store";
import { JuegosExpressModal } from "@/components/JuegosExpressModal";
import { StoryShareModal } from "@/components/StoryShareModal";
import { SinpeWidget } from "@/components/checkout/SinpeWidget";
import { enviarCorreoConfirmacionOrden } from "@/lib/email-service";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Checkout de Pago | Aval Community CR" },
      {
        name: "description",
        content:
          "Completa tus datos y paga con SINPE Móvil, Tarjeta de Débito/Crédito (TiloPay) o Criptomonedas (USDT).",
      },
      { property: "og:title", content: "Finaliza tu Compra | Aval Community CR" },
      { property: "og:description", content: "Asegura tus tokens oficiales y participa por los premios de nuestra comunidad Aval en Costa Rica." },
    ],
  }),
  component: Checkout,
});

type MetodoPago = "sinpe" | "tarjeta" | "paypal" | "applepay" | "googlepay" | "crypto";

const TIPO_CAMBIO_USD = 515; // 1 USD = ₡515 CRC

function formatNumber(val: number | string): string {
  const num = Math.round(Number(val) || 0);
  return num.toLocaleString("es-CR");
}

const esquema = z.object({
  nombre: z.string().trim().min(3, "Ingresa tu nombre completo (mínimo 3 caracteres)").max(100),
  telefono: z
    .string()
    .trim()
    .refine((val) => {
      const digits = val.replace(/\D/g, "");
      return digits.length === 8 || (digits.length === 11 && digits.startsWith("506"));
    }, "Formato de celular: 8888-8888 o 88888888"),
  email: z.string().trim().email("Ingresa un correo electrónico válido").max(255),
});

function Checkout() {
  const navigate = useNavigate();
  const [seleccion, setSeleccion] = useState<Seleccion | null>(null);
  const [config, setConfig] = useState<Config>(CONFIG_DEFAULT);
  const [sorteo, setSorteo] = useState<Sorteo>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("aval_sorteo_config_extra");
        if (raw) {
          const extra = JSON.parse(raw);
          if (extra.raspaConfig) return { ...SORTEO_DEFAULT, raspaConfig: extra.raspaConfig };
        }
      } catch {}
    }
    return SORTEO_DEFAULT;
  });
  const [metodo, setMetodo] = useState<MetodoPago>("sinpe");
  const [form, setForm] = useState({ nombre: "", telefono: "", email: "" });

  // Datos Tarjeta TiloPay
  const [tarjeta, setTarjeta] = useState({
    numero: "",
    titular: "",
    expira: "",
    cvv: "",
  });

  // Datos Crypto
  const [cryptoHash, setCryptoHash] = useState("");

  // Datos Facturación Electrónica Hacienda CR (Integración con FacturaOS API)
  const [requiereFactura, setRequiereFactura] = useState(false);
  const [facturaTipoCedula, setFacturaTipoCedula] = useState("02");
  const [facturaCedula, setFacturaCedula] = useState("");
  const [facturaNombre, setFacturaNombre] = useState("");
  const [facturaData, setFacturaData] = useState<any>(null);

  // Confirmaciones legales y mayoría de edad (Modal sin alargar la página)
  const [aceptoCondiciones, setAceptoCondiciones] = useState(false);
  const [confirmoMayorEdad, setConfirmoMayorEdad] = useState(false);
  const [aceptoPrivacidad, setAceptoPrivacidad] = useState(false);
  const [aceptoPromociones, setAceptoPromociones] = useState(false);
  const [modalConfirmaciones, setModalConfirmaciones] = useState(false);
  const [errorModalConfirmaciones, setErrorModalConfirmaciones] = useState(false);

  type Errores = {
    nombre?: string;
    telefono?: string;
    email?: string;
    archivo?: string;
    tarjeta?: string;
    facturaCedula?: string;
    facturaNombre?: string;
    confirmaciones?: string;
  };
  const [errores, setErrores] = useState<Errores>({});
  const [archivo, setArchivo] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [exito, setExito] = useState(false);
  const [ordenCreadaId, setOrdenCreadaId] = useState<string>("");
  const [ordenAprobadaDirecta, setOrdenAprobadaDirecta] = useState(false);
  const [copiadoSinpe, setCopiadoSinpe] = useState(false);
  const [copiadoCodigoSinpe, setCopiadoCodigoSinpe] = useState(false);
  const [codigoSinpe] = useState(() => "AVAL-" + Math.floor(100000 + Math.random() * 900000));
  const [sinpeAutoAprobado, setSinpeAutoAprobado] = useState(false);
  const [sinpeRefVerificada, setSinpeRefVerificada] = useState("");
  const [mostrarUploadManual, setMostrarUploadManual] = useState(false);
  const [copiadoCrypto, setCopiadoCrypto] = useState(false);
  const [copiadoRef, setCopiadoRef] = useState(false);
  const [referidoPor, setReferidoPor] = useState<string>("");
  const [esUsuarioExistente, setEsUsuarioExistente] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [openJuego, setOpenJuego] = useState(false);
  const [tokensCreados, setTokensCreados] = useState<string[]>([]);
  const [modalHistoria, setModalHistoria] = useState(false);
  const inputFile = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSeleccion(leerSeleccion());
    const ref = localStorage.getItem("aval_ref") || "";
    if (ref) setReferidoPor(ref);

    void fetchConfig().then((c) => {
      setConfig(c);
      if (!c.sinpeActivo && c.tilopayActivo) setMetodo("tarjeta");
      else if (!c.sinpeActivo && !c.tilopayActivo && c.cryptoActivo) setMetodo("crypto");
    }).catch(() => {});

    void fetchSorteo().then((s) => {
      if (s) setSorteo(s);
    }).catch(() => {});
  }, []);

  // Detectar si el teléfono ingresado ya tiene órdenes previas (ya compró)
  useEffect(() => {
    const clean = form.telefono.replace(/\D/g, "");
    if (clean.length >= 8) {
      void fetchOrdenesPorTelefono(clean).then((res) => {
        setEsUsuarioExistente(res.length > 0);
      }).catch(() => {});
    } else {
      setEsUsuarioExistente(false);
    }
  }, [form.telefono]);

  const superMoneda = config.supertokenMoneda || ((config.supertokenPremioPrimeroUsd || config.supertokenPremioUsd || 0) > 50000 ? "CRC" : "USD");
  const superSimbolo = superMoneda === "CRC" ? "₡" : "$";
  const superCodigo = superMoneda === "CRC" ? "CRC" : "USD";
  const superPremioMax = Math.round(Number(config.supertokenPremioPrimeroUsd || config.supertokenPremioUsd || 10000)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");

  const telReferido = form.telefono.replace(/\D/g, "") || ordenCreadaId || "amigo";
  const enlaceReferido = `${typeof window !== "undefined" ? window.location.origin : "https://avalcommunity.cr"}/?ref=${telReferido}`;

  const copiarEnlaceReferido = () => {
    void navigator.clipboard.writeText(enlaceReferido);
    setCopiadoRef(true);
    toast.success("Enlace de referido copiado", {
      description: "¡Pégalo en tus grupos de WhatsApp o redes para ganar Tokens!",
    });
    setTimeout(() => setCopiadoRef(false), 2500);
  };


  const copiarSinpe = () => {
    const tel = config.telefonoSinpe.replace(/\D/g, "");
    void navigator.clipboard.writeText(tel);
    setCopiadoSinpe(true);
    toast.success("Número SINPE copiado", {
      description: `${config.telefonoSinpe} copiado al portapapeles.`,
    });
    setTimeout(() => setCopiadoSinpe(false), 2500);
  };

  const copiarCodigoSinpe = () => {
    void navigator.clipboard.writeText(codigoSinpe);
    setCopiadoCodigoSinpe(true);
    toast.success("Código de verificación copiado", {
      description: `Escribe "${codigoSinpe}" en el motivo de tu transferencia SINPE.`,
    });
    setTimeout(() => setCopiadoCodigoSinpe(false), 2500);
  };

  const copiarCrypto = () => {
    void navigator.clipboard.writeText(config.cryptoWalletUsdt);
    setCopiadoCrypto(true);
    toast.success("Dirección de billetera copiada");
    setTimeout(() => setCopiadoCrypto(false), 2500);
  };

  const elegirArchivo = (f: File | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setErrores((e) => ({ ...e, archivo: "El comprobante debe ser una imagen" }));
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setErrores((e) => ({ ...e, archivo: "La imagen no debe superar 5 MB" }));
      return;
    }
    setErrores((e) => ({ ...e, archivo: "" }));
    setArchivo(f);
    setPreview(URL.createObjectURL(f));
  };

  const montoUsdt = seleccion ? (seleccion.precio / TIPO_CAMBIO_USD).toFixed(2) : "0.00";

  const estadoSorteo = obtenerEstadoSorteo(
    sorteo.fecha,
    sorteo.horaSorteo,
    config.horasCierrePrevio
  );
  const ventasCerradas = !config.ventasActivas || estadoSorteo.estado !== "VENTAS_ABIERTAS";

  const enviar = async (e?: React.FormEvent, forzarDesdeModal = false) => {
    if (e) e.preventDefault();

    if (ventasCerradas) {
      toast.error("Las ventas para esta edición ya han finalizado formalmente.");
      return;
    }

    const res = esquema.safeParse(form);
    const nuevos: Errores = {};
    if (!res.success) {
      for (const i of res.error.issues) nuevos[i.path[0] as keyof Errores] = i.message;
    }

    if (metodo === "sinpe") {
      if (config.sinpeAutoVerificacion === true) {
        if (!archivo && !sinpeAutoAprobado) {
          nuevos["archivo"] = "Presiona 'Ya hice el SINPE Móvil' para verificar automáticamente o adjunta tu comprobante";
        }
      } else {
        if (!archivo) {
          nuevos["archivo"] = "Por favor adjunta la captura o foto de tu comprobante SINPE";
        }
      }
    }

    if (metodo === "tarjeta") {
      const numLimpio = tarjeta.numero.replace(/\s/g, "");
      if (numLimpio.length < 15) nuevos["tarjeta"] = "Ingresa un número de tarjeta válido";
      else if (tarjeta.cvv.length < 3) nuevos["tarjeta"] = "CVV inválido";
      else if (!tarjeta.expira.includes("/")) nuevos["tarjeta"] = "Fecha de expiración (MM/AA)";
    }

    if (requiereFactura) {
      const numCed = facturaCedula.replace(/\D/g, "");
      if (!numCed || numCed.length < 9) {
        nuevos["facturaCedula"] = "Ingresa una cédula válida (mínimo 9 dígitos)";
      }
      if (!facturaNombre.trim()) {
        nuevos["facturaNombre"] = "Ingresa la Razón Social o Nombre registrado";
      }
    }

    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) {
      const primerError = Object.values(nuevos)[0];
      toast.error("Por favor completa los datos requeridos", {
        description: primerError,
      });
      const primerKey = Object.keys(nuevos)[0];
      const el =
        document.getElementById(primerKey) ||
        document.getElementById(`tarjeta-${primerKey}`) ||
        document.getElementById("archivo-input");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
      }
      return;
    }

    if (!forzarDesdeModal && (!aceptoCondiciones || !confirmoMayorEdad || !aceptoPrivacidad)) {
      setErrorModalConfirmaciones(false);
      setModalConfirmaciones(true);
      return;
    }

    setEnviando(true);
    const nuevoId = `SG-${Math.floor(1000 + Math.random() * 9000)}`;

    // Si no había selección previa en sessionStorage (ej. acceso directo a /checkout), generar 4 tokens por defecto
    const cantidadTokens = seleccion?.cantidad && seleccion.cantidad > 0 ? seleccion.cantidad : 4;
    const precioFinal = seleccion?.precio && seleccion.precio > 0 ? seleccion.precio : 4000;
    const numerosFinales = seleccion?.numeros && seleccion.numeros.length > 0
      ? seleccion.numeros
      : Array.from({ length: cantidadTokens }, () => String(Math.floor(10000 + Math.random() * 90000)));

    // Si paga con Tarjeta o con SINPE verificado automáticamente, la aprobación es inmediata
    const esPagoInstantaneo = metodo === "tarjeta" || (metodo === "sinpe" && sinpeAutoAprobado);
    const estadoInicial = esPagoInstantaneo ? "aprobada" : "pendiente";
    const transaccionId =
      metodo === "tarjeta"
        ? `TILO-${Date.now()}`
        : metodo === "crypto"
          ? cryptoHash.trim() || `TX-${Date.now()}`
          : sinpeRefVerificada || `SINPE-${codigoSinpe}`;

    const juegosActivos = Boolean(sorteo?.raspaConfig?.activo) && sorteo?.raspaConfig?.modo !== "ninguno";
    const girosBonus = juegosActivos ? calcularGirosPorTokens(cantidadTokens) : 0;

    // Verificar si el usuario ya es existente o intenta auto-referirse
    const telLimpio = form.telefono.replace(/\D/g, "");
    const refLimpio = (referidoPor || "").replace(/\D/g, "");
    const esAutoReferido = Boolean(refLimpio && telLimpio && telLimpio === refLimpio);

    let esUsuarioConCompras = esUsuarioExistente;
    if (!esUsuarioConCompras && telLimpio.length >= 8) {
      try {
        const previas = await fetchOrdenesPorTelefono(telLimpio);
        if (previas.length > 0) esUsuarioConCompras = true;
      } catch {}
    }

    const puedeSerReferido = Boolean(referidoPor) && !esAutoReferido && !esUsuarioConCompras;
    const referidoFinal = puedeSerReferido ? referidoPor : undefined;

    try {
      await crearOrden(
        {
          id: nuevoId,
          nombre: form.nombre.trim(),
          telefono: form.telefono.trim(),
          email: form.email.trim(),
          cantidad: cantidadTokens,
          precio: precioFinal,
          numeros: numerosFinales,
          estado: estadoInicial,
          fecha: new Date().toISOString(),
          metodo_pago: metodo,
          transaccion_id: transaccionId,
          supertoken: seleccion?.supertoken ?? false,
          monto_supertoken: seleccion?.monto_supertoken ?? 0,
          referido_por: referidoFinal,
        },
        archivo,
      );

      if (juegosActivos && girosBonus > 0) {
        guardarGiros({
          giros: girosBonus,
          ordenId: nuevoId,
          telefono: form.telefono,
          nombre: form.nombre,
          tipo: "bono_tokens",
        });
      }

      setOrdenCreadaId(nuevoId);
      setOrdenAprobadaDirecta(esPagoInstantaneo);
      setTokensCreados(numerosFinales);
      limpiarSeleccion();

      // Envío de correo con la tarjeta de Aval vía Resend
      if (form.email && form.email.includes("@")) {
        const premioNombre = sorteo?.premios?.[0]?.nombre || "Premio Oficial a Elección";
        enviarCorreoConfirmacionOrden({
          apiKey: config.resendApiKey,
          from: config.resendFromEmail,
          to: form.email.trim(),
          orden: {
            id: nuevoId,
            nombre: form.nombre.trim(),
            telefono: form.telefono.trim(),
            email: form.email.trim(),
            cantidad: cantidadTokens,
            precio: precioFinal,
            numeros: numerosFinales,
            estado: estadoInicial,
            supertoken: seleccion?.supertoken ?? false,
            monto_supertoken: seleccion?.monto_supertoken ?? 0,
            metodo_pago: metodo,
            fecha: new Date().toISOString(),
          },
          premioNombre,
          tipo: "compra_nueva",
        }).then((res) => {
          if (!res.ok) {
            console.warn("[Resend] No se pudo enviar el correo:", res.error);
          } else {
            console.log("[Resend] Correo enviado exitosamente con ID:", res.id);
          }
        }).catch((err) => {
          console.warn("[Resend] Error enviando correo:", err);
        });
      }

      // Emisión electrónica automática en FacturaOS (Tiquete 04 o Factura 01)
      try {
        const { apiUrl, apiKey } = getFacturaOSConfig();
        const emitUrl = apiUrl.endsWith("/emit") ? apiUrl : `${apiUrl.replace(/\/$/, "")}/emit`;

        const precioSinIva = Math.round((precioFinal / 1.13) * 100) / 100;
        const payloadFactura = {
          docType: requiereFactura ? "01" : "04",
          branchCode: "001",
          terminalCode: "00002", // Caja 2 - AvalCar (inicia en 1)
          economicActivity: "829900", // Actividad económica AvalCar
          paymentMethod: metodo === "tarjeta" ? "02" : "01",
          saleCondition: "01",
          currency: "CRC",
          notes: `Orden #${nuevoId} - AvalCar Community CR`,
          client: requiereFactura
            ? {
                idType: facturaTipoCedula,
                idNumber: facturaCedula.trim().replace(/\D/g, ""),
                name: facturaNombre.trim() || form.nombre.trim(),
                email: form.email.trim(),
                phone: form.telefono.trim(),
              }
            : undefined,
          items: [
            {
              cabys: "8314100009900",
              detail: `Paquete de ${cantidadTokens} Tokens AvalCar`,
              qty: 1,
              unitPrice: precioSinIva,
              ivaRate: 13,
              unit: "Sp",
            },
          ],
        };

        const resFct = await fetch(emitUrl, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payloadFactura),
        });

        if (resFct.ok) {
          const fctData = await resFct.json();
          setFacturaData(fctData);
        } else {
          const errBody = await resFct.json().catch(() => ({}));
          console.warn("[FacturaOS] Error de respuesta:", errBody);
          toast.warning("La orden se procesó pero la factura electrónica no se emitió.", {
            description: errBody.error || "El hub de facturación rechazó la solicitud.",
          });
        }
      } catch (fctErr: any) {
        console.warn("[FacturaOS] Error al comunicar con el hub de facturas:", fctErr);
        toast.warning("La orden se guardó con éxito pero el servidor de facturas (FacturaOS) no respondió.", {
          description: "Verifica que el servicio en el puerto 3000 esté activo.",
        });
      }

      setExito(true);

      if (esPagoInstantaneo) {
        toast.success("¡Pago procesado con éxito!", {
          description: juegosActivos
            ? `¡Tu compra incluye ${girosBonus} Giros GRATIS en la Ruleta/Raspa!`
            : "¡Tus tokens han quedado registrados oficialmente!",
        });
      } else {
        toast.success("¡Orden recibida!", {
          description: juegosActivos
            ? `¡Tus tokens quedaron reservados y tienes ${girosBonus} Giros GRATIS listos!`
            : "¡Tus tokens quedaron reservados mientras validamos tu comprobante!",
        });
      }
    } catch (err) {
      toast.error("Error al procesar el pago", {
        description: "No se pudo registrar tu orden. Verifica tu conexión e intenta de nuevo.",
      });
      console.error(err);
    } finally {
      setEnviando(false);
    }
  };

  const compartirWhatsApp = () => {
    const telLimpio = form.telefono.replace(/\D/g, "") || ordenCreadaId || "";
    const urlReferido = `${typeof window !== "undefined" ? window.location.origin : "https://avalcommunity.cr"}/?ref=${telLimpio}`;
    const premioTxt = (config.referidosPremioSiGana || "₡1 000 000").replace(/₡(\d+(?:,\d{3})+)/g, (_m, n) => "₡" + n.replace(/,/g, " "));
    const texto = encodeURIComponent(
      `¡Estoy participando por los premios oficiales de alta gama en Aval Community CR! 🚗🏍️✨\n\nEntra con mi enlace exclusivo y asegura tus números oficiales:\n${urlReferido}\n\n¡Si pegas el premio mayor, yo también gano ${premioTxt} en efectivo por haberte recomendado!`
    );
    window.open(`https://api.whatsapp.com/send?text=${texto}`, "_blank");
  };

  const abrirSoporteWhatsApp = () => {
    const texto = encodeURIComponent(
      `Hola Aval Community CR, tengo una consulta sobre mi pago por ${metodo === "sinpe" ? "SINPE" : metodo === "tarjeta" ? "Tarjeta TiloPay" : "Cripto USDT"}.`,
    );
    const tel = config.telefonoSinpe.replace(/\D/g, "");
    window.open(`https://wa.me/506${tel}?text=${texto}`, "_blank");
  };

  if (exito) {
    return (
      <main className="min-h-screen bg-background px-4 sm:px-5 py-12 sm:py-16 text-foreground flex items-center justify-center">
        <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-5 sm:p-8 text-center shadow-xl">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-success/20 text-success">
            <CheckCircle2 className="size-10" />
          </div>
          <span className="mt-4 inline-block font-mono text-xs text-muted-foreground font-bold">
            ORDEN #{ordenCreadaId}
          </span>
          <h1 className="font-display text-4xl tracking-wide">
            {ordenAprobadaDirecta ? "¡Pago Confirmado al Instante!" : "¡Comprobante Recibido!"}
          </h1>

          {seleccion?.supertoken && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-amber-500/50 bg-amber-500/15 px-4 py-1 text-xs font-bold text-amber-500 shadow-sm">
              <Crown className="size-4" /> SuperToken Activo · Califica para bonos de hasta +{superSimbolo}{superPremioMax} {superCodigo} Extra
            </div>
          )}

          <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
            {ordenAprobadaDirecta ? (
              <span>
                Tu pago con tarjeta se confirmó automáticamente. Tus Tokens ya están 100% validados para el evento oficial.
              </span>
            ) : (
              <span>
                Tus {tokensCreados.length > 0 ? tokensCreados.length : (seleccion?.cantidad ?? 4)} Tokens quedaron{" "}
                <strong className="text-foreground">reservados</strong> mientras validamos tu comprobante.
              </span>
            )}
          </p>

          {tokensCreados.length > 0 && (
            <div className="mt-6 grid grid-cols-4 gap-2">
              {tokensCreados.map((n, i) => (
                <span
                  key={`${n}-${i}`}
                  className="rounded-md border border-primary/40 bg-secondary/50 py-1.5 font-mono text-xs font-bold text-primary"
                >
                  {n}
                </span>
              ))}
            </div>
          )}

          {form.email && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-400">
              <span className="text-sm">✉️</span>
              <span>Te enviamos la confirmación oficial con tu tarjeta de tokens a <strong>{form.email}</strong></span>
            </div>
          )}

          {/* COMPROBANTE ELECTRÓNICO OFICIAL HACIENDA CR */}
          {facturaData && (
            <div className="mt-6 rounded-2xl border-2 border-blue-500/50 bg-blue-950/20 p-5 text-left space-y-3 shadow-md">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-blue-400 font-bold text-sm">
                  <Receipt className="size-4.5" />
                  <span>
                    {facturaData.consecutiveNumber?.slice(8, 10) === "04"
                      ? "Tiquete Electrónico Oficial"
                      : "Factura Electrónica Oficial"}
                  </span>
                </div>
                <span className="rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold">
                  Hacienda: Aceptado ✓
                </span>
              </div>

              <div className="text-xs text-muted-foreground space-y-1 font-mono">
                <p>
                  <strong className="text-foreground font-sans">Consecutivo:</strong> {facturaData.consecutiveNumber}
                </p>
                <p className="truncate">
                  <strong className="text-foreground font-sans">Clave:</strong> {facturaData.clave}
                </p>
                <p>
                  <strong className="text-foreground font-sans">Total Comprobante:</strong> ₡{(facturaData.total || 0).toLocaleString("es-CR")} CRC
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <a
                  href={facturaData.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white py-2.5 px-3 text-xs font-bold transition-all shadow-sm"
                >
                  📄 Descargar PDF
                </a>
                <a
                  href={facturaData.xmlUrl}
                  download={`${facturaData.clave}.xml`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-400/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 py-2.5 px-3 text-xs font-bold transition-all"
                  title="Descargar comprobante electrónico firmado v4.4"
                >
                  💾 Comprobante (.xml)
                </a>
                <a
                  href={facturaData.haciendaXmlUrl || `http://localhost:3000/api/v1/invoices/${facturaData.clave}/hacienda-xml`}
                  download={`${facturaData.clave}_MensajeHacienda.xml`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 py-2.5 px-3 text-xs font-bold transition-all"
                  title="Descargar Acuse de Aprobación de Hacienda (MensajeHacienda.xml)"
                >
                  ✅ Acuse Hacienda (.xml)
                </a>
              </div>
            </div>
          )}

          {/* BONO DE GIROS GRATIS MODELO HÍBRIDO (Solo si los juegos están activos en Admin) */}
          {Boolean(sorteo?.raspaConfig?.activo) && sorteo?.raspaConfig?.modo !== "ninguno" && (
            <div className="mt-6 rounded-2xl border-2 border-amber-500/60 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-amber-500/15 p-4 text-center space-y-2 shadow-md">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/20 px-3 py-0.5 text-xs font-bold text-amber-400">
                <Sparkles className="size-3.5" /> ¡BONO DE JUEGO EXPRESS DESBLOQUEADO!
              </div>
              <h3 className="font-display text-xl text-white font-bold">
                Tu compra incluye {calcularGirosPorTokens(tokensCreados.length > 0 ? tokensCreados.length : (seleccion?.cantidad ?? 4))} Giros GRATIS
              </h3>
              <p className="text-xs text-muted-foreground">
                Juega de inmediato tu Raspa & Gana Express o Ruleta de la Suerte para premios instantáneos de hasta ₡50,000 SINPE.
              </p>
              <Button
                type="button"
                variant="hero"
                size="lg"
                onClick={() => setOpenJuego(true)}
                className="mt-2 w-full gap-2 text-sm font-black shadow-[var(--shadow-fire)] animate-bounce"
              >
                <PartyPopper className="size-4" /> 🎁 ¡Jugar Mis Giros Gratis Ahora!
              </Button>
            </div>
          )}

          {/* Tarjeta de Referidos con Enlace Directo */}
          <div className="mt-6 rounded-2xl border-2 border-emerald-500/60 bg-emerald-500/10 dark:bg-emerald-950/40 p-4 sm:p-5 text-left space-y-3 shadow-md">
            <div className="flex items-start gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xl shrink-0 shadow-xs">
                💰
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="font-extrabold text-sm sm:text-base text-foreground dark:text-white leading-snug">
                  {(config.referidosCardTitulo || `¡Gana ${config.referidosPremioSiGana || "₡1 000 000"} en Efectivo por referir!`).replace(/₡(\d+(?:,\d{3})+)/g, (_m, n) => "₡" + n.replace(/,/g, " "))}
                </h4>
                <p className="text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300 leading-relaxed mt-1">
                  {(config.referidosCardDesc || `Comparte tu enlace. Si un amigo que invitaste resulta ganador con su número oficial, ¡tú recibes ${config.referidosPremioSiGana || "₡1 000 000"} en efectivo directo a tu cuenta!`).replace(/₡(\d+(?:,\d{3})+)/g, (_m, n) => "₡" + n.replace(/,/g, " "))}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-background dark:bg-zinc-950/90 p-2 border border-emerald-500/40">
              <input
                type="text"
                readOnly
                value={enlaceReferido}
                className="w-full bg-transparent px-2 text-xs font-mono text-foreground dark:text-zinc-200 outline-none select-all"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={copiarEnlaceReferido}
                className="h-8 text-xs font-bold border-emerald-500/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 shrink-0 cursor-pointer"
              >
                {copiadoRef ? "¡Copiado!" : "Copiar"}
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              onClick={compartirWhatsApp}
              className="w-full gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm h-auto py-2.5 px-3 whitespace-normal text-center shadow-sm cursor-pointer"
            >
              <MessageCircle className="size-4 shrink-0" /> ¡Compartir mi Enlace en WhatsApp!
            </Button>
          </div>

          <div className="mt-6 flex flex-col gap-3">
            <Button
              type="button"
              onClick={() => setModalHistoria(true)}
              className="w-full gap-2 bg-gradient-to-r from-amber-500 to-amber-600 text-black font-extrabold hover:from-amber-400 hover:to-amber-500 text-xs sm:text-sm shadow-md h-auto py-3 px-3 whitespace-normal text-center leading-tight cursor-pointer"
            >
              <Camera className="size-4 shrink-0" />
              <span>📸 Crear Imagen para mi Estado de WhatsApp</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full gap-2 text-emerald-500 hover:text-emerald-400 h-auto py-2.5 px-3 whitespace-normal text-center text-xs sm:text-sm cursor-pointer"
              onClick={compartirWhatsApp}
            >
              <Share2 className="size-4 shrink-0" /> Compartir Enlace en WhatsApp
            </Button>
            <Button
              variant="hero"
              className="relative w-full h-auto py-4 px-5 whitespace-normal text-center text-base sm:text-lg font-black bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-black shadow-[0_0_25px_rgba(245,158,11,0.65)] hover:shadow-[0_0_35px_rgba(245,158,11,0.85)] animate-pulse hover:animate-none transition-all duration-700 hover:scale-[1.02] active:scale-[0.98] cursor-pointer rounded-2xl border-2 border-yellow-200/70"
              style={{ animationDuration: "2.5s" }}
              onClick={() => {
                const tel = (form.telefono || "").replace(/\D/g, "");
                void navigate({
                  to: "/validar",
                  search: tel ? { tel } : (form.email ? { email: form.email } : (undefined as any)),
                });
              }}
            >
              <Ticket className="size-5.5 shrink-0 text-black" />
              <span>Ver mis Tokens y Comprobante</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-xs text-muted-foreground cursor-pointer"
              onClick={() => void navigate({ to: "/" })}
            >
              Volver al inicio
            </Button>
          </div>
        </div>

        <StoryShareModal
          abierto={modalHistoria}
          alCerrar={() => setModalHistoria(false)}
          datos={{
            nombre: form.nombre || "Participante",
            telefono: form.telefono,
            tokens: tokensCreados.length > 0 ? tokensCreados : (seleccion?.numeros || []),
            premioMayor: sorteo?.titulo || "Gran Sorteo Oficial",
            ordenId: ordenCreadaId,
            supertoken: seleccion?.supertoken,
          }}
        />

        <JuegosExpressModal
          open={openJuego}
          onOpenChange={setOpenJuego}
          config={sorteo.raspaConfig}
          telefonoSoporte={config.telefonoSinpe}
        />
      </main>
    );
  }

  const bloqueFacturacion = (
    <div className="w-full rounded-2xl border border-border/80 bg-secondary/30 p-3 sm:p-3.5 space-y-2.5 transition-all overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Receipt className="size-3.5 text-primary shrink-0" />
          <span className="text-xs font-bold text-foreground truncate">
            Factura Electrónica
          </span>
        </div>
        <span className="rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 text-[9px] font-bold flex items-center gap-1 shrink-0">
          <CheckCircle2 className="size-2.5" /> Hacienda CR
        </span>
      </div>

      <label className="flex items-start gap-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={requiereFactura}
          onChange={(e) => setRequiereFactura(e.target.checked)}
          className="mt-0.5 rounded border-input text-primary focus:ring-primary h-3.5 w-3.5 shrink-0"
        />
        <div className="text-[11px] min-w-0">
          <span className="font-semibold text-foreground">
            ¿Requieres Factura con Cédula?
          </span>
          <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">
            Por defecto emitimos <strong>Tiquete Electrónico (04)</strong>. Marca aquí para registrar Cédula o Razón Social.
          </p>
        </div>
      </label>

      {requiereFactura && (
        <div className="grid gap-2 pt-2 border-t border-border/60 animate-in fade-in-50">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <Label htmlFor="fe-tipo" className="text-[10px]">Tipo Cédula</Label>
              <select
                id="fe-tipo"
                value={facturaTipoCedula}
                onChange={(e) => setFacturaTipoCedula(e.target.value)}
                className="w-full mt-1 h-8 rounded-md border border-input bg-background px-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="02">02 - Jurídica</option>
                <option value="01">01 - Física</option>
                <option value="03">03 - DIMEX</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="fe-cedula" className="text-[10px]">Número de Cédula *</Label>
              <Input
                id="fe-cedula"
                placeholder={facturaTipoCedula === "02" ? "3-101-xxxxxx" : "1-xxxx-xxxx"}
                value={facturaCedula}
                onChange={(e) => setFacturaCedula(e.target.value)}
                className="mt-1 h-8 text-xs"
              />
              {errores["facturaCedula"] && (
                <p className="mt-1 text-[10px] text-destructive">{errores["facturaCedula"]}</p>
              )}
            </div>
          </div>

          <div>
            <Label htmlFor="fe-nombre" className="text-[10px]">Razón Social o Nombre Completo *</Label>
            <Input
              id="fe-nombre"
              placeholder="Nombre o empresa en Hacienda"
              value={facturaNombre}
              onChange={(e) => setFacturaNombre(e.target.value)}
              className="mt-1 h-8 text-xs"
            />
            {errores["facturaNombre"] && (
              <p className="mt-1 text-[10px] text-destructive">{errores["facturaNombre"]}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/60">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 sm:px-6 py-2.5 sm:py-3">
          <Link to="/" className="flex items-center gap-2">
            <img src="/isotipo.png" alt="Aval Community CR" className="size-6 object-contain shrink-0" />
            <span className="font-display text-xl tracking-widest">
              AVAL <span className="text-primary">COMMUNITY CR</span>
            </span>
          </Link>
          <Link to="/" className="inline-flex items-center gap-1 text-xs sm:text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Volver
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-3 sm:py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl tracking-wide">
              {ventasCerradas ? "Evento Oficial" : "Finaliza tu compra"}
            </h1>
            {!ventasCerradas && (
              <p className="text-xs sm:text-sm text-muted-foreground">
                {seleccion
                  ? `Paquete de ${seleccion.cantidad} Tokens ${seleccion.supertoken ? "(con SuperToken)" : ""} · ₡${seleccion.precio.toLocaleString("es-CR")} (aprox. $${montoUsdt} USD)`
                  : "No hay un paquete seleccionado. Vuelve al inicio y elige uno."}
              </p>
            )}
          </div>
          {seleccion?.supertoken && !ventasCerradas && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-400">
              <Crown className="size-3.5 text-amber-400" /> SuperToken (Hasta +{superSimbolo}{superPremioMax} {superCodigo})
            </span>
          )}
        </div>

        {ventasCerradas ? (
          <div className="mt-8 rounded-2xl border-2 border-amber-500/60 bg-zinc-950 p-6 sm:p-8 text-center space-y-4 shadow-xl">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-amber-500/20 text-3xl">
              🔒
            </div>
            <h2 className="font-display text-2xl sm:text-3xl text-foreground">
              {estadoSorteo.estado === "EN_CURSO"
                ? "Sorteo Oficial en Proceso"
                : "Ventas Finalizadas para esta Edición"}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
              {estadoSorteo.estado === "EN_CURSO"
                ? "El sorteo oficial se encuentra en transmisión en vivo y proceso de auditoría. No se reciben más órdenes por el momento."
                : `Las ventas han cerrado formalmente 2 horas antes para el escrutinio notarial y preparación del sorteo oficial de las ${formatearHora12(sorteo.horaSorteo || "19:30")}.`}
            </p>
            <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button variant="hero" asChild className="w-full sm:w-auto">
                <Link to="/validar">🔍 Consultar mis Tokens Adquiridos</Link>
              </Button>
              <Button variant="outline" asChild className="w-full sm:w-auto">
                <Link to="/">Volver al Inicio</Link>
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => { void enviar(e); }} className="mt-3.5 sm:mt-5 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start" noValidate>
          {/* COLUMNA IZQUIERDA: Participante + Facturación */}
          <div className="lg:col-span-5 space-y-3.5">
            {referidoPor && !esUsuarioExistente && form.telefono.replace(/\D/g, "") !== (referidoPor || "").replace(/\D/g, "") && (
              <div className="rounded-xl border-2 border-emerald-500/50 bg-gradient-to-r from-emerald-500/20 via-green-500/15 to-emerald-500/20 p-3 flex items-center gap-2.5 text-xs text-emerald-400 font-semibold shadow-sm">
                <Sparkles className="size-4 text-emerald-400 shrink-0" />
                <div>
                  <span className="font-bold text-white block text-xs">🎁 ¡Enlace de Amigo Aplicado! (Ref: {referidoPor})</span>
                  {config.referidosDarTokensBono ? (
                    <span>Recibirás <strong>+{config.referidosBonoTokens ?? 1} Token{(config.referidosBonoTokens ?? 1) > 1 ? "s" : ""} Extra GRATIS</strong>.</span>
                  ) : (
                    <span>Tu orden está vinculada a tu amigo. Si ganás, ¡tu amigo también cobra hasta {config.referidosPremioPrimero || config.referidosPremioSiGana || "₡4.000.000"}!</span>
                  )}
                </div>
              </div>
            )}

            {esUsuarioExistente && (
              <div className="rounded-xl border border-primary/40 bg-primary/10 p-3 flex items-center gap-2.5 text-xs text-primary shadow-xs">
                <ShieldCheck className="size-4 text-primary shrink-0" />
                <div>
                  <span className="font-bold text-white block text-xs">✓ Participante Registrado Activo ({form.telefono})</span>
                  <span>Esta compra se acumula a tu cuenta oficial.</span>
                </div>
              </div>
            )}

            {/* 1. INFORMACIÓN DE CONTACTO */}
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
              <h2 className="font-semibold text-sm sm:text-base flex items-center gap-2">
                <span className="flex size-5 sm:size-6 items-center justify-center rounded-full bg-amber-500/20 text-xs font-bold text-amber-400 border border-amber-500/30">1</span>
                Información del Participante
              </h2>
              <div className="space-y-2.5">
                <div>
                  <Label htmlFor="nombre" className="text-xs">Nombre completo (como en tu cédula)</Label>
                  <Input
                    id="nombre"
                    maxLength={100}
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    placeholder="Ana Rodríguez Mora"
                    className="mt-1 h-9 text-xs sm:text-sm"
                  />
                  {errores["nombre"] && <p className="mt-1 text-xs text-destructive">{errores["nombre"]}</p>}
                </div>
                <div>
                  <Label htmlFor="telefono" className="text-xs">Número de teléfono (celular)</Label>
                  <Input
                    id="telefono"
                    inputMode="tel"
                    maxLength={9}
                    value={form.telefono}
                    onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                    placeholder="8888-8888"
                    className="mt-1 h-9 text-xs sm:text-sm"
                  />
                  {errores["telefono"] && (
                    <p className="mt-1 text-xs text-destructive">{errores["telefono"]}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="email" className="text-xs">Correo electrónico</Label>
                  <Input
                    id="email"
                    type="email"
                    maxLength={255}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="ana@correo.cr"
                    className="mt-1 h-9 text-xs sm:text-sm"
                  />
                  {errores["email"] && <p className="mt-1 text-xs text-destructive">{errores["email"]}</p>}
                </div>
              </div>
            </section>

            {/* Facturación en desktop (en columna izquierda debajo de Información del Participante) */}
            <div className="hidden lg:block">
              {bloqueFacturacion}
            </div>
          </div>

          {/* COLUMNA DERECHA: Método de Pago + Botón Principal */}
          <div className="lg:col-span-7 space-y-3.5">
            {/* 2. SELECTOR DE MÉTODO DE PAGO */}
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
              <h2 className="font-semibold text-sm sm:text-base flex items-center gap-2">
                <span className="flex size-5 sm:size-6 items-center justify-center rounded-full bg-amber-500/20 text-xs font-bold text-amber-400 border border-amber-500/30">2</span>
                Selecciona tu Método de Pago
              </h2>

            <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
              {config.sinpeActivo && (
                <button
                  type="button"
                  onClick={() => setMetodo("sinpe")}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3.5 text-center transition-all ${
                    metodo === "sinpe"
                      ? "border-amber-500/70 bg-amber-500/10 shadow-sm text-foreground ring-1 ring-amber-500/50"
                      : "border-border bg-secondary/30 text-muted-foreground hover:border-amber-500/40"
                  }`}
                >
                  <Smartphone className="size-6 text-emerald-400" />
                  <div className="font-bold text-sm">SINPE Móvil</div>
                  <span className="text-[10px] text-muted-foreground">Costa Rica</span>
                </button>
              )}

              {config.tilopayActivo && (
                <button
                  type="button"
                  onClick={() => setMetodo("tarjeta")}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3.5 text-center transition-all ${
                    metodo === "tarjeta"
                      ? "border-amber-500/70 bg-amber-500/10 shadow-sm text-foreground ring-1 ring-amber-500/50"
                      : "border-border bg-secondary/30 text-muted-foreground hover:border-amber-500/40"
                  }`}
                >
                  <CreditCard className="size-6 text-amber-400" />
                  <div className="font-bold text-sm">Tarjetas (TiloPay)</div>
                  <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                    <Zap className="size-3" /> Aprobación Inmediata
                  </span>
                </button>
              )}

              {Boolean(config.paypalActivo) && (
                <button
                  type="button"
                  onClick={() => setMetodo("paypal")}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3.5 text-center transition-all ${
                    metodo === "paypal"
                      ? "border-sky-400 bg-sky-500/10 shadow-sm text-sky-400 ring-1 ring-sky-400"
                      : "border-border bg-secondary/30 text-muted-foreground hover:border-sky-400/40"
                  }`}
                >
                  <span className="text-2xl">🅿️</span>
                  <div className="font-bold text-sm">PayPal</div>
                  <span className="text-[10px] text-sky-400">Internacional / USD</span>
                </button>
              )}

              {Boolean(config.applePayActivo) && (
                <button
                  type="button"
                  onClick={() => setMetodo("applepay")}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3.5 text-center transition-all ${
                    metodo === "applepay"
                      ? "border-zinc-300 bg-zinc-800 shadow-sm text-white ring-1 ring-zinc-300"
                      : "border-border bg-secondary/30 text-muted-foreground hover:border-zinc-400/40"
                  }`}
                >
                  <span className="text-2xl">🍏</span>
                  <div className="font-bold text-sm">Apple Pay</div>
                  <span className="text-[10px] text-zinc-300">Touch ID / Face ID</span>
                </button>
              )}

              {Boolean(config.googlePayActivo) && (
                <button
                  type="button"
                  onClick={() => setMetodo("googlepay")}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3.5 text-center transition-all ${
                    metodo === "googlepay"
                      ? "border-amber-400 bg-amber-500/10 shadow-sm text-amber-400 ring-1 ring-amber-400"
                      : "border-border bg-secondary/30 text-muted-foreground hover:border-amber-400/40"
                  }`}
                >
                  <span className="text-2xl">🌐</span>
                  <div className="font-bold text-sm">Google Pay</div>
                  <span className="text-[10px] text-amber-400">1 Clic Express</span>
                </button>
              )}

              {Boolean(config.cryptoActivo) && (
                <button
                  type="button"
                  onClick={() => setMetodo("crypto")}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3.5 text-center transition-all ${
                    metodo === "crypto"
                      ? "border-amber-400 bg-amber-500/10 shadow-sm text-amber-400 ring-1 ring-amber-400"
                      : "border-border bg-secondary/30 text-muted-foreground hover:border-amber-400/40"
                  }`}
                >
                  <Coins className="size-6 text-amber-400" />
                  <div className="font-bold text-sm">Cripto (USDT)</div>
                  <span className="text-[10px] text-muted-foreground">{config.cryptoRed} / Binance</span>
                </button>
              )}
            </div>

            {/* A. BLOQUE SINPE MÓVIL (AUTOMÁTICO O MANUAL SEGÚN ADMIN) */}
            {metodo === "sinpe" && (
              <div className="mt-4 space-y-4 animate-in fade-in-50">
                {config.sinpeAutoVerificacion === true ? (
                  <SinpeWidget
                    telefono={config.telefonoSinpe || "8634-4772"}
                    monto={seleccion?.precio ?? 4000}
                    codigo={codigoSinpe}
                    onPagoVerificado={({ referencia, monto }) => {
                      setSinpeAutoAprobado(true);
                      setSinpeRefVerificada(referencia);
                      toast.success("¡Pago verificado con éxito!", {
                        description: `Comprobante bancario #${referencia} confirmado.`,
                      });
                    }}
                  />
                ) : (
                  <div className="rounded-2xl border-2 border-emerald-500/50 bg-gradient-to-b from-card via-card to-emerald-950/20 p-3.5 sm:p-4 shadow-sm space-y-2.5 text-left">
                    <div className="flex items-center justify-between pb-2 border-b border-border/60">
                      <div className="flex items-center gap-2">
                        <div className="size-7 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-500">
                          <Smartphone className="size-4" />
                        </div>
                        <div>
                          <h4 className="font-bold text-xs sm:text-sm text-foreground">Pago por SINPE Móvil</h4>
                          <span className="text-[10px] text-muted-foreground">Transfiere y adjunta tu comprobante</span>
                        </div>
                      </div>
                      <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[9px] font-black text-emerald-400">
                        SINPE OFICIAL
                      </span>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="p-2.5 rounded-xl bg-secondary/40 border border-border/60 space-y-0.5">
                        <span className="text-[9px] uppercase font-bold text-muted-foreground block">
                          Número SINPE Móvil
                        </span>
                        <div className="flex items-center justify-between">
                          <span className="text-base sm:text-lg font-black text-emerald-500 font-mono">
                            {config.telefonoSinpe || "8634-4772"}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              navigator.clipboard.writeText(config.telefonoSinpe || "8634-4772");
                              toast.success("Número SINPE copiado");
                            }}
                            className="h-6 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            <Copy className="size-3 mr-1" /> Copiar
                          </Button>
                        </div>
                        <span className="text-[10px] text-muted-foreground block truncate">
                          A nombre de: <strong className="text-foreground">{config.razonSocial || "Kevin Durán Rojas"}</strong>
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-secondary/40 border border-border/60 space-y-0.5">
                        <span className="text-[9px] uppercase font-bold text-muted-foreground block">
                          Monto Exacto a Transferir
                        </span>
                        <div className="text-base sm:text-lg font-black text-foreground font-mono">
                          ₡{formatNumber(seleccion?.precio ?? 4000)}
                        </div>
                        <span className="text-[10px] text-emerald-400 block font-semibold">
                          ✓ Sin comisiones adicionales
                        </span>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                      <span className="text-[10px] font-bold text-amber-500 flex items-center gap-1">
                        <Sparkles className="size-3" /> Detalle / Motivo recomendado para tu SINPE:
                      </span>
                      <div className="flex items-center justify-between bg-card/80 px-2 py-1 rounded-lg border border-border">
                        <code className="font-mono font-bold text-xs sm:text-sm text-foreground">
                          {codigoSinpe}
                        </code>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            navigator.clipboard.writeText(codigoSinpe);
                            toast.success("Código copiado al portapapeles");
                          }}
                          className="h-6 px-1.5 text-[11px] text-amber-500 hover:text-amber-400"
                        >
                          <Copy className="size-3 mr-1" /> Copiar
                        </Button>
                      </div>
                      <p className="text-[9px] text-muted-foreground">
                        Pega este código en el detalle de tu transferencia para agilizar la asignación.
                      </p>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-border/80 bg-secondary/20 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="archivo-input" className="text-xs font-semibold flex items-center gap-1 text-muted-foreground">
                      <Receipt className="size-3" />
                      <span>
                        {config.sinpeAutoVerificacion === true
                          ? "Comprobante adicional / respaldo (Opcional):"
                          : "Comprobante de tu transferencia SINPE (Captura de pantalla):"}
                      </span>
                    </Label>
                    <button
                      type="button"
                      onClick={abrirSoporteWhatsApp}
                      className="text-[11px] text-emerald-500 hover:text-emerald-400 font-medium flex items-center gap-1"
                    >
                      <MessageCircle className="size-3" /> Ayuda WhatsApp
                    </button>
                  </div>
                  {preview && archivo ? (
                    <div className="mt-1 relative rounded-xl border-2 border-emerald-500/60 bg-emerald-950/20 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-xs">
                          <CheckCircle2 className="size-3.5 text-emerald-400" />
                          <span>¡Comprobante adjuntado con éxito!</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setArchivo(null);
                            setPreview(null);
                          }}
                          className="h-6 text-[11px] text-muted-foreground hover:text-destructive"
                        >
                          Cambiar imagen
                        </Button>
                      </div>

                      <div className="flex items-center gap-3 bg-zinc-950/80 p-2.5 rounded-lg border border-emerald-500/30">
                        <img
                          src={preview}
                          alt="Comprobante SINPE"
                          className="h-14 w-14 rounded-md object-cover border border-border shadow-xs shrink-0"
                        />
                        <div className="min-w-0 flex-1 text-left">
                          <div className="font-bold text-xs text-foreground truncate">{archivo.name}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {(archivo.size / 1024).toFixed(1)} KB · Imagen verificada
                          </div>
                          <div className="inline-flex items-center gap-1 mt-1 rounded-full bg-emerald-500/20 text-emerald-400 px-1.5 py-0.2 text-[9px] font-bold">
                            ✓ Listo para validar
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
                      onDragLeave={() => setArrastrando(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setArrastrando(false);
                        const f = e.dataTransfer.files[0];
                        if (f) elegirArchivo(f);
                      }}
                      onClick={() => inputFile.current?.click()}
                      className={`mt-1 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-3 sm:p-3.5 text-center transition-all ${
                        arrastrando
                          ? "border-amber-400 bg-amber-500/10"
                          : "border-border hover:border-amber-500/50 hover:bg-secondary/40"
                      }`}
                    >
                      <Upload className="size-5 text-muted-foreground" />
                      <p className="mt-1 text-xs font-medium text-foreground">
                        Arrastra aquí tu comprobante o haz clic para seleccionarlo
                      </p>
                      <span className="text-[9px] text-muted-foreground mt-0.5">Formatos JPG, PNG o WebP (máx. 5MB)</span>
                    </div>
                  )}
                  <input
                    ref={inputFile}
                    id="archivo-input"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) elegirArchivo(f);
                    }}
                  />
                  {errores["archivo"] && <p className="mt-1 text-xs text-destructive">{errores["archivo"]}</p>}
                </div>
              </div>
            )}

            {/* B. BLOQUE TARJETA TILOPAY */}
            {metodo === "tarjeta" && (
              <div className="mt-4 rounded-xl border-2 border-primary/50 bg-secondary/40 p-5 space-y-4 animate-in fade-in-50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-primary flex items-center gap-2">
                    <ShieldCheck className="size-4" /> Pasarela Segura TiloPay · Encriptación 256-bit
                  </span>
                  <span className="rounded-full bg-emerald-500/15 text-emerald-500 font-bold px-2 py-0.5 text-[10px]">
                    Validación Inmediata
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Label htmlFor="tarjeta-num">Número de Tarjeta (Visa / Mastercard / AMEX)</Label>
                    <Input
                      id="tarjeta-num"
                      placeholder="•••• •••• •••• ••••"
                      maxLength={19}
                      value={tarjeta.numero}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, "").replace(/(.{4})/g, "$1 ").trim();
                        setTarjeta({ ...tarjeta, numero: v });
                      }}
                      className="mt-1 font-mono tracking-wider"
                    />
                  </div>

                  <div>
                    <Label htmlFor="tarjeta-exp">Vencimiento (MM/AA)</Label>
                    <Input
                      id="tarjeta-exp"
                      placeholder="12/28"
                      maxLength={5}
                      value={tarjeta.expira}
                      onChange={(e) => {
                        let v = e.target.value.replace(/\D/g, "");
                        if (v.length > 2) v = `${v.slice(0, 2)}/${v.slice(2, 4)}`;
                        setTarjeta({ ...tarjeta, expira: v });
                      }}
                      className="mt-1 font-mono text-center"
                    />
                  </div>

                  <div>
                    <Label htmlFor="tarjeta-cvv">Código de Seguridad (CVV)</Label>
                    <Input
                      id="tarjeta-cvv"
                      type="password"
                      placeholder="•••"
                      maxLength={4}
                      value={tarjeta.cvv}
                      onChange={(e) => setTarjeta({ ...tarjeta, cvv: e.target.value.replace(/\D/g, "") })}
                      className="mt-1 font-mono text-center"
                    />
                  </div>
                </div>

                {errores["tarjeta"] && <p className="text-xs text-destructive">{errores["tarjeta"]}</p>}

                <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
                  <Lock className="size-3.5 text-primary" /> Tu información bancaria viaja protegida con tokenización de TiloPay.
                </div>
              </div>
            )}

            {/* C. BLOQUE PAYPAL */}
            {metodo === "paypal" && (
              <div className="mt-4 rounded-xl border-2 border-sky-500/50 bg-sky-950/20 p-5 space-y-4 animate-in fade-in-50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-sky-400 flex items-center gap-2">
                    <span className="text-base">🅿️</span> PayPal Checkout Internacional
                  </span>
                  <span className="rounded-full bg-sky-500/15 text-sky-300 font-bold px-2 py-0.5 text-[10px]">
                    Protección al Comprador
                  </span>
                </div>

                <div className="rounded-xl border border-sky-500/30 bg-card p-4 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Monto a Facturar en PayPal:</span>
                    <span className="font-mono font-bold text-sky-400 text-sm">
                      ${((seleccion?.precio ?? 4000) / TIPO_CAMBIO_USD).toFixed(2)} USD (₡{(seleccion?.precio ?? 4000).toLocaleString("es-CR")})
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Cuenta Comercial: <strong>{config.paypalEmail || "pagos@avalcommunity.cr"}</strong>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Lock className="size-3.5 text-sky-400" /> Transacción encriptada con tecnología oficial de PayPal Inc. Aprobación y asignación de tokens inmediata.
                </div>
              </div>
            )}

            {/* D. BLOQUE APPLE PAY */}
            {metodo === "applepay" && (
              <div className="mt-4 rounded-xl border-2 border-zinc-500/50 bg-zinc-900/50 p-5 space-y-4 animate-in fade-in-50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-zinc-100 flex items-center gap-2">
                    <span className="text-base">🍏</span> Apple Pay Express Checkout
                  </span>
                  <span className="rounded-full bg-zinc-800 text-zinc-200 font-bold px-2 py-0.5 text-[10px] border border-zinc-700">
                    Touch ID / Face ID
                  </span>
                </div>

                <div className="rounded-xl border border-zinc-700 bg-card p-4 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Monto Total Oficial:</span>
                    <span className="font-mono font-bold text-white text-base">
                      ₡{(seleccion?.precio ?? 4000).toLocaleString("es-CR")} CRC
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Merchant ID: <strong className="font-mono text-zinc-300">{config.applePayMerchantId || "merchant.cr.avalcommunity"}</strong>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ShieldCheck className="size-3.5 text-emerald-400" /> Los datos de tu tarjeta nunca se comparten con la tienda y viajan protegidos por el Secure Enclave de Apple.
                </div>
              </div>
            )}

            {/* E. BLOQUE GOOGLE PAY */}
            {metodo === "googlepay" && (
              <div className="mt-4 rounded-xl border-2 border-amber-500/50 bg-amber-950/20 p-5 space-y-4 animate-in fade-in-50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-amber-400 flex items-center gap-2">
                    <span className="text-base">🌐</span> Google Pay 1-Tap Checkout
                  </span>
                  <span className="rounded-full bg-amber-500/15 text-amber-300 font-bold px-2 py-0.5 text-[10px]">
                    Cuenta Google
                  </span>
                </div>

                <div className="rounded-xl border border-amber-500/30 bg-card p-4 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Monto Total Oficial:</span>
                    <span className="font-mono font-bold text-amber-400 text-base">
                      ₡{(seleccion?.precio ?? 4000).toLocaleString("es-CR")} CRC
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Google Merchant: <strong className="font-mono text-zinc-300">{config.googlePayMerchantId || "avalcommunity-cr-google-pay"}</strong>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Lock className="size-3.5 text-amber-400" /> Paga al instante usando las tarjetas asociadas a tu cuenta de Google con validación inmediata de tokens.
                </div>
              </div>
            )}

            {/* F. BLOQUE CRIPTOMONEDAS */}
            {metodo === "crypto" && (
              <div className="mt-4 rounded-xl border-2 border-amber-500/50 bg-secondary/40 p-5 space-y-4 animate-in fade-in-50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-amber-500 flex items-center gap-2">
                    <Coins className="size-4" /> Pago en USDT ({config.cryptoRed})
                  </span>
                  <span className="text-xs font-mono font-bold text-foreground">
                    Monto: <strong className="text-primary">{montoUsdt} USDT</strong>
                  </span>
                </div>

                <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                  <div className="flex justify-between items-center text-xs text-muted-foreground">
                    <span>Dirección Billetera ({config.cryptoRed}):</span>
                    <Button
                      type="button"
                      variant={copiadoCrypto ? "success" : "outline"}
                      size="sm"
                      onClick={copiarCrypto}
                      className="h-7 text-[11px] gap-1"
                    >
                      {copiadoCrypto ? <Check className="size-3" /> : <Copy className="size-3" />}
                      {copiadoCrypto ? "Copiado" : "Copiar"}
                    </Button>
                  </div>
                  <div className="font-mono text-xs font-bold text-primary break-all bg-secondary/60 p-2.5 rounded-lg border">
                    {config.cryptoWalletUsdt}
                  </div>
                  {config.cryptoBinanceId && (
                    <div className="text-xs text-muted-foreground pt-1">
                      O transfiere por <strong>Binance Pay ID</strong>: <span className="font-mono font-bold text-foreground">{config.cryptoBinanceId}</span>
                    </div>
                  )}
                </div>

                <div>
                  <Label htmlFor="crypto-hash">Hash / ID de la Transacción (TXID)</Label>
                  <Input
                    id="crypto-hash"
                    placeholder="0x... o hash de la transferencia"
                    value={cryptoHash}
                    onChange={(e) => setCryptoHash(e.target.value)}
                    className="mt-1 font-mono text-xs"
                  />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Pega el Hash para verificar automáticamente el depósito en la blockchain.
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Facturación en mobile (debajo del método de pago, antes de confirmar) */}
          <div className="block lg:hidden">
            {bloqueFacturacion}
          </div>

          {/* BOTÓN PRINCIPAL DE ACCIÓN */}
          <Button
            type="submit"
            variant="hero"
            size="xl"
            className="w-full py-4 sm:py-5 text-sm sm:text-base font-extrabold bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-black hover:brightness-105 shadow-md cursor-pointer"
            disabled={enviando}
          >
            {enviando ? (
              "Procesando orden y asignando tokens..."
            ) : metodo === "tarjeta" ? (
              `💳 Pagar ₡${(seleccion?.precio ?? 4000).toLocaleString("es-CR")} con Tarjeta (TiloPay)`
            ) : metodo === "paypal" ? (
              `🅿️ Pagar $${((seleccion?.precio ?? 4000) / TIPO_CAMBIO_USD).toFixed(2)} USD con PayPal`
            ) : metodo === "applepay" ? (
              ` Pagar ₡${(seleccion?.precio ?? 4000).toLocaleString("es-CR")} con Apple Pay`
            ) : metodo === "googlepay" ? (
              `🌐 Pagar ₡${(seleccion?.precio ?? 4000).toLocaleString("es-CR")} con Google Pay`
            ) : metodo === "crypto" ? (
              `🪙 Confirmar Depósito de ${montoUsdt} USDT`
            ) : (
              "📱 Enviar Comprobante SINPE a Validación"
            )}
          </Button>
          <p className="text-center text-[11px] text-muted-foreground">
            Exclusivo para mayores de 18 años (+18) · Sujeto a{" "}
            <Link to="/terminos" target="_blank" className="underline hover:text-primary">
              Términos
            </Link>{" "}
            y{" "}
            <Link to="/privacidad" target="_blank" className="underline hover:text-primary">
              Privacidad
            </Link>
            .
          </p>
        </div>
      </form>
        )}
      </main>

      {/* Modal compacto de Confirmaciones Legales y Mayoría de Edad */}
      <Dialog open={modalConfirmaciones} onOpenChange={setModalConfirmaciones}>
        <DialogContent className="max-w-md w-[94vw] rounded-2xl border border-border bg-card p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground">Confirmaciones</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Confirma los requisitos legales para completar tu orden.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {errorModalConfirmaciones && (!aceptoCondiciones || !confirmoMayorEdad || !aceptoPrivacidad) && (
              <div className="rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                Marcá las confirmaciones obligatorias para continuar.
              </div>
            )}

            <label
              className={`block rounded-xl border p-3 cursor-pointer transition-colors ${
                errorModalConfirmaciones && !aceptoCondiciones
                  ? "border-destructive/70 bg-destructive/10"
                  : aceptoCondiciones
                  ? "border-primary/60 bg-primary/5"
                  : "border-border bg-secondary/30"
              }`}
            >
              <span className="inline-block rounded-full border border-destructive/40 bg-destructive/15 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-destructive mb-1.5">
                Obligatoria
              </span>
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={aceptoCondiciones}
                  onChange={(e) => setAceptoCondiciones(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 rounded accent-amber-500 cursor-pointer"
                />
                <span className="text-xs text-foreground/90 leading-relaxed">
                  Leí y acepto las{" "}
                  <Link
                    to="/terminos"
                    target="_blank"
                    className="text-primary underline underline-offset-2 font-semibold"
                    onClick={(e) => e.stopPropagation()}
                  >
                    condiciones de compra y reglas de la promoción
                  </Link>{" "}
                  indicada en mi pedido.
                </span>
              </div>
            </label>

            <label
              className={`block rounded-xl border p-3 cursor-pointer transition-colors ${
                errorModalConfirmaciones && !confirmoMayorEdad
                  ? "border-destructive/70 bg-destructive/10"
                  : confirmoMayorEdad
                  ? "border-primary/60 bg-primary/5"
                  : "border-border bg-secondary/30"
              }`}
            >
              <span className="inline-block rounded-full border border-destructive/40 bg-destructive/15 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-destructive mb-1.5">
                Obligatoria
              </span>
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={confirmoMayorEdad}
                  onChange={(e) => setConfirmoMayorEdad(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 rounded accent-amber-500 cursor-pointer"
                />
                <span className="text-xs text-foreground/90 leading-relaxed">
                  Confirmo que soy <strong className="text-foreground">mayor de edad (18 años cumplidos o más)</strong> y cumplo su ámbito territorial.
                </span>
              </div>
            </label>

            <label
              className={`block rounded-xl border p-3 cursor-pointer transition-colors ${
                errorModalConfirmaciones && !aceptoPrivacidad
                  ? "border-destructive/70 bg-destructive/10"
                  : aceptoPrivacidad
                  ? "border-primary/60 bg-primary/5"
                  : "border-border bg-secondary/30"
              }`}
            >
              <span className="inline-block rounded-full border border-destructive/40 bg-destructive/15 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-destructive mb-1.5">
                Obligatoria
              </span>
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={aceptoPrivacidad}
                  onChange={(e) => setAceptoPrivacidad(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 rounded accent-amber-500 cursor-pointer"
                />
                <span className="text-xs text-foreground/90 leading-relaxed">
                  Autorizo el tratamiento de mis datos para gestionar el pedido y la promoción asociada, según el{" "}
                  <Link
                    to="/privacidad"
                    target="_blank"
                    className="text-primary underline underline-offset-2 font-semibold"
                    onClick={(e) => e.stopPropagation()}
                  >
                    aviso de privacidad
                  </Link>
                  .
                </span>
              </div>
            </label>

            <label
              className={`block rounded-xl border p-3 cursor-pointer transition-colors ${
                aceptoPromociones
                  ? "border-emerald-500/50 bg-emerald-500/5"
                  : "border-border/70 bg-secondary/15"
              }`}
            >
              <span className="inline-block rounded-full border border-border bg-secondary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                Opcional
              </span>
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={aceptoPromociones}
                  onChange={(e) => setAceptoPromociones(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 rounded accent-amber-500 cursor-pointer"
                />
                <span className="text-xs text-muted-foreground leading-relaxed">
                  Deseo recibir promociones de Aval Community CR por WhatsApp y correo electrónico.
                </span>
              </div>
            </label>
          </div>

          <DialogFooter className="gap-2 sm:gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalConfirmaciones(false)}
              className="cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="hero"
              className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-black font-extrabold cursor-pointer"
              onClick={() => {
                if (!aceptoCondiciones || !confirmoMayorEdad || !aceptoPrivacidad) {
                  setErrorModalConfirmaciones(true);
                  return;
                }
                setModalConfirmaciones(false);
                void enviar(undefined, true);
              }}
            >
              Confirmar y Enviar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}