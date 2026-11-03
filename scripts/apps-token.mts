// A new token for a desktop app's data (/api/apps/<codigo>/datos/…):
//   pnpm apps:token carga-concar
// Prints the token (goes in the PC's .env as INROCONTA_TOKEN) and the entry to ADD to
// APPS_DATOS_TOKENS in Vercel (Settings → Environment Variables; several separated by commas).
// Only the hash goes to Vercel: whoever reads the variable cannot use it.
import { createHash, randomBytes } from 'node:crypto';

const app = (process.argv[2] ?? '').trim().toLowerCase();
if (!/^[a-z0-9-]{1,60}$/.test(app)) {
    console.error('Uso: pnpm apps:token <codigo-de-la-app>   (p. ej. carga-concar)');
    process.exit(1);
}
const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');
console.log(`Token (en el .env de cada PC, como INROCONTA_TOKEN; no lo compartas por chat):\n  ${token}\n`);
console.log(`Agrega a APPS_DATOS_TOKENS en Vercel (separado por coma si ya hay otros) y vuelve a desplegar:\n  ${app}=${hash}`);
