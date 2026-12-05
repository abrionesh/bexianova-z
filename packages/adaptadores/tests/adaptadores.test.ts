// PT-S1-U04 (base): cifrado y verificación Argon2id con los parámetros del entorno.
// ADR-012: el email simulado intercepta el enlace sin proveedor contratado.
import { describe, expect, it } from 'vitest';
import {
  EnviadorEmailsSimulado,
  EncriptadorContrasenasArgon2id,
  PARAMETROS_MINIMOS_OWASP,
} from '../src/index.js';

describe('EncriptadorContrasenasArgon2id (PT-S1-U04)', () => {
  it('cifra y verifica una contraseña con los parámetros mínimos de OWASP', async () => {
    const encriptador = new EncriptadorContrasenasArgon2id(PARAMETROS_MINIMOS_OWASP);
    const hash = await encriptador.cifrar('una-contrasena-de-12');
    expect(hash).not.toContain('una-contrasena-de-12');
    await expect(encriptador.verificar('una-contrasena-de-12', hash)).resolves.toBe(true);
    await expect(encriptador.verificar('otra-contrasena', hash)).resolves.toBe(false);
  });
});

describe('EnviadorEmailsSimulado (ADR-012, modo test)', () => {
  it('intercepta el último enlace del email enviado', async () => {
    const enviador = new EnviadorEmailsSimulado();
    await enviador.enviar(
      'maria@ejemplo.com',
      'Verifica tu cuenta',
      'Abre https://bexia.test/verifica?token=xyz para verificar tu cuenta.',
    );
    expect(enviador.extraerUltimoEnlace()).toBe('https://bexia.test/verifica?token=xyz');
    expect(enviador.enviadosSoloLectura()).toHaveLength(1);
  });

  it('devuelve null si no hay emails o no llevan enlace', async () => {
    const enviador = new EnviadorEmailsSimulado();
    expect(enviador.extraerUltimoEnlace()).toBeNull();
    await enviador.enviar('a@b.com', 'Sin enlace', 'Mensaje plano.');
    expect(enviador.extraerUltimoEnlace()).toBeNull();
  });
});
