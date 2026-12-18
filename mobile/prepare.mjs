import { cpSync, writeFileSync } from 'node:fs';

let api;
try { api = new URL(process.env.STILLWELL_API_URL); } catch {
  throw new Error('Set STILLWELL_API_URL to your HTTPS Stillwell server origin.');
}
if (api.protocol!=='https:' || api.username || api.password || api.pathname!=='/' || api.search || api.hash) {
  throw new Error('STILLWELL_API_URL must be an HTTPS origin without a path or credentials.');
}
const assets = new URL('../public/',import.meta.url);
const output = new URL('www/',import.meta.url);
cpSync(assets,output,{recursive:true});
writeFileSync(new URL('native.js',output),'window.stillwellNative = '+JSON.stringify({ apiBase:api.origin })+';\n');
