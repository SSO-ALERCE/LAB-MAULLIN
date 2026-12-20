-- =====================================================================
-- 04_datos_iniciales.sql · Destinatarios y parámetros iniciales
-- Las categorías, insumos y lotes se cargan con 05_carga_inicial.sql (generado desde el Excel).
-- =====================================================================

insert into public.destinatarios (nombre, tipo) values
  ('Toma de muestras', 'servicio'), ('Urgencia', 'servicio'), ('Hospitalizados', 'servicio'),
  ('Hematología', 'servicio'), ('Bioquímica', 'servicio'), ('Microbiología', 'servicio'), ('Inmunología', 'servicio')
on conflict (nombre) do nothing;
-- Agregue aquí (o desde Administración → Destinatarios) los establecimientos externos: CESFAM, postas rurales, etc.

insert into public.parametros (clave, valor) values
  ('inactividad_min', '30'),        -- minutos sin uso antes de cerrar la sesión
  ('meses_cobertura', '2'),         -- meses de consumo que debe cubrir el stock (sugerencias de compra)
  ('dias_por_vencer', '60'),        -- desde cuántos días antes se marca «por vencer» (ámbar)
  ('establecimiento', '"Hospital de Maullín"'),
  ('unidad', '"Laboratorio Clínico"')
on conflict (clave) do nothing;
