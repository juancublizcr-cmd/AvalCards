import { supabase } from "@/lib/supabase";

// ────────────────────────────────────────────────────────────
// Tipos
// ────────────────────────────────────────────────────────────

export type Orden = {
  id: string;
  nombre: string;
  telefono: string;
  email: string;
  cantidad: number;
  precio: number;
  numeros: string[];
  comprobante_url: string | null;
  estado: "pendiente" | "aprobada" | "rechazada";
  fecha: string;
  metodo_pago?: string;
  transaccion_id?: string;
  supertoken?: boolean;
  monto_supertoken?: number;
  referido_por?: string;
};

export type Seleccion = {
  cantidad: number;
  precio: number;
  numeros: string[];
  supertoken?: boolean;
  monto_supertoken?: number;
  referido_por?: string;
};

// ────────────────────────────────────────────────────────────
// Selección temporal (sessionStorage)
// ────────────────────────────────────────────────────────────

const KEY_SELECCION = "sg_seleccion";

export function guardarSeleccion(s: Seleccion) {
  sessionStorage.setItem(KEY_SELECCION, JSON.stringify(s));
}

export function leerSeleccion(): Seleccion | null {
  try {
    const raw = sessionStorage.getItem(KEY_SELECCION);
    return raw ? (JSON.parse(raw) as Seleccion) : null;
  } catch {
    return null;
  }
}

export function limpiarSeleccion() {
  sessionStorage.removeItem(KEY_SELECCION);
}

// ────────────────────────────────────────────────────────────
// Órdenes – Supabase
// ────────────────────────────────────────────────────────────

function normalizarOrden(item: any): Orden {
  let ref = item.referido_por;
  if (!ref && item.transaccion_id) {
    const match = item.transaccion_id.match(/\[REF:([^\]]+)\]/);
    if (match) ref = match[1];
  }
  return {
    ...item,
    telefono: (item.telefono || "").replace(/\D/g, ""),
    referido_por: ref ? ref.replace(/\D/g, "") : undefined,
  } as Orden;
}

export async function fetchOrdenes(): Promise<Orden[]> {
  try {
    let allData: any[] = [];
    let from = 0;
    const step = 1000;
    while (true) {
      const { data, error } = await supabase
        .from("ordenes")
        .select("*")
        .order("fecha", { ascending: false })
        .range(from, from + step - 1);
      if (error) {
        console.warn("fetchOrdenes error:", error.message);
        break;
      }
      if (!data || data.length === 0) break;
      allData = allData.concat(data);
      if (data.length < step) break;
      from += step;
    }
    return allData.map(normalizarOrden);
  } catch (err) {
    console.warn("fetchOrdenes exception:", err);
    return [];
  }
}

/**
 * Sube el comprobante al Storage y crea la orden en la DB.
 */
export async function crearOrden(
  orden: Omit<Orden, "comprobante_url">,
  archivo: File | null,
): Promise<void> {
  let comprobante_url: string | null = null;

  if (archivo) {
    try {
      const ext = archivo.name.split(".").pop() ?? "jpg";
      const path = `${orden.id}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("comprobantes")
        .upload(path, archivo, { upsert: true });
      if (!uploadError) {
        const { data: urlData } = supabase.storage
          .from("comprobantes")
          .getPublicUrl(path);
        comprobante_url = urlData?.publicUrl ?? null;
      }
    } catch (e) {
      console.warn("Error subiendo comprobante a Storage:", e);
    }
  }

  const cleanTel = (orden.telefono || "").replace(/\D/g, "");
  const refTag = orden.referido_por ? ` [REF:${orden.referido_por.replace(/\D/g, "")}]` : "";
  const finalTxId = ((orden.transaccion_id || "") + refTag).trim();

  const insertData: Record<string, any> = {
    ...orden,
    telefono: cleanTel,
    transaccion_id: finalTxId,
    comprobante_url,
  };
  let { error } = await supabase.from("ordenes").insert(insertData);

  // Si la tabla en Supabase no tiene la columna referido_por aún, reintentar sin ese campo
  if (error && (error.message?.includes("referido_por") || error.code === "PGRST204" || error.code === "42703")) {
    console.warn("Supabase ordenes no tiene columna referido_por, guardando con transaccion_id fallback:", error.message);
    delete insertData.referido_por;
    const retry = await supabase.from("ordenes").insert(insertData);
    error = retry.error;
  }

  if (error) throw new Error(error.message);
}

export async function actualizarEstadoOrden(
  id: string,
  estado: Orden["estado"],
): Promise<void> {
  const { error } = await supabase
    .from("ordenes")
    .update({ estado })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function quitarSuperTokenOrden(
  id: string,
  nuevoPrecio: number,
): Promise<void> {
  const { error } = await supabase
    .from("ordenes")
    .update({ supertoken: false, monto_supertoken: 0, precio: nuevoPrecio })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function buscarPorTelefono(termino: string): Promise<Orden[]> {
  const t = termino.trim();
  if (!t) return [];

  // 1. Si busca por Número / ID de Orden (ej: SG-8130, 8130)
  const cleanUpper = t.toUpperCase();
  if (cleanUpper.startsWith("SG-") || /^[A-Z0-9_-]{3,20}$/i.test(t)) {
    try {
      const { data, error } = await supabase
        .from("ordenes")
        .select("*")
        .or(`id.ilike.%${cleanUpper}%,id.eq.${cleanUpper},id.ilike.%SG-${cleanUpper}%`)
        .order("fecha", { ascending: false });
      if (!error && data && data.length > 0) return data.map(normalizarOrden);
    } catch {
      // Continuar con los demás métodos de búsqueda
    }
  }

  // 2. Si busca por correo electrónico
  if (t.includes("@")) {
    try {
      const cleanEmail = t.trim().toLowerCase();
      const { data, error } = await supabase
        .from("ordenes")
        .select("*")
        .or(`email.ilike.${cleanEmail},email.ilike.%${cleanEmail}%`)
        .order("fecha", { ascending: false });
      if (!error && data) return data.map(normalizarOrden);
    } catch {
      return [];
    }
  }

  // 3. Búsqueda por dígitos de teléfono o coincidencia en ID
  const digits = t.replace(/\D/g, "");
  if (digits.length < 8) {
    try {
      const { data, error } = await supabase
        .from("ordenes")
        .select("*")
        .or(`id.ilike.%${t}%,id.ilike.%SG-${t}%`)
        .order("fecha", { ascending: false });
      if (!error && data && data.length > 0) return data.map(normalizarOrden);
    } catch {}
    return [];
  }

  try {
    const raw8 = digits.slice(-8);
    const formatted = `${raw8.slice(0, 4)}-${raw8.slice(4)}`;
    const { data, error } = await supabase
      .from("ordenes")
      .select("*")
      .or(
        `telefono.eq.${raw8},telefono.eq.${formatted},telefono.ilike.%${raw8}%,telefono.ilike.%${formatted}%`,
      )
      .order("fecha", { ascending: false });

    if (error) {
      console.warn("buscarPorTelefono error:", error.message);
      return [];
    }
    return (data ?? []).map(normalizarOrden);
  } catch {
    return [];
  }
}

export async function fetchReferidosPorTelefono(termino: string): Promise<Orden[]> {
  const digits = termino.replace(/\D/g, "");
  if (digits.length < 8) return [];
  try {
    const raw8 = digits.slice(-8);
    const formatted = `${raw8.slice(0, 4)}-${raw8.slice(4)}`;
    const { data, error } = await supabase
      .from("ordenes")
      .select("*")
      .or(
        `transaccion_id.ilike.%[REF:${raw8}]%,transaccion_id.ilike.%[REF:${formatted}]%,transaccion_id.ilike.%${raw8}%`,
      )
      .order("fecha", { ascending: false });

    if (error || !data) return [];
    return data.map(normalizarOrden);
  } catch {
    return [];
  }
}

export async function obtenerInfoReferente(
  telefonoRef: string,
): Promise<{ nombre: string; telefono: string } | null> {
  const digits = telefonoRef.replace(/\D/g, "");
  if (digits.length < 8) return null;
  const raw8 = digits.slice(-8);
  const formatted = `${raw8.slice(0, 4)}-${raw8.slice(4)}`;
  try {
    const { data, error } = await supabase
      .from("ordenes")
      .select("nombre, telefono")
      .or(
        `telefono.eq.${raw8},telefono.eq.${formatted},telefono.ilike.%${raw8}%,telefono.ilike.%${formatted}%`,
      )
      .limit(1);
    if (!error && data && data.length > 0 && data[0].nombre) {
      return { nombre: data[0].nombre, telefono: data[0].telefono || formatted };
    }
    return { nombre: "Referente Oficial", telefono: formatted };
  } catch {
    return { nombre: "Referente Oficial", telefono: formatted };
  }
}

export const fetchOrdenesPorTelefono = buscarPorTelefono;

/**
 * Retorna todos los números ya asignados o en proceso en Supabase para evitar duplicados.
 */
export async function fetchNumerosOcupados(): Promise<Set<string>> {
  try {
    const { data, error } = await supabase
      .from("ordenes")
      .select("numeros")
      .neq("estado", "rechazada");

    if (error || !data) return new Set();
    const ocupados = new Set<string>();
    for (const item of data) {
      if (Array.isArray(item.numeros)) {
        for (const num of item.numeros) {
          if (typeof num === "string" && num.trim()) {
            ocupados.add(num.trim());
          }
        }
      }
    }
    return ocupados;
  } catch {
    return new Set();
  }
}

export type ResultadoBusquedaToken = {
  consultado: boolean;
  numero: string;
  ocupado: boolean;
  orden?: {
    id: string;
    nombreAnonimo: string;
    estado: "pendiente" | "aprobada" | "rechazada";
    fecha: string;
  };
};

export type ResultadoBusquedaSticker = ResultadoBusquedaToken;

export async function buscarPorToken(termino: string): Promise<ResultadoBusquedaToken> {
  const digits = termino.replace(/\D/g, "");
  if (!digits) {
    return { consultado: false, numero: "", ocupado: false };
  }

  const padded5 = digits.padStart(5, "0");
  const variantes = Array.from(new Set([digits, padded5]));

  try {
    const { data, error } = await supabase
      .from("ordenes")
      .select("id, nombre, estado, fecha, numeros")
      .neq("estado", "rechazada");

    if (!error && data) {
      for (const item of data) {
        if (Array.isArray(item.numeros)) {
          const match = item.numeros.find((n: string) => variantes.includes(String(n).trim()));
          if (match) {
            const p = (item.nombre || "Participante").trim().split(" ");
            const anonimo = p.length > 1 ? `${p[0]} ${(p[1] ?? "")[0] || ""}***` : `${p[0] || "Cliente"}***`;
            return {
              consultado: true,
              numero: String(match).padStart(5, "0"),
              ocupado: true,
              orden: {
                id: item.id,
                nombreAnonimo: anonimo,
                estado: item.estado,
                fecha: item.fecha,
              },
            };
          }
        }
      }
    }

    return {
      consultado: true,
      numero: padded5,
      ocupado: false,
    };
  } catch {
    return {
      consultado: true,
      numero: padded5,
      ocupado: false,
    };
  }
}

export const buscarPorSticker = buscarPorToken;