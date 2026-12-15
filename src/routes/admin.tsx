import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ExternalLink, Flame, LogOut, Menu, Search } from "lucide-react";
import { actualizarEstadoOrden, fetchOrdenes, quitarSuperTokenOrden, type Orden } from "@/lib/orders";
import {
  fetchClientes,
  fetchConfig,
  fetchInstantaneos,
  fetchInventario,
  fetchPremios,
  fetchSorteo,
  upsertConfig,
  type Cliente,
  type Config,
  type Inventario,
  type PremioInstantaneo,
  type Premio,
  type Sorteo,
  CONFIG_DEFAULT,
  SORTEO_DEFAULT,
  PREMIOS_DEFAULT,
} from "@/lib/admin-store";
import { AdminSidebar, SECCIONES, type AdminSeccion } from "@/components/admin/AdminSidebar";
import { CentroControlSection } from "@/components/admin/CentroControlSection";
import { ResumenSection } from "@/components/admin/ResumenSection";
import { SinpeAutoSection } from "@/components/admin/SinpeAutoSection";
import { RematesSection } from "@/components/admin/RematesSection";
import { PagosSection } from "@/components/admin/PagosSection";
import { FacturacionSection } from "@/components/admin/FacturacionSection";
import { PremiosSection } from "@/components/admin/PremiosSection";
import { RaspaSection } from "@/components/admin/RaspaSection";
import { InventarioSection } from "@/components/admin/InventarioSection";
import { EscrutinioSection } from "@/components/admin/EscrutinioSection";
import { ClientesSection } from "@/components/admin/ClientesSection";
import { ReferidosSection } from "@/components/admin/ReferidosSection";
import { ReglamentoNotarialSection } from "@/components/admin/ReglamentoNotarialSection";
import { ImpactoSocialSection } from "@/components/admin/ImpactoSocialSection";
import { SponsorsSection } from "@/components/admin/SponsorsSection";
import { QrFlyerSection } from "@/components/admin/QrFlyerSection";
import { ConfigSection } from "@/components/admin/ConfigSection";
import { DisenoWebSection } from "@/components/admin/DisenoWebSection";
import { UsuariosPermisosSection } from "@/components/admin/UsuariosPermisosSection";
import { AuditoriaSection } from "@/components/admin/AuditoriaSection";
import { registrarAuditoria } from "@/lib/audit-logger";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { getAdminSession, setAdminSession, clearAdminSession } from "@/routes/login";
import type { AdminSessionUser } from "@/lib/admin-roles";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Consola Administrativa | Aval Community CR" },
      {
        name: "description",
        content:
          "Consola administrativa de Aval Community CR: métricas, pagos SINPE, dinámica de premios, inventario, escrutinio y CRM de clientes.",
      },
      { property: "og:title", content: "Consola Administrativa | Aval Community CR" },
      { property: "og:description", content: "Panel de administración y gestión oficial de Aval Community CR." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Admin,
});

function Admin() {
  const navigate = useNavigate();
  const [seccion, setSeccion] = useState<AdminSeccion>(() => {
    if (typeof window !== "undefined") {
      const s = new URLSearchParams(window.location.search).get("seccion") as AdminSeccion;
      const sesion = getAdminSession();
      if (sesion && !sesion.esSuperadmin && sesion.permisos && sesion.permisos.length > 0) {
        if (s && sesion.permisos.includes(s)) return s;
        return sesion.permisos[0];
      }
      if (s && SECCIONES.some((sec) => sec.id === s)) return s;
    }
    return "resumen";
  });

  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("seccion") as AdminSeccion;
    const sesion = getAdminSession();
    if (sesion && !sesion.esSuperadmin && sesion.permisos && sesion.permisos.length > 0) {
      if (!s || !sesion.permisos.includes(s)) {
        setSeccion(sesion.permisos[0]);
        return;
      }
    }
    if (s && SECCIONES.some((sec) => sec.id === s)) {
      setSeccion(s);
    }
  }, []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [ordenes, setOrdenes] = useState<Orden[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [premios, setPremios] = useState<Premio[]>(PREMIOS_DEFAULT);
  const [sorteo, setSorteo] = useState<Sorteo>(SORTEO_DEFAULT);
  const [inventario, setInventario] = useState<Inventario | null>(null);
  const [instantaneos, setInstantaneos] = useState<PremioInstantaneo[]>([]);
  const [config, setConfig] = useState<Config>(CONFIG_DEFAULT);
  const [cargando, setCargando] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [sessionUser, setSessionUser] = useState<AdminSessionUser | null>(() => {
    if (typeof window !== "undefined") {
      return getAdminSession();
    }
    return null;
  });

  useEffect(() => {
    // 1. Validar autenticación
    const sesion = getAdminSession();
    if (!sesion) {
      void navigate({ to: "/login" });
      return;
    }

    const cleanEmail = (sesion.email || "").toLowerCase().trim();
    const esSuper = cleanEmail === "admin@avalmotors.cr";
    setUserEmail(sesion.email ?? "Admin");

    // Sincronizar permisos en tiempo real desde Supabase para este usuario
    void (async () => {
      try {
        const { fetchAdminRolesConfig, TODAS_LAS_SECCIONES } = await import("@/lib/admin-roles");
        const cfg = await fetchAdminRolesConfig();

        let permisosActuales: AdminSeccion[] = TODAS_LAS_SECCIONES;
        if (!esSuper) {
          const sub = cfg.subadmins.find(
            (s) =>
              s.email.toLowerCase() === cleanEmail ||
              s.aliasEmail?.toLowerCase() === cleanEmail ||
              (cleanEmail === "avalcommunity.cr" && s.email.includes("avalcommunity.cr")),
          );
          permisosActuales =
            sub?.permisos && sub.permisos.length > 0
              ? sub.permisos
              : ["pagos", "inventario", "clientes"];
        }

        const userActualizado: AdminSessionUser = {
          ...sesion,
          email: sesion.email,
          nombre: sesion.nombre,
          esSuperadmin: esSuper,
          permisos: permisosActuales,
        };
        setSessionUser(userActualizado);
        setAdminSession(userActualizado);

        // Si la sección actual no está permitida, cambiar de inmediato a la primera permitida
        const sUrl = new URLSearchParams(window.location.search).get("seccion") as AdminSeccion;
        let seccionInicial = sUrl || "resumen";
        if (!esSuper) {
          permisosActuales = permisosActuales.filter((p) => p !== "auditoria" && p !== "usuarios");
          if (!sUrl || !permisosActuales.includes(sUrl) || sUrl === "auditoria" || sUrl === "usuarios") {
            const primera = permisosActuales[0] || "pagos";
            seccionInicial = primera;
            setSeccion(primera);
            const url = new URL(window.location.href);
            url.searchParams.set("seccion", primera);
            window.history.replaceState({}, "", url.toString());
          }
        }

        const labelInicio = SECCIONES.find((sec) => sec.id === seccionInicial)?.label || seccionInicial;
        if (seccionInicial !== "auditoria") {
          void registrarAuditoria({
            accion: "ACCESO_SECCION",
            titulo: `Entró a "${labelInicio}"`,
            detalles: `${sesion.nombre || sesion.email} ingresó al panel y abrió la sección ${labelInicio}.`,
            seccion: seccionInicial,
            usuarioOverride: {
              email: sesion.email,
              nombre: sesion.nombre || sesion.email,
              esSuperadmin: esSuper,
            },
          });
        }
      } catch (err) {
        console.warn("Error sincronizando roles en tiempo real:", err);
      }
    })();

    // 2. Cargar datos
    void recargarDatos().finally(() => setCargando(false));
  }, [navigate]);

  const recargarDatos = async () => {
    try {
      const [ordenesData, premiosData, sorteoData, inventarioData, instantaneosData, configData] =
        await Promise.all([
          fetchOrdenes(),
          fetchPremios(),
          fetchSorteo(),
          fetchInventario(),
          fetchInstantaneos(),
          fetchConfig(),
        ]);

      setOrdenes(ordenesData);
      setPremios(premiosData);
      setSorteo(sorteoData);
      setInventario(inventarioData);
      setInstantaneos(instantaneosData);
      setConfig(configData);
      setClientes(await fetchClientes(ordenesData));
    } catch (err) {
      console.warn("Carga administrativa completada con fallbacks:", err);
    }
  };

  const cerrarSesion = async () => {
    void registrarAuditoria({
      accion: "LOGOUT",
      titulo: "Cierre de sesión",
      detalles: `El usuario ${sessionUser?.nombre || sessionUser?.email || "Administrador"} cerró su sesión en el panel.`,
      seccion: "seguridad",
    });
    clearAdminSession();
    try {
      await supabase.auth.signOut();
    } catch {}
    toast.success("Sesión cerrada");
    void navigate({ to: "/login" });
  };

  const cambiarEstado = async (id: string, estado: Orden["estado"]) => {
    try {
      await actualizarEstadoOrden(id, estado);
      setOrdenes((prev) => prev.map((o) => (o.id === id ? { ...o, estado } : o)));

      const ordenObj = ordenes.find((o) => o.id === id);
      const accion =
        estado === "aprobada"
          ? "APROBAR_ORDEN"
          : estado === "pendiente"
            ? "APROBAR_ORDEN"
            : "RECHAZAR_ORDEN";
      const titulo =
        estado === "aprobada"
          ? "Aprobó transacción de pago"
          : estado === "pendiente"
            ? "Devolvió orden rechazada a pendiente"
            : "Rechazó transacción de pago";
      const detalles = `${sessionUser?.nombre || "Administrador"} marcó la orden #${id} como ${estado.toUpperCase()}${
        ordenObj ? ` (${ordenObj.cantidad} tokens · ₡${Number(ordenObj.monto || 0).toLocaleString("es-CR")})` : ""
      }.`;

      void registrarAuditoria({
        accion,
        titulo,
        detalles,
        seccion: "pagos",
        metadata: { ordenId: id, estado, cantidad: ordenObj?.cantidad, monto: ordenObj?.monto },
      });
    } catch (err) {
      console.error(err);
      toast.error("Error al actualizar estado en Supabase");
    }
  };

  const quitarSuperToken = async (id: string, nuevoPrecio: number) => {
    try {
      await quitarSuperTokenOrden(id, nuevoPrecio);
      setOrdenes((prev) =>
        prev.map((o) =>
          o.id === id ? { ...o, supertoken: false, monto_supertoken: 0, precio: nuevoPrecio } : o
        )
      );
      toast.success("SuperToken eliminado de la orden", {
        description: `La orden #${id} ahora es una orden normal (₡${nuevoPrecio.toLocaleString("es-CR")}).`,
      });
    } catch (err) {
      console.error(err);
      toast.error("Error al quitar SuperToken en Supabase");
    }
  };

  const handleCambiarSeccion = (s: AdminSeccion) => {
    const email = sessionUser?.email?.toLowerCase();
    const esSuper = Boolean(
      sessionUser?.esSuperadmin === true &&
      email === "admin@avalmotors.cr"
    );

    if (s === "auditoria" || s === "usuarios") {
      if (!esSuper) {
        toast.error("Acceso restringido: Esta sección es exclusiva del Super Administrador");
        return;
      }
    }

    const permisos = sessionUser?.permisos || [];
    if (!esSuper && !permisos.includes(s)) {
      toast.error("No tienes permiso para acceder a esta sección");
      return;
    }

    const anterior = seccion;
    setSeccion(s);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("seccion", s);
      window.history.replaceState({}, "", url.toString());
    }

    if (anterior !== s) {
      if (s !== "auditoria") {
        const labelSeccion = SECCIONES.find((sec) => sec.id === s)?.label || s;
        void registrarAuditoria({
          accion: "ACCESO_SECCION",
          titulo: `Entró a "${labelSeccion}"`,
          detalles: `${sessionUser?.nombre || sessionUser?.email || "Usuario"} abrió y navegó a la sección ${labelSeccion}.`,
          seccion: s,
        });
      }
    }
  };

  const pendientes = ordenes.filter((o) => o.estado === "pendiente");
  const aprobadas = ordenes.filter((o) => o.estado === "aprobada");
  const vendidos = aprobadas.reduce((s, o) => s + o.cantidad, 0);
  const reservados = pendientes.reduce((s, o) => s + o.cantidad, 0);
  const titulo = SECCIONES.find((s) => s.id === seccion)?.label ?? "Resumen";

  return (
    <div className="admin-light min-h-screen bg-background">
      <AdminSidebar
        activa={seccion}
        onChange={handleCambiarSeccion}
        pendientes={pendientes.length}
        userEmail={userEmail}
        permisos={sessionUser?.permisos}
        esSuperadmin={sessionUser?.esSuperadmin !== false}
        onLogout={cerrarSesion}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
      />

      <div className="lg:pl-64">
        <header className="sticky top-0 z-10 border-b border-border bg-card/95 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden shrink-0 h-9 w-9"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menú de navegación"
              >
                <Menu className="size-5" />
              </Button>
              <div>
                <h1 className="text-lg sm:text-xl font-bold">{titulo}</h1>
                <p className="text-xs sm:text-sm text-muted-foreground line-clamp-1">
                  {sorteo.nombre || "Aval Community CR"} · consola de administración
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const nueva = !config.ventasActivas;
                  const actualizado = { ...config, ventasActivas: nueva };
                  setConfig(actualizado);
                  try {
                    await upsertConfig(actualizado);
                    toast.success(nueva ? "🟢 ¡Ventas Públicas Activadas!" : "🟡 ¡Modo Preventa / Promocional Activado!");
                  } catch (err) {
                    console.error(err);
                    toast.error("Error al guardar estado");
                  }
                }}
                className={`cursor-pointer px-3 py-1.5 rounded-full text-xs font-bold border transition-colors flex items-center gap-1.5 ${
                  config.ventasActivas
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25"
                    : "bg-amber-500/15 border-amber-500/40 text-amber-400 hover:bg-amber-500/25"
                }`}
                title="Haz clic para alternar entre Modo Promocional y Venta Directa"
              >
                <span className={`size-2 rounded-full ${config.ventasActivas ? "bg-emerald-400" : "bg-amber-400"} animate-pulse`} />
                {config.ventasActivas ? "🟢 Venta Abierta" : "🟡 Modo Promo"}
              </button>

              <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
                <Link to="/validar">
                  <Search className="size-4" /> Validar Tokens
                </Link>
              </Button>
              <Button variant="default" size="sm" asChild className="h-8 px-2.5 sm:px-3 text-xs sm:text-sm">
                <Link to="/">
                  <Flame className="size-4 text-primary" /> <span className="hidden xs:inline">Ver </span>Sitio Web <ExternalLink className="size-3.5 opacity-70" />
                </Link>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => { void cerrarSesion(); }} title="Cerrar sesión" className="h-8 w-8 p-0">
                <LogOut className="size-4" />
              </Button>
            </div>
          </div>
        </header>

        <main className="px-6 py-6">
          {cargando ? (
            <div className="flex h-64 items-center justify-center">
              <div className="size-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            </div>
          ) : (
            <>
              {seccion === "resumen" ? (
                <ResumenSection
                  ordenes={ordenes}
                  onIrAPagos={() => setSeccion("pagos")}
                  onIrACentroControl={() => setSeccion("centroControl")}
                  esSuperadmin={sessionUser?.esSuperadmin}
                  tienePermisoCentroControl={sessionUser?.permisos.includes("centroControl")}
                />
              ) : null}
              {seccion === "centroControl" ? (
                <CentroControlSection
                  config={config}
                  setConfig={setConfig}
                  sorteo={sorteo}
                  setSorteo={setSorteo}
                  onIrASeccion={setSeccion}
                  ordenes={ordenes}
                  onRecargarDatos={recargarDatos}
                />
              ) : null}
              {seccion === "sinpeAuto" ? (
                <SinpeAutoSection
                  ordenes={ordenes}
                  onEstadoOrden={cambiarEstado}
                  config={config}
                  setConfig={setConfig}
                />
              ) : null}
              {seccion === "remates" ? <RematesSection /> : null}
              {seccion === "pagos" ? (
                <PagosSection
                  ordenes={ordenes}
                  onEstado={cambiarEstado}
                  onQuitarSuperToken={quitarSuperToken}
                  config={config}
                />
              ) : null}
              {seccion === "facturacion" ? (
                <FacturacionSection ordenes={ordenes} />
              ) : null}
              {seccion === "sorteos" ? (
                <PremiosSection
                  premios={premios}
                  setPremios={setPremios}
                  sorteo={sorteo}
                  setSorteo={setSorteo}
                  config={config}
                  setConfig={setConfig}
                  onIrARaspa={() => setSeccion("raspa")}
                  ordenes={ordenes}
                  onRecargarDatos={recargarDatos}
                />
              ) : null}
              {seccion === "raspa" ? (
                <RaspaSection
                  sorteo={sorteo}
                  setSorteo={setSorteo}
                  ordenes={ordenes}
                />
              ) : null}
              {seccion === "inventario" ? (
                <InventarioSection
                  sorteo={sorteo}
                  setSorteo={setSorteo}
                  inventario={inventario}
                  setInventario={setInventario}
                  instantaneos={instantaneos}
                  setInstantaneos={setInstantaneos}
                  vendidos={vendidos}
                  reservados={reservados}
                />
              ) : null}
              {seccion === "escrutinio" ? (
                <EscrutinioSection ordenes={ordenes} premios={premios} config={config} sorteo={sorteo} />
              ) : null}
              {seccion === "clientes" ? <ClientesSection clientes={clientes} /> : null}
              {seccion === "referidos" ? (
                <ReferidosSection ordenes={ordenes} config={config} setConfig={setConfig} />
              ) : null}
              {seccion === "legal" ? (
                <ReglamentoNotarialSection config={config} setConfig={setConfig} sorteo={sorteo} />
              ) : null}
              {seccion === "social" ? <ImpactoSocialSection /> : null}
              {seccion === "sponsors" ? <SponsorsSection /> : null}
              {seccion === "qrFlyer" ? <QrFlyerSection /> : null}
              {seccion === "disenoWeb" ? <DisenoWebSection config={config} setConfig={setConfig} /> : null}
              {seccion === "config" ? (
                <ConfigSection config={config} setConfig={setConfig} onCambiarSeccion={handleCambiarSeccion} />
              ) : null}
              {seccion === "usuarios" ? <UsuariosPermisosSection /> : null}
              {seccion === "auditoria" ? <AuditoriaSection /> : null}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
