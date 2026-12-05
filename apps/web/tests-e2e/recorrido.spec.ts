// PT-S1-E01..E03 + CL01..CL04 · Recorrido E2E en Chromium con viewport
// móvil 375×667: alta con verificación, duplicado sin revelar datos,
// variantes del email hacia la misma cuenta, recuperación completa y
// revocación de sesión desde el panel.
import { expect, test, type Page } from '@playwright/test';

const API = 'http://localhost:3000';
const CONTRASENA = 'contrasena-de-prueba-123';

/** Último enlace interceptado por el simulador para ese email. */
async function ultimoEnlacePara(email: string): Promise<string> {
  const respuesta = await fetch(`${API}/api/v1/dev/bandeja?email=${encodeURIComponent(email)}`);
  if (respuesta.status !== 200) {
    throw new Error(`sin email interceptado para ${email}: ${String(respuesta.status)}`);
  }
  const cuerpo = (await respuesta.json()) as { enlaces: string[] };
  const enlace = cuerpo.enlaces.at(-1);
  if (!enlace) throw new Error('el email no lleva enlace');
  return enlace;
}

async function tokenDe(email: string): Promise<string> {
  const enlace = await ultimoEnlacePara(email);
  const token = new URL(enlace).searchParams.get('token');
  if (!token) throw new Error(`el enlace no lleva token: ${enlace}`);
  return token;
}

/** Alta y verificación directas contra la API, para preparar escenarios. */
async function crearCuentaVerificada(email: string): Promise<void> {
  const alta = await fetch(`${API}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, contrasena: CONTRASENA, nombre: 'María E2E' }),
  });
  if (alta.status !== 201) throw new Error(`alta falló: ${String(alta.status)}`);
  const verificacion = await fetch(`${API}/api/v1/auth/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: await tokenDe(email) }),
  });
  if (verificacion.status !== 200)
    throw new Error(`verificación falló: ${String(verificacion.status)}`);
  // El alta abre una sesión restringida con su cookie: se cierra para que el
  // panel solo muestre las sesiones que este recorrido crea en los navegadores.
  const sesion = alta.headers
    .getSetCookie()
    .find((c: string) => c.startsWith('bexia_sesion='))
    ?.split(';')[0];
  const cuerpoAlta = (await alta.clone().json()) as { csrf_token: string };
  const csrf = cuerpoAlta.csrf_token;
  if (sesion && csrf) {
    await fetch(`${API}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { cookie: sesion, 'x-csrf-token': csrf },
    });
  }
}

/** CL04: nada se sale del ancho de la pantalla en el móvil. */
async function sinScrollHorizontal(pagina: Page): Promise<boolean> {
  return pagina.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

async function iniciarSesion(pagina: Page, email: string, contrasena: string): Promise<void> {
  await pagina.goto('/acceso');
  await pagina.fill('#email', email);
  await pagina.fill('#contrasena', contrasena);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await expect(pagina).toHaveURL(/\/cuenta$/);
}

test.describe.configure({ mode: 'serial' });

test('E01+CL03+CL04 · alta, verificación y acceso completos en móvil', async ({ page }) => {
  const email = 'e2e-movil@prueba.test';
  await page.goto('/registro');
  await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible();
  await page.fill('#nombre', 'María E2E');
  await page.fill('#email', email);
  await page.fill('#contrasena', CONTRASENA);
  await page.check('#acepto');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/revisa-tu-email/);
  await expect(page.getByText(email)).toBeVisible();
  expect(await sinScrollHorizontal(page)).toBe(true);

  // Camino humano: el enlace interceptado por el simulador se muestra en la
  // propia bandeja de pruebas de la pantalla y se abre con un clic.
  await page.getByRole('link', { name: 'Abrir el enlace de verificación' }).click();
  await expect(page.getByText('Cuenta verificada')).toBeVisible();
  expect(await sinScrollHorizontal(page)).toBe(true);

  await iniciarSesion(page, email, CONTRASENA);
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.locator('.etiqueta-estado', { hasText: 'activo' })).toBeVisible();
  // El consentimiento esencial figura concedido con su evidencia.
  await expect(page.getByText('Condiciones y privacidad (esencial)').first()).toBeVisible();
  await expect(page.getByText(/Concedido el/).first()).toBeVisible();
  expect(await sinScrollHorizontal(page)).toBe(true);
});

test('CL01 · el duplicado se rechaza sin revelar datos de la cuenta', async ({ page }) => {
  const email = 'e2e-duplicado@prueba.test';
  await crearCuentaVerificada(email);
  await page.goto('/registro');
  await page.fill('#email', email);
  await page.fill('#contrasena', 'otra-contrasena-456');
  await page.check('#acepto');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  const aviso = page.locator('.aviso-error');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('Ya existe una cuenta');
  await expect(aviso).not.toContainText(email);
});

test('CL02 · las variantes del email resuelven a la misma cuenta', async ({ page }) => {
  const email = 'e2e-variantes@prueba.test';
  await crearCuentaVerificada(email);
  await page.goto('/registro');
  await page.fill('#email', `  ${email.toUpperCase()} `);
  await page.fill('#contrasena', 'otra-contrasena-456');
  await page.check('#acepto');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.locator('.aviso-error')).toContainText('Ya existe una cuenta');
});

test('E02 · recuperar la contraseña con el enlace de 60 minutos', async ({ page }) => {
  const email = 'e2e-recuperar@prueba.test';
  await crearCuentaVerificada(email);

  await page.goto('/recuperar');
  await page.fill('#email', email);
  await page.getByRole('button', { name: 'Enviar el enlace' }).click();
  await expect(page.getByText('Solicitud registrada')).toBeVisible();

  const token = await tokenDe(email);
  await page.goto(`/restablecer?token=${token}`);
  await page.fill('#contrasena', 'nueva-contrasena-e2e-789');
  await page.fill('#repetida', 'nueva-contrasena-e2e-789');
  await page.getByRole('button', { name: 'Guardar la contraseña' }).click();
  await expect(page).toHaveURL(/\/cuenta$/);
  await expect(page.getByText(email)).toBeVisible();

  // La contraseña anterior ya no sirve (401 genérico en la pantalla).
  await page.goto('/acceso');
  await page.fill('#email', email);
  await page.fill('#contrasena', CONTRASENA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.locator('.aviso-error')).toContainText('no son correctos');
});

test('E03 · revocar una sesión la invalida en el otro navegador', async ({ browser }) => {
  const email = 'e2e-sesiones@prueba.test';
  await crearCuentaVerificada(email);

  const contextoA = await browser.newContext();
  const paginaA = await contextoA.newPage();
  const contextoB = await browser.newContext();
  const paginaB = await contextoB.newPage();

  await iniciarSesion(paginaA, email, CONTRASENA);
  await iniciarSesion(paginaB, email, CONTRASENA);

  // El panel de B muestra dos sesiones; revoca la que no es la suya (la de A).
  const otra = paginaB.locator('.elemento-sesion', { hasText: 'Otra sesión' });
  await expect(otra).toHaveCount(1);
  await otra.getByRole('button', { name: 'Cerrar' }).click();
  await expect(otra).toHaveCount(0);

  // La sesión de A quedó revocada: su panel redirige al acceso.
  await paginaA.goto('/cuenta');
  await expect(paginaA).toHaveURL(/\/acceso$/);

  await contextoA.close();
  await contextoB.close();
});
