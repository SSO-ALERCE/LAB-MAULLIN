import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import type { Permiso } from './api/tipos';
import Layout from './components/Layout';
import { Cargando, ErrorCaja, Tarjeta } from './components/ui';
import { errorConfiguracion, useSesion } from './lib/contexto';
import Admin from './pages/Admin';
import CambiarClave from './pages/CambiarClave';
import Comprobante from './pages/Comprobante';
import Compras from './pages/Compras';
import Etiquetas from './pages/Etiquetas';
import Ficha from './pages/Ficha';
import Informes from './pages/Informes';
import Ingreso from './pages/Ingreso';
import Inicio from './pages/Inicio';
import Inventario from './pages/Inventario';
import Login from './pages/Login';
import Movimientos from './pages/Movimientos';
import OrdenCompra from './pages/OrdenCompra';
import Retiro from './pages/Retiro';
import Toma from './pages/Toma';

function Requiere({ p, children }: { p: Permiso[]; children: ReactNode }) {
  const { puede } = useSesion();
  if (puede(...p)) return <>{children}</>;
  return (
    <Tarjeta titulo="No tiene permiso para ver esta sección">
      <p className="text-grafito-600 dark:text-grafito-300">Sus permisos no incluyen esta función. Si la necesita, pídasela al Administrador.</p>
    </Tarjeta>
  );
}

export default function App() {
  const { perfil, cargando } = useSesion();
  if (errorConfiguracion) return <div className="mx-auto max-w-xl p-6"><ErrorCaja error={errorConfiguracion} /></div>;
  if (cargando) return <div className="mx-auto max-w-xl p-6"><Cargando texto="Verificando la sesión…" /></div>;
  if (!perfil) return <Login />;
  if (perfil.debe_cambiar_clave) return <CambiarClave obligatorio />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        <Route path="inventario" element={<Inventario />} />
        <Route path="insumo/:id" element={<Ficha />} />
        <Route path="retiro" element={<Requiere p={['retirar']}><Retiro /></Requiere>} />
        <Route path="comprobante/:codigo" element={<Comprobante />} />
        <Route path="ingreso" element={<Requiere p={['ingresar']}><Ingreso /></Requiere>} />
        <Route path="movimientos" element={<Movimientos />} />
        <Route path="compras" element={<Requiere p={['compras', 'recepcion']}><Compras /></Requiere>} />
        <Route path="compras/:id" element={<Requiere p={['compras', 'recepcion']}><OrdenCompra /></Requiere>} />
        <Route path="toma" element={<Requiere p={['toma']}><Toma /></Requiere>} />
        <Route path="informes" element={<Requiere p={['informes']}><Informes /></Requiere>} />
        <Route path="etiquetas" element={<Requiere p={['etiquetas']}><Etiquetas /></Requiere>} />
        <Route path="admin" element={<Requiere p={['admin']}><Admin /></Requiere>} />
        <Route path="cambiar-clave" element={<CambiarClave />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
