// Tipos de datos compartidos por la app, el modo demostración y el importador.

export const PERMISOS = {
  retirar: 'Retirar material y devolver',
  ingresar: 'Ingresar insumos',
  toma: 'Toma de inventario, ajustes y bajas',
  informes: 'Informes y estadística',
  compras: 'Órdenes de compra y sugerencias',
  recepcion: 'Recepción conforme de OC',
  etiquetas: 'Etiquetas QR',
  admin: 'Administración (usuarios, destinatarios, catálogo, auditoría)',
} as const;
export type Permiso = keyof typeof PERMISOS;
export const LISTA_PERMISOS = Object.keys(PERMISOS) as Permiso[];

export type Rol = 'admin' | 'bodega' | 'usuario';
export const ROLES: Record<Rol, string> = { admin: 'Administrador', bodega: 'Encargado de bodega', usuario: 'Usuario' };
export const PERMISOS_POR_ROL: Record<Rol, Permiso[]> = {
  admin: [...LISTA_PERMISOS],
  bodega: ['retirar', 'ingresar', 'toma', 'informes', 'compras', 'etiquetas'],
  usuario: ['retirar', 'ingresar'],
};

export interface Perfil {
  id: string;
  usuario: string;
  nombre: string;
  cargo: string | null;
  rol: Rol;
  permisos: Permiso[];
  activo: boolean;
  eliminado: boolean;
  debe_cambiar_clave: boolean;
}

export interface Categoria { id: number; nombre: string }

export interface Insumo {
  id: string;
  codigo: string;
  nombre: string;
  nombre_excel?: string | null;
  categoria_id: number | null;
  unidad: string;
  stock_minimo: number;
  requiere_frio: boolean;
  precio_unitario: number | null;
  activo: boolean;
}

export interface Lote { id: string; insumo_id: string; lote: string; vencimiento: string | null }

export type TipoDestinatario = 'servicio' | 'establecimiento';
export const TIPOS_DESTINATARIO: Record<TipoDestinatario, string> = { servicio: 'Servicio interno', establecimiento: 'Establecimiento externo' };
export interface Destinatario { id: number; nombre: string; tipo: TipoDestinatario; activo: boolean }

export type TipoMovimiento = 'saldo_inicial' | 'ingreso' | 'retiro' | 'devolucion' | 'ajuste' | 'baja' | 'reversion';
export const TIPOS_MOVIMIENTO: Record<TipoMovimiento, string> = {
  saldo_inicial: 'Saldo inicial', ingreso: 'Ingreso', retiro: 'Retiro', devolucion: 'Devolución',
  ajuste: 'Ajuste de inventario', baja: 'Baja', reversion: 'Reversión',
};
export interface Movimiento {
  id: number;
  tipo: TipoMovimiento;
  lote_id: string;
  cantidad: number; // con signo: + entra, − sale
  usuario_id: string | null;
  destinatario_id: number | null;
  comprobante: string | null;
  oc_id: string | null;
  proveedor: string | null;
  motivo: string | null;
  origen_id: number | null;
  creado_en: string; // ISO
}

export type EstadoOC = 'emitida' | 'parcial' | 'recepcionada' | 'historica';
export const ESTADOS_OC: Record<EstadoOC, string> = {
  emitida: 'Emitida · por recibir', parcial: 'Recepción parcial', recepcionada: 'Recepción conforme', historica: 'Histórica (Excel)',
};
export const TIPOS_OC = ['Compra Ágil', 'Trato Directo', 'Licitación', 'Convenio Marco'];
export const RE_OC = /^\d{3,6}-\d{1,6}-[A-Z]{2}\d{2}$/;

export interface OrdenCompra {
  id: string;
  codigo_mp: string | null;
  n_orden_interna: string | null;
  proveedor: string;
  tipo: string | null;
  fecha: string | null;
  estado: EstadoOC;
  descripcion: string | null;
  monto_total: number;
  creada_por: string | null;
  creado_en: string;
}
export interface OcItem { id: number; oc_id: string; insumo_id: string; cantidad: number; precio_unitario: number; cantidad_recibida: number }
export interface Recepcion { id: string; oc_id: string; usuario_id: string; observacion: string | null; creado_en: string }
export interface RecepcionItem { id: number; recepcion_id: string; insumo_id: string; lote_id: string; cantidad: number; precio_unitario: number }

export interface RegistroAuditoria { id: number; usuario_id: string | null; accion: string; detalle: string | null; creado_en: string }

export interface Parametros {
  inactividad_min: number;
  meses_cobertura: number;
  dias_por_vencer: number;
  establecimiento: string;
  unidad: string;
}
export const PARAMETROS_POR_DEFECTO: Parametros = {
  inactividad_min: 30, meses_cobertura: 2, dias_por_vencer: 60,
  establecimiento: 'Hospital de Maullín', unidad: 'Laboratorio Clínico',
};

export interface Datos {
  perfiles: Perfil[];
  categorias: Categoria[];
  insumos: Insumo[];
  lotes: Lote[];
  destinatarios: Destinatario[];
  movimientos: Movimiento[];
  ocs: OrdenCompra[];
  ocItems: OcItem[];
  recepciones: Recepcion[];
  recepcionItems: RecepcionItem[];
  parametros: Parametros;
}

export interface ItemRetiro { lote_id: string; cantidad: number }
export interface DatosIngreso { insumo_id: string; lote: string; vencimiento: string | null; cantidad: number; proveedor?: string; oc_codigo?: string; motivo?: string }
export interface DatosNuevaOC { codigo: string; proveedor: string; tipo: string; fecha: string; descripcion: string; items: { insumo_id: string; cantidad: number; precio_unitario: number }[] }
export interface ItemRecepcion { oc_item_id: number; cantidad: number; lote: string; vencimiento: string | null; precio_unitario: number }
export interface DatosUsuario { usuario: string; nombre: string; cargo: string; rol: Rol; permisos: Permiso[] }

/** Contrato común: lo cumplen la conexión real (Supabase) y el modo demostración (localStorage). */
export interface Api {
  modo: 'supabase' | 'mock';
  sesion(): Promise<Perfil | null>;
  login(usuario: string, clave: string): Promise<Perfil>;
  logout(): Promise<void>;
  cambiarClave(actual: string, nueva: string): Promise<void>;
  cargar(): Promise<Datos>;
  auditoria(): Promise<RegistroAuditoria[]>;
  retiro(items: ItemRetiro[], destinatarioId: number, motivo?: string): Promise<string>;
  devolucion(retiroId: number, cantidad: number, motivo: string): Promise<void>;
  ingreso(d: DatosIngreso): Promise<void>;
  toma(conteos: { lote_id: string; contado: number }[], observacion: string): Promise<number>;
  baja(loteId: string, cantidad: number, motivo: string): Promise<void>;
  revertir(movId: number, motivo: string): Promise<void>;
  guardarInsumo(p: Partial<Insumo> & { nombre: string }): Promise<string>;
  guardarDestinatario(d: { id?: number; nombre: string; tipo: TipoDestinatario; activo: boolean }): Promise<void>;
  guardarParametros(p: Parametros): Promise<void>;
  actualizarPerfil(id: string, p: { nombre: string; cargo: string; rol: Rol; permisos: Permiso[]; activo: boolean }): Promise<void>;
  crearUsuario(d: DatosUsuario): Promise<string>;   // devuelve la contraseña temporal (se muestra una sola vez)
  restablecerClave(id: string): Promise<string>;    // idem
  eliminarUsuario(id: string): Promise<void>;
  crearOC(d: DatosNuevaOC): Promise<string>;
  recepcion(ocId: string, items: ItemRecepcion[], observacion: string): Promise<void>;
}
