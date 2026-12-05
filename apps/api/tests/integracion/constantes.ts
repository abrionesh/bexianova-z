// Constantes del PostgreSQL de pruebas: puerto fijo y conocido por la
// preparación global y por las pruebas (vitest no propaga process.env
// desde el globalSetup a los workers).
export const PUERTO_PG_PRUEBAS = 54329;
export const URL_BASE_DATOS_PRUEBAS = `postgresql://bexia:bexia@localhost:${String(PUERTO_PG_PRUEBAS)}/bexia_prueba`;
