# Tablero único — Hito 2 de la Fase 1: análisis web y perfil editable

Actualizado: 2026-12-05 · Tablero mantenido por Z (BexIA)

Regla de flujo (decisión del 5/12): las fechas son referencias, no turnos de
salida. Cada línea avanza al siguiente entregable en cuanto el anterior está
verificado. El Plan de Fase 1 manda en alcance y secuencia; el Plan Ejecutable
aporta requisitos y pruebas (BEX-010 a BEX-016, CL, UNIT/INT/E2E), no su
calendario. El 11/12 es referencia del análisis web; el 22/01/2027 sigue
siendo el objetivo de la demo interna completa con tres webs de prueba.

## Línea 1 · Núcleo (URL → trabajo 202 → extracción → perfil → confirmación)

| Entrega | Responsable | Dependencia | Estado | Previsión | Criterio de aceptación |
| --- | --- | --- | --- | --- | --- |
| Validador de URL y normalización | Z | — | Hecho (05/12) | — | 100 % de URLs prohibidas rechazadas con 422 antes de conectar; 24 casos de la lista UNIT-06 |
| Política robots.txt (RFC 9309 + BexIA) | Z | Validador | Hecho (05/12) | — | 401/403/429/5xx/fallo de red: no se rastrea (política propia, no regla de Google); 4xx restante: permitido; reglas por página |
| Trabajo persistido 202 + consulta de estado | Z | Política robots | Hecho (05/12) | — | POST responde 202 con identificador; GET ejecuta y expone estado; 409 si ya hay uno en curso |
| Extracción y descubrimiento de páginas | Z | — | Hecho (05/12) | — | Título, meta, encabezados, JSON-LD LocalBusiness, idioma y menú; prioridad de servicios y contacto; límite de 20 páginas |
| Adaptador simulado del análisis | Z | Extracción | Hecho (05/12) | — | Perfil con procedencia (detectado/inferido) y fuente por dato; sin evidencia, campo vacío; sin llamada a IA |
| Persistencia (migración 0007, esquema business) | Z | — | Hecho (05/12) | — | Tablas business.perfiles y business.analisis_trabajos; borrado en cascada con la cuenta (ADR-009); índice único de trabajo activo (RN-12) |
| Deduplicación 24 h y re-análisis | Z | Persistencia | Hecho (05/12) | — | Repetir la URL no lanza trabajo duplicado; pasadas 24 h se vuelve a analizar (CL-14, UNIT-07) |
| Edición, guardado y confirmación | Z | Persistencia | Hecho (05/12) | — | PATCH persiste y marca «corregido»; la confirmación exige idioma cuando no hay español (CL-03); sin confirmación no hay contenido |
| Descargador de red real + validación de IP | Z | Autorización de red | Pendiente | Tras la autorización | Conectar solo a IP validada con Host y TLS originales (anti-rebinding); huella por página; caché de robots 24 h |
| Interfaz web de edición | Pendiente de asignar | API del perfil | Pendiente | Antes de la demo interna | Pegar URL, ver fuentes, corregir un campo, recargar y ver el cambio guardado; caso de web no rastreable visible |
| Cola BullMQ (ADR-007) | Z | Redis | Aplazado | Sprint 3 | Ejecución desacoplada del HTTP; no es requisito de la primera demo |

## Línea 2 · Integraciones (Google y reseñas simuladas)

| Entrega | Responsable | Dependencia | Estado | Previsión | Criterio de aceptación |
| --- | --- | --- | --- | --- | --- |
| Google y reseñas simuladas sobre el identificador de negocio | Z | Contrato de campos acordado | Pendiente | En paralelo, cuando haya contrato | Sin conexión real; mismo identificador de negocio que el perfil; pruebas incluidas |

Nota: el identificador de negocio ya existe en el modelo (usuario → perfil);
falta acordar el contrato de campos de la integración. Si el contrato llega,
esta línea avanza ya (criterio de aceleración), sin esperar a las otras.

## Línea 3 · Calidad

| Entrega | Responsable | Dependencia | Estado | Previsión | Criterio de aceptación |
| --- | --- | --- | --- | --- | --- |
| Webs de prueba (fixtures) | Z | — | Hecho (05/12) | — | Diez casos: normal, caída, aparcamiento, multilingüe, robots que prohíbe, robots 401/429/inalcanzable, web lenta y redirección interna |
| Resultados esperados revisados a mano | Z | Fixtures | Hecho (05/12) | — | Valores esperados por campo para la web normal y los casos límite |
| Pruebas automáticas | Z | Código | Hecho (05/12) | — | 80 pruebas nuevas; suite completa 173 en verde (96 de unidad, 77 de integración) |
| Umbral de acierto del 80 % | Z | Resultados esperados | Hecho (umbral propuesto) | — | Acierto ≥ 80 % en la web normal sin intervención; el umbral no sustituye a la regla de no inventar |
| Revisión de evidencias | Z | Continuo | En curso | Continuo | Cada cierre con commit exacto y registro de la ejecución; CI cuando exista |

## Decisiones pendientes y riesgos

- **Plan de Fase 1 no disponible**: no está en el repositorio ni en la carpeta
  de entrada, y el enlace externo responde 403. Pendiente: subir el archivo.
  Solo bloquea la verificación de que los tres equipos pueden abrirlo; no el
  trabajo técnico.
- **RC-01 (asesoría legal y fiscal)**: riesgo crítico vigente antes de
  comprometer despliegue; no frena el trabajo técnico (decisión del 5/12).
- **BEX-010 (lead anónimo)**: pendiente de decisión para exposición pública.
  El recorrido se puede probar en entorno privado, informando por separado qué
  cubre esa prueba; no es un bloqueo para avanzar.
- **Recuentos de pruebas**: 68, 81 y 113 no tienen respaldo en el repositorio
  ni en los planes → no verificados. El 98 del 5/12 está respaldado (34 unidad
  + 59 integración + 5 de navegador). Hoy la suite es 173 (96 + 77), en verde.
- **Reglas de gasto**: sin despliegue público, cuentas reales ni datos de
  clientes sin nueva autorización; nada se publica, incluidas respuestas a
  reseñas, sin aprobación humana explícita.
