const assert=require('node:assert/strict');
const {isDemoConfig}=require('./app.js');
assert(isDemoConfig({demo:true,url:'https://demo.invalid',key:'DEMO_ONLY'}));
assert(!isDemoConfig({demo:true,url:'https://pbbbgjauvgnnduvnoafn.supabase.co',key:'DEMO_ONLY'}));
assert(!isDemoConfig({demo:false,url:'https://demo.invalid',key:'DEMO_ONLY'}));
assert(!isDemoConfig({demo:true,url:'https://demo.invalid',key:'live-key'}));
console.log('PASS: entrada direta estritamente limitada ao modo fictício.');
