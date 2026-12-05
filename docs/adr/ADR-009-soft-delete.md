# ADR-009 — Soft delete con purga física y excepciones fiscales

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

Los derechos RGPD son autoservicio por diseño, con borrado en dos fases y excepciones fiscales explícitas: el usuario debe poder arrepentirse tras solicitar el borrado de su cuenta, y a la vez las facturas y el soporte contable están bloqueados y conservados por obligación fiscal y no pueden borrarse por autoservicio. La política de retención y borrado se define en el capítulo 3.6 del informe técnico.

## Decisión

El borrado es lógico (deleted_at) hasta la purga física descrita en la política de retención. La cuenta de usuario se conserva mientras exista, más 14 días de arrepentimiento tras solicitar el borrado; después se aplica borrado físico y anonimización de auditoría. Los datos del negocio y de la web analizada se borran físicamente al borrar la cuenta; los posts y activos descartados se purgan a los 90 días; los tokens sociales cifrados se borran físicamente de inmediato al revocar la conexión o borrar la cuenta.

## Consecuencias

Se respeta el derecho de supresión con arrepentimiento y con la conservación contable bloqueada: las facturas y el soporte contable (hipótesis: 6 años; a confirmar con asesoría) nunca se borran por autoservicio y se conservan sin datos personales innecesarios. La auditoría se anonimiza tras la purga, de modo que el registro de eventos sobrevive a la desaparición de la cuenta. Los activos en el almacén de objetos siguen el mismo ciclo: borrado del bucket privado para los descartados y purga a los 90 días (ADR-010).

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.
