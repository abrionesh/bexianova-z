# Pull request

Describe qué cambia y por qué: un pull request que cambia comportamiento sin cambiar documentación queda bloqueado (gate documental).

## Checklist

- [ ] Pruebas añadidas o actualizadas, y matriz de trazabilidad tocada.
- [ ] Documentación afectada actualizada (README, OpenAPI y ADR si cambia una decisión).
- [ ] Validación Zod en el borde y errores RFC 7807 en español por campo.
- [ ] Cero secretos nuevos en el código y en el historial.
- [ ] Accesibilidad verificada en las pantallas tocadas (contraste, foco, objetivo táctil).
- [ ] Si corrige un bug: la prueba de regresión nace en el mismo pull request.
