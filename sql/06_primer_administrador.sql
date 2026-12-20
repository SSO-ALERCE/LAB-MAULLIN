-- =====================================================================
-- 06_primer_administrador.sql · Convierte en Administradora a la primera usuaria
-- Antes: en Supabase → Authentication → Users → «Add user» cree
--   correo:      yobreque@lab-maullin.local
--   contraseña:  una temporal de al menos 10 caracteres (se le pedirá cambiarla al entrar)
--   marque «Auto Confirm User».
-- Luego ejecute este archivo. Los demás usuarios se crean desde la app (Administración → Usuarios).
-- =====================================================================

update public.perfiles
   set nombre = 'Yasna Obreque', cargo = 'Tecnólogo médico', rol = 'admin',
       permisos = array['retirar','ingresar','toma','informes','compras','recepcion','etiquetas','admin'],
       activo = true, eliminado = false, debe_cambiar_clave = true
 where usuario = 'yobreque';

select usuario, nombre, rol, permisos from public.perfiles where usuario = 'yobreque';
-- Si la consulta no devuelve filas, el usuario no se creó con el correo correcto.
