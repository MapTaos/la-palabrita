import { supabaseConfig } from './supabase-config.mjs';

export async function connectSupabase() {
  if (!supabaseConfig?.url || !supabaseConfig?.publishableKey) {
    throw new Error('Falta la configuración de Supabase de la liga. Contacta con el administrador.');
  }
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

export async function queryHistory(client) {
  const { data, error } = await client.rpc('palabrita_history');
  if (error && !['PGRST202', '42883'].includes(error.code)) {
    console.warn('El histórico de la liga no está disponible.', error.code);
  }
  return error ? null : data;
}

export async function inviteLeaguePlayer(client, input) {
  const { data, error } = await client.functions.invoke('invitar-jugador', { body: input });
  if (error) {
    const payload = await error.context?.json?.().catch(() => null);
    throw new Error(payload?.message ?? 'No se pudo enviar la invitación. Comprueba el estado de la ficha e inténtalo de nuevo.');
  }
  return data;
}
