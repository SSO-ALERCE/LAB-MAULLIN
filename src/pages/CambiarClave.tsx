import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate } from 'react-router-dom';
import { Aviso, Boton, Campo, Entrada, Tarjeta } from '../components/ui';
import { api, useAviso, useSesion } from '../lib/contexto';

const esquema = z.object({
  actual: z.string().min(1, 'Ingrese su contraseña actual.'),
  nueva: z.string().min(8, 'Use al menos 8 caracteres.').regex(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/, 'Incluya al menos una letra.').regex(/\d/, 'Incluya al menos un número.'),
  repetir: z.string(),
}).refine((f) => f.nueva === f.repetir, { path: ['repetir'], message: 'Las contraseñas no coinciden.' })
  .refine((f) => f.nueva !== f.actual, { path: ['nueva'], message: 'Debe ser distinta de la actual.' });
type Form = z.infer<typeof esquema>;

export default function CambiarClave({ obligatorio = false }: { obligatorio?: boolean }) {
  const { perfil, refrescar, salir } = useSesion();
  const avisar = useAviso();
  const nav = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(esquema) });
  const enviar = handleSubmit(async (f) => {
    setError(null);
    try {
      await api().cambiarClave(f.actual, f.nueva);
      await refrescar();
      avisar('Contraseña cambiada');
      if (!obligatorio) nav('/');
    } catch (e) { setError((e as Error).message); }
  });
  const cuerpo = (
    <Tarjeta titulo={obligatorio ? 'Cambie su contraseña temporal' : 'Cambiar mi contraseña'}>
      {obligatorio && <p className="mb-4 text-grafito-600 dark:text-grafito-300">Hola {perfil?.nombre}. Por seguridad, antes de continuar debe reemplazar la contraseña que le entregó el Administrador por una personal.</p>}
      <form onSubmit={enviar} className="space-y-4" noValidate>
        <Campo etiqueta={obligatorio ? 'Contraseña temporal' : 'Contraseña actual'} error={errors.actual?.message}><Entrada type="password" autoComplete="current-password" {...register('actual')} /></Campo>
        <Campo etiqueta="Contraseña nueva" ayuda="Mínimo 8 caracteres, con letras y números. No la comparta." error={errors.nueva?.message}><Entrada type="password" autoComplete="new-password" {...register('nueva')} /></Campo>
        <Campo etiqueta="Repita la contraseña nueva" error={errors.repetir?.message}><Entrada type="password" autoComplete="new-password" {...register('repetir')} /></Campo>
        {error && <Aviso tono="rojo">{error}</Aviso>}
        <div className="flex flex-wrap gap-2">
          <Boton variante="primario" grande type="submit" cargando={isSubmitting} className="flex-1">Guardar contraseña</Boton>
          {obligatorio ? <Boton grande type="button" onClick={() => salir()}>Salir</Boton> : <Boton grande type="button" onClick={() => nav(-1)}>Cancelar</Boton>}
        </div>
      </form>
    </Tarjeta>
  );
  return obligatorio ? <main className="mx-auto max-w-md p-4 pt-12">{cuerpo}</main> : <div className="mx-auto max-w-md">{cuerpo}</div>;
}
