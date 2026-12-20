# Inventario de insumos · Laboratorio Clínico, Hospital de Maullín

Aplicación web para controlar los insumos del laboratorio desde el celular o el computador. Permite:

- retirar material con un comprobante firmado por quien entrega y quien recibe;
- ingresar insumos con su lote y vencimiento;
- registrar órdenes de compra de Mercado Público y su recepción conforme;
- ver informes por servicio o establecimiento.

No guarda datos de pacientes.

Esta guía está escrita para alguien **sin experiencia en programación**. Siga los pasos en orden. La primera vez toma cerca de una hora.

---

## Contenido

1. [Cómo funciona (en simple)](#1-cómo-funciona-en-simple)
2. [Seguridad](#2-seguridad)
3. [Puesta en marcha paso a paso](#3-puesta-en-marcha-paso-a-paso)
4. [Primer uso: crear los usuarios](#4-primer-uso-crear-los-usuarios)
5. [Uso diario](#5-uso-diario)
6. [Probar la app en su computador (modo demostración)](#6-probar-la-app-en-su-computador-modo-demostración)
7. [Preguntas frecuentes](#7-preguntas-frecuentes)
8. [Para quien mantenga el código](#8-para-quien-mantenga-el-código)

---

## 1. Cómo funciona (en simple)

| Pieza | Qué hace | Costo |
|---|---|---|
| **Supabase** | Guarda los datos (base de datos) y las cuentas de usuario | Plan gratuito |
| **GitHub** | Guarda el código y publica la página web (GitHub Pages) | Gratis |
| **La app** | Página web que se abre en el navegador y se puede "instalar" en el celular | — |

**El stock nunca se escribe a mano.** Es siempre la suma de todos los movimientos (ingresos, retiros, devoluciones, ajustes). Si alguien se equivoca, no se borra nada: se registra un movimiento inverso. Así siempre se sabe quién hizo qué y cuándo.

## 2. Seguridad

- **Contraseñas:** las guarda Supabase cifradas. Nadie puede verlas, ni el Administrador; él solo puede restablecerlas, y el sistema genera una contraseña temporal que la persona debe cambiar al entrar.
- **Una cuenta por persona.** No se comparten contraseñas, porque cada retiro queda a nombre de quien lo hizo.
- **Reglas en el servidor.** Cada tabla tiene reglas de acceso (RLS). Toda modificación pasa por funciones del servidor que:
  - revisan los permisos de quien la pide;
  - impiden dejar stock negativo;
  - registran todo.
- **Claves de Supabase.** La página web solo conoce la clave **pública** ("anon"). La clave secreta ("service_role") **nunca** se copia en el código, en GitHub ni en el computador: solo la usa Supabase internamente.
- **Inactividad.** La sesión se cierra sola después de 30 minutos sin uso; el tiempo se cambia en Administración → Parámetros.
- **Datos del laboratorio.** Los datos reales del Excel (`sql/05_carga_inicial.sql` y `src/api/semilla.json`) **no se suben a GitHub**: el archivo `.gitignore` los excluye. Por eso el repositorio puede ser público.

## 3. Puesta en marcha paso a paso

### Paso 1 · Crear el proyecto en Supabase

1. Entre a <https://supabase.com> y cree una cuenta. Puede usar la cuenta de GitHub del paso 4.
2. Pulse **New project** y complete:
   - **Name:** `inventario-laboratorio`
   - **Database Password:** pulse *Generate*. **Guárdela en un lugar seguro**, no la necesitará a diario.
   - **Region:** *South America (São Paulo)*, la más cercana a Chile.
3. Espere uno o dos minutos a que el proyecto quede listo.

### Paso 2 · Ajustar el inicio de sesión

En Supabase, vaya a **Authentication → Sign In / Providers**:

1. **Desactive** *Allow new users to sign up*. Así nadie puede crearse una cuenta solo; los usuarios los crea el Administrador.
2. En **Email**, deje el proveedor activo y ponga **Minimum password length** en `8`.

### Paso 3 · Crear las tablas (SQL)

En Supabase, abra **SQL Editor** → **New query**. Abra cada archivo de la carpeta `sql/` con el Bloc de notas, copie **todo** su contenido, péguelo y pulse **Run**. Hágalo **en este orden**, uno por uno:

| Orden | Archivo | Qué hace |
|---|---|---|
| 1 | `01_esquema.sql` | Crea las tablas |
| 2 | `02_funciones.sql` | Crea las funciones que registran retiros, ingresos, compras, etc. |
| 3 | `03_seguridad.sql` | Activa las reglas de acceso |
| 4 | `04_datos_iniciales.sql` | Crea los destinatarios y los parámetros iniciales |
| 5 | `05_carga_inicial.sql` | Carga los insumos, lotes, saldos y órdenes de compra del Excel |

El archivo 5 **no está en este repositorio**: se le entrega aparte, porque contiene datos del laboratorio. Ejecútelo **una sola vez**.

Cada archivo debe terminar con el mensaje *Success*. Si aparece un error, no siga y revise que copió el archivo completo.

### Paso 4 · Crear la primera Administradora

1. En Supabase, vaya a **Authentication → Users → Add user → Create new user** y complete:
   - **Email:** `yobreque@lab-maullin.local` (el correo no necesita existir: el sistema lo usa solo como nombre interno)
   - **Password:** una contraseña temporal de al menos 10 caracteres, con letras y números
   - Marque **Auto Confirm User**
2. En el **SQL Editor**, ejecute `06_primer_administrador.sql`. Debe mostrar una fila con *yobreque*.

### Paso 5 · Instalar la función de usuarios

Crear usuarios y restablecer contraseñas requiere la clave secreta. Por eso esas acciones se hacen en una "función" que corre dentro de Supabase y no en la página web.

1. En Supabase, vaya a **Edge Functions → Deploy a new function → Via Editor**.
2. Nombre: `admin-usuarios`, exactamente así.
3. Borre el ejemplo, pegue el contenido de `supabase/functions/admin-usuarios/index.ts` y pulse **Deploy function**.

No hay que copiar ninguna clave: Supabase se la entrega a la función automáticamente.

### Paso 6 · Subir el código a GitHub

1. Cree una cuenta en <https://github.com>.
2. Pulse **New repository**:
   - **Name:** `inventario-laboratorio`
   - **Public:** necesario para usar GitHub Pages gratis. El repositorio no contiene claves ni datos del laboratorio.
   - No marque *Add a README*.
3. En la página del repositorio vacío, pulse **uploading an existing file**.
4. Descomprima el archivo `.zip` que recibió. Abra la carpeta `inventario-laboratorio`, seleccione **todo su contenido** (incluida la carpeta `.github`) y arrástrelo a la página de GitHub.
5. Pulse **Commit changes**.

### Paso 7 · Conectar GitHub con Supabase

1. En Supabase, vaya a **Project Settings → API Keys** (o **Data API**) y copie dos datos:
   - **Project URL**, por ejemplo `https://abcdxyz.supabase.co`
   - la clave **anon / public**, un texto largo que empieza con `eyJ…` o `sb_publishable_…`
   - **No copie** la clave *service_role* ni la *secret*.
2. En GitHub, vaya a su repositorio → **Settings → Secrets and variables → Actions → New repository secret** y cree dos secretos:

   | Name | Secret |
   |---|---|
   | `VITE_SUPABASE_URL` | la Project URL |
   | `VITE_SUPABASE_ANON_KEY` | la clave anon / public |

### Paso 8 · Publicar la página

1. En GitHub, vaya a **Settings → Pages**. En **Source**, elija **GitHub Actions**.
2. Vaya a la pestaña **Actions**. Si no hay nada corriendo, elija **Probar y publicar → Run workflow**.
3. Espere unos 5 minutos hasta ver el círculo verde ✅. La dirección queda así:

   `https://SU-USUARIO.github.io/inventario-laboratorio/`

Cada vez que se suba un cambio al código, GitHub vuelve a probar y publicar la app sola. Si las pruebas fallan (❌), la versión anterior sigue funcionando.

### Paso 9 · Instalar en el celular

Abra la dirección en **Chrome** (Android) o **Safari** (iPhone):

- **Android:** menú ⋮ → *Agregar a la pantalla principal*.
- **iPhone:** botón Compartir → *Agregar a inicio*.

## 4. Primer uso: crear los usuarios

1. Entre con el usuario `yobreque` y la contraseña temporal del paso 4. El sistema pedirá cambiarla.
2. Vaya a **Administración → Usuarios y permisos → Nuevo usuario** y cree a cada persona:

   | Usuario | Nombre | Cargo | Perfil base |
   |---|---|---|---|
   | `cdiaz` | Carla Diaz | Tecnólogo médico | Usuario |
   | `esandoval` | Ernesto Sandoval | Tecnólogo médico | Usuario |
   | `paguila` | Patricia Aguila | TENS | Usuario |
   | `ksoto` | Katerine Soto | TENS | Usuario |

3. Al crear cada usuario, el sistema muestra **una sola vez** una contraseña temporal. Anótela en papel y entréguela **en persona**. Al primer ingreso, cada persona elige su propia contraseña: mínimo 8 caracteres, con letras y números.

> Las claves «1234» y «1425» no se pueden usar. Supabase exige al menos 6 caracteres, y una clave compartida permitiría registrar retiros a nombre de otra persona.

**Permisos.** El *perfil base* marca los permisos habituales. Después se pueden marcar o desmarcar uno a uno (botón **Editar**):

| Permiso | Administrador | Encargado de bodega | Usuario |
|---|:-:|:-:|:-:|
| Retirar material y devolver | ✔ | ✔ | ✔ |
| Ingresar insumos | ✔ | ✔ | ✔ |
| Toma de inventario, ajustes y bajas | ✔ | ✔ | |
| Informes y estadística | ✔ | ✔ | |
| Órdenes de compra y sugerencias | ✔ | ✔ | |
| Recepción conforme de OC | ✔ | | |
| Etiquetas QR | ✔ | ✔ | |
| Administración | ✔ | | |

**Destinatarios.** En Administración → Destinatarios, agregue los servicios y establecimientos reales (CESFAM, postas, etc.). Un destinatario que ya tiene entregas no se borra: se desactiva.

**Stock mínimo.** El Excel no traía mínimos. En Administración → Catálogo → Editar, defina el mínimo de cada insumo importante: la app sugiere comprar cuando el stock baja de ese número.

## 5. Uso diario

| Tarea | Dónde |
|---|---|
| Retirar material | **Retirar**: busque o escanee el QR → cantidad → destinatario → *Confirmar*. La app elige sola el lote que vence antes (FEFO) y nunca entrega lotes vencidos. El comprobante se imprime o se descarga en PDF, con espacio para las firmas de *Entrega* y *Recibe conforme*. |
| Devolver lo que sobró | **Mis movimientos → Devolver** |
| Ingresar insumos sin OC | **Ingresar** |
| Pedir insumos | **Compras → Sugerencias** → marcar → *Crear orden de compra* → anotar el N° de OC de Mercado Público |
| Recibir una OC | **Compras → Órdenes → (la OC)** → anotar lote, vencimiento y precio de cada insumo → *Registrar recepción conforme*. Se puede recibir en partes. Genera el **Acta de recepción conforme** en PDF. |
| Contar el inventario | **Toma de inventario** |
| Ver cuánto se entregó a cada servicio | **Informes → Por destinatario**, o **Administración → Auditoría** |
| Corregir un error | Administrador: **Informes → Historial → Revertir** |
| Etiquetas para estantes | **Etiquetas QR** → marcar → *Imprimir* |

Todos los informes se exportan a **Excel** y **PDF** con el membrete del hospital.

## 6. Probar la app en su computador (modo demostración)

El modo demostración funciona **sin Supabase**: los datos quedan solo en su navegador. Sirve para practicar sin miedo a equivocarse.

1. Instale **Node.js LTS** desde <https://nodejs.org>.
2. Abra la carpeta del proyecto, escriba `powershell` en la barra de direcciones del Explorador y pulse Enter.
3. Escriba estos dos comandos, uno a la vez:
   ```powershell
   npm install
   ```
   ```powershell
   npm run dev:mock
   ```
4. Abra <http://localhost:5173> y entre con cualquiera de los usuarios. En este modo sirve cualquier contraseña de 4 caracteres o más.

En el modo demostración se usan datos de ejemplo. Si en la carpeta `src/api/` está el archivo `semilla.json` (se genera con el importador), se usan los datos reales del Excel, que **no se suben a GitHub**.

## 7. Preguntas frecuentes

**Olvidé mi contraseña.**
Pídale al Administrador que pulse *Restablecer clave*. Recibirá una contraseña temporal nueva.

**¿Qué pasa si el Administrador olvida la suya?**
Lo más simple es tener **dos personas con permiso de Administración**: una restablece la clave de la otra.

Si solo hay una, en Supabase → **SQL Editor** ejecute lo siguiente, reemplazando la clave temporal (al entrar se le pedirá cambiarla):

```sql
update auth.users set encrypted_password = extensions.crypt('ClaveTemporal2027', extensions.gen_salt('bf'))
 where email = 'yobreque@lab-maullin.local';
update public.perfiles set debe_cambiar_clave = true where usuario = 'yobreque';
```

El botón *Send password recovery* de Supabase no sirve, porque el correo es solo interno.

**Me equivoqué en un retiro.**
- Si retiró de más: **Mis movimientos → Devolver**.
- Si el error es otro: el Administrador lo revierte en **Informes → Historial**. Nada se borra: queda registrado el error y su corrección.

**La página no carga los datos después de varios días sin uso.**
El plan gratuito de Supabase **pausa el proyecto tras 7 días sin actividad**. Entre a supabase.com y pulse **Restore project**. Con uso diario esto no ocurre.

**¿Cómo respaldo los datos?**
Una vez al mes, exporte **Informes → Historial** (período «Último año») e **Informes → Inventario valorizado** a Excel, y guarde los archivos en el computador del laboratorio.

**Quiero cargar de nuevo el Excel.**
La carga inicial se hace **una sola vez**. Después, el inventario se mantiene con ingresos, retiros y tomas de inventario. Si necesita regenerar la carga, vea la sección 8.

## 8. Para quien mantenga el código

**Tecnologías:**
- Vite, React 18, TypeScript y Tailwind CSS.
- TanStack Query, react-hook-form y zod.
- Supabase: Postgres, Auth, RLS, RPC `SECURITY DEFINER` y la Edge Function.
- HashRouter, PWA (vite-plugin-pwa), SheetJS y jsPDF + autotable.
- Vitest y Playwright.

**Estructura del proyecto:**

```
sql/                       Esquema, funciones RPC, RLS y datos iniciales (ejecutar en orden)
supabase/functions/        Edge Function admin-usuarios (crear, restablecer y eliminar usuarios)
scripts/importar-excel.ts  Lee el Excel y genera sql/05_carga_inicial.sql y src/api/semilla.json
scripts/equivalencias.json Nombres aprobados: Excel → nombre, categoría, unidad, frío
src/api/                   tipos.ts (contrato), supabase.ts (real), mock.ts (demostración)
src/lib/stock.ts           Lógica pura: stock = Σ movimientos, FEFO, vencimientos, sugerencias (con pruebas)
src/lib/informes.ts        Cálculo de informes
src/pages/                 Pantallas
e2e/                       Prueba Playwright: login → retiro → informe
.github/workflows/         Probar y publicar en GitHub Pages
```

**Comandos:**

| Comando | Qué hace |
|---|---|
| `npm run dev:mock` | Modo demostración (sin Supabase) |
| `npm run dev` | Conecta con Supabase (requiere `.env`, copiado de `.env.example`) |
| `npm test` | Pruebas de stock, FEFO, vencimientos y sugerencias |
| `npm run test:e2e` | Prueba de punta a punta. En Windows sin Chromium, use: `$env:PW_CANAL='msedge'; npm run test:e2e` |
| `npm run importar -- "ruta\al\Excel.xlsx"` | Regenera la carga inicial desde el Excel. Aplica `scripts/equivalencias.json` y, si encuentra datos dudosos, se detiene sin generar nada. |

**Zona horaria y formatos:** todas las fechas se calculan en `America/Santiago` y se muestran en formato chileno (`dd-mm-aaaa`, `$1.234`).
