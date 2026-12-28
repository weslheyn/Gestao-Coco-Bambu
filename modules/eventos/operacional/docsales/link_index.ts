import {makeLinkHandler} from './link_handler.mjs';
const publishable=()=>{try{return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default;}catch{return undefined;}};
Deno.serve(makeLinkHandler({
 apiKey:publishable()||Deno.env.get('SUPABASE_ANON_KEY'),
 serviceKey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
 providerToken:Deno.env.get('DOCSALES_API_TOKEN'),
 allowedOrigins:(Deno.env.get('EP_ALLOWED_ORIGINS')||'https://weslheyn.github.io').split(',').map(s=>s.trim()).filter(Boolean)
}));