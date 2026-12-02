import { supabaseConfig } from './supabase-config.mjs';

export const connectedMode = Boolean(supabaseConfig);

export async function connectSupabase() {
  const sdk = document.createElement('script');
  sdk.src = new URL('./vendor/supabase.js', import.meta.url).href;
  await new Promise((resolve, reject) => {
    sdk.onload = resolve;
    sdk.onerror = () => reject(new Error('No se pudo cargar la conexión con Supabase.'));
    document.head.append(sdk);
  });
  return globalThis.supabase.createClient(supabaseConfig.url, supabaseConfig.publishableKey);
}

export async function queryLeague(client, operation = 'snapshot', args) {
  const { data, error } = await client.rpc('palabrita_' + operation, args);
  if (error) {
    if (['22023', '42501', '23505'].includes(error.code)) throw new Error(error.message);
    throw new Error('No se pudo conectar con la liga. Comprueba tu conexión e inténtalo de nuevo.');
  }
  return data;
}
