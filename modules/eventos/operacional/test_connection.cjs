const assert=require('node:assert/strict');const {connectionStatus}=require('./app.js');
assert.equal(connectionStatus({state:'credential_missing'}).ok,false);
for(const state of ['provider_denied','endpoint_unavailable','rate_limited','unavailable','schema_unrecognized','unknown'])assert.equal(connectionStatus({state}).ok,false);
assert.equal(connectionStatus({state:'catalog_read'}).ok,false);
const result=connectionStatus({state:'catalog_read',categories:{models:{recognized:true,count:13,items:[{name:'PRIVATE'}]},products:{recognized:true,count:20},fields:{recognized:true,count:55},payment:{recognized:false,count:0},signers:{recognized:true,count:-1},unknown:{recognized:true,count:99}}});
assert.equal(result.ok,true);assert.deepEqual(result.counts,[{label:'Modelos',count:13},{label:'Serviços/produtos',count:20},{label:'Campos',count:55}]);assert(!JSON.stringify(result).includes('PRIVATE'));console.log('PASS: estados de conexão, contagens e não exposição de dados.');