const assert=require('node:assert/strict');
const {effectivePackageMenu,latestMenuRevision,menuOfficialValues}=require('./app.js');
const rows=[
 {package_name:'Gold',revision:1,state:'draft',menu:{menu_starters:'Rascunho'}},
 {package_name:'Gold',revision:2,state:'active',menu:{menu_starters:'Ativo 2'},docsales_fields:{bebidas:'Água sem gás',tipo_servico:'não pertence ao menu'}},
 {package_name:'Gold',revision:3,state:'draft',menu:{menu_starters:'Rascunho 3'}},
 {package_name:'Pérola',revision:1,state:'draft',menu:{menu_starters:'Rascunho Pérola'}}
];
assert.equal(latestMenuRevision(rows,'Gold').revision,3);
assert.equal(latestMenuRevision(rows,'Gold','active').revision,2);
const first=effectivePackageMenu(rows,'Gold');
assert.equal(first.menu.menu_starters,'Ativo 2');
assert.deepEqual(first.official,{bebidas:'Água sem gás'});
assert.equal(effectivePackageMenu(rows,'Pérola').source,'reference');
assert.equal(effectivePackageMenu(rows,'Premium'),null);
rows.push({package_name:'Gold',revision:4,state:'active',menu:{menu_starters:'Ativo 4'}});
assert.equal(effectivePackageMenu(rows,'Gold').menu.menu_starters,'Ativo 4');
assert.equal(first.menu.menu_starters,'Ativo 2');
assert.equal(effectivePackageMenu(null,'Pérola'),null);
assert.deepEqual(menuOfficialValues({payment_terms:'não permitido',bebidas:'Água'}),{bebidas:'Água'});
console.log('PASS: somente revisão ativa, rascunhos independentes, cópia imutável, referência identificada e campos oficiais restritos.');
