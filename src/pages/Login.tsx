import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FlaskConical } from 'lucide-react';
import { Aviso, Boton, Campo, Entrada } from '../components/ui';
import { MODO_DEMO, useSesion } from '../lib/contexto';

const esquema = z.object({
  usuario: z.string().trim().min(1, 'Ingrese su usuario.'),
  clave: z.string().min(1, 'Ingrese su contraseña.'),
});
type Form = z.infer<typeof esquema>;

export default function Login() {
  const { entrar, motivoSalida } = useSesion();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(esquema) });
  const enviar = handleSubmit(async (f) => {
    setError(null);
    try { await entrar(f.usuario.toLowerCase(), f.clave); } catch (e) { setError((e as Error).message); }
  });
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-acento-600 text-white"><FlaskConical className="h-8 w-8" /></span>
          <div className="text-sm font-semibold uppercase tracking-wide text-acento-700 dark:text-acento-300">Laboratorio Clínico · Hospital de Maullín</div>
          <h1 className="mt-1 text-2xl font-bold">Inventario de insumos</h1>
        </div>
        {motivoSalida && <Aviso tono="ambar">{motivoSalida}</Aviso>}
        <form onSubmit={enviar} className="space-y-4 rounded-2xl border border-grafito-200 bg-white p-5 shadow-sm dark:border-grafito-800 dark:bg-grafito-900" noValidate>
          <Campo etiqueta="Usuario" error={errors.usuario?.message}>
            <Entrada {...register('usuario')} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="ej.: yobreque" />
          </Campo>
          <Campo etiqueta="Contraseña" error={errors.clave?.message}>
            <Entrada {...register('clave')} type="password" autoComplete="current-password" />
          </Campo>
          {error && <Aviso tono="rojo">{error}</Aviso>}
          <Boton variante="primario" grande className="w-full" type="submit" cargando={isSubmitting}>Ingresar</Boton>
          <p className="text-center text-sm text-grafito-500">¿Olvidó su contraseña? El Administrador del laboratorio la restablece.</p>
        </form>
        {MODO_DEMO && (
          <div className="space-y-2 rounded-2xl border border-dashed border-amber-400 p-4 text-sm">
            <strong>Modo demostración.</strong> Sirve cualquier contraseña de 4 o más caracteres. Toque un usuario:
            <div className="flex flex-wrap gap-2">
              {['yobreque', 'cdiaz', 'esandoval', 'paguila', 'ksoto'].map((u) => (
                <Boton key={u} type="button" onClick={() => { setValue('usuario', u); setValue('clave', 'demo1234'); enviar(); }}>{u}</Boton>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
