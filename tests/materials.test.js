import test from 'node:test';import assert from 'node:assert/strict';
import {materialRequest,changeMaterial,materialTotals} from '../js/materialModel.js';
import {handleMaterials} from '../api/_materials.js';
const now=new Date('2026-12-02T10:00:00+07:00'),owner={id:'11111111-1111-4111-8111-111111111111',role:'staff',acc:'DNG.ChuongHM'},manager={id:'22222222-2222-4222-8222-222222222222',role:'manager',acc:''},other={id:'33333333-3333-4333-8333-333333333333',role:'staff',acc:'DNG.ManLM3'},lead={id:'44444444-4444-4444-8444-444444444444',role:'lead',acc:'DNG.Vypv'};
const request=()=>({...materialRequest({item:'Mũ bảo hiểm',quantity:5,due:'2026-12-10'},now),status:'requested',issuedQuantity:0});
const issued=()=>({...changeMaterial(request(),{action:'issue',quantity:5},{manager:true,actor:'TP',now}),photos:[{id:'photo',status:'ready',path:'private/path.jpg'}]});
const receipt={action:'receipt',receiptId:'55555555-5555-4555-8555-555555555555',contract:'DAAAR123',customer:'Khách thử',phone:'0900000000',address:'Đà Nẵng',date:'2026-12-02',quantity:2,photoIds:['photo']};
test('partial reconciliation reserves pending quantities and only approval completes an advance',()=>{
 let data=changeMaterial(issued(),receipt,{owner:true,actor:owner.acc,now});assert.deepEqual(materialTotals(data),{issued:5,approved:0,pending:2,remaining:5,available:3});
 assert.throws(()=>changeMaterial(data,{...receipt,contract:'B',quantity:4},{owner:true,now}),/vượt/);
 assert.throws(()=>changeMaterial(data,receipt,{owner:true,now}),/đã được ghi nhận/);
 data=changeMaterial(data,{action:'approve',receiptId:receipt.receiptId},{manager:true,actor:'TP',now});assert.equal(materialTotals(data).remaining,3);
 data=changeMaterial(data,{...receipt,contract:'B',quantity:3,receiptId:'second'},{owner:true,now});data=changeMaterial(data,{action:'approve',receiptId:'second'},{manager:true,now});assert.equal(data.status,'completed');
});
test('proof, roles, dates and rejection are enforced; midnight uses Vietnam day',()=>{
 for(const input of [{...receipt,photoIds:[]},{...receipt,photoIds:['not-owned']},{...receipt,date:'2026-12-03'}])assert.throws(()=>changeMaterial(issued(),input,{owner:true,now}));
 assert.throws(()=>changeMaterial(issued(),receipt,{manager:true,now}),/Chỉ nhân sự/);
 assert.throws(()=>changeMaterial(request(),{action:'issue',quantity:1},{owner:true,now}),/Trưởng phòng/);
 let data=changeMaterial(issued(),receipt,{owner:true,now});assert.throws(()=>changeMaterial(data,{action:'approve',receiptId:receipt.receiptId},{owner:true,now}),/Trưởng phòng/);
 data=changeMaterial(data,{action:'reject',receiptId:receipt.receiptId,note:'Thiếu ảnh khách nhận'},{manager:true,now});assert.equal(materialTotals(data).available,5);
 const night=issued();night.issuedAt='2026-12-01T18:00:00Z';assert.throws(()=>changeMaterial(night,{...receipt,date:'2026-12-01'},{owner:true,now}),/Ngày tặng/);
 for(const q of [0,-1,1.2,10001])assert.throws(()=>materialRequest({item:'Mũ',quantity:q},now));
});
function fixture(){const records=new Map(),people=[owner,other,manager,lead];let race=false;
 const admin={from(table){let filters=[],operation='read',value,one=false,start=0,end=9999;const chain={select(){return chain;},eq(k,v){filters.push(r=>r[k]===v);return chain;},in(k,v){filters.push(r=>v.includes(r[k]));return chain;},order(){return chain;},range(a,b){start=a;end=b;return chain;},insert(v){operation='insert';value=v;return chain;},update(v){operation='update';value=v;return chain;},single(){one=true;return chain;},maybeSingle(){one=true;return chain;},then(resolve,reject){try{let data=table==='profiles'?people:[...records.values()];data=data.filter(r=>filters.every(f=>f(r)));if(operation==='insert'){if(records.has(value.id))return Promise.resolve({data:null,error:{code:'23505'}}).then(resolve);const r={...value,created_at:now.toISOString(),updated_at:now.toISOString()};records.set(r.id,r);data=[r];}if(operation==='update'){data=race?[]:data.map(r=>{const n={...r,...value};records.set(n.id,n);return n;});}return Promise.resolve({data:one?data[0]||null:data.slice(start,end+1),error:null}).then(resolve,reject);}catch(e){return Promise.reject(e).then(resolve,reject);}}};return chain;},storage:{from(){return {createSignedUrl:async()=>({data:{signedUrl:'https://private.test/image'}})};}}};
 const invoke=async(caller,method='GET',body={},query={})=>{const res={status(n){this.code=n;return this;},json(v){this.body=v;return this;}};try{await handleMaterials({method,body,query},res,{admin,caller});}catch(error){res.status(400).json({error:error.message});}return res;};return {records,invoke,setRace(){race=true;}};
}
test('API scopes staff, lead and manager, blocks CTV and forged owners',async()=>{const f=fixture(),id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 assert.equal((await f.invoke(owner,'POST',{action:'create',id,item:'Mũ',quantity:5})).code,200);
 assert.equal(f.records.get(id).data.status,'issued');assert.equal(f.records.get(id).data.issuedQuantity,5);
 assert.equal((await f.invoke(other,'POST',{action:'create',id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',ownerId:owner.id,item:'Mũ',quantity:1})).code,403);
 assert.equal((await f.invoke(other)).body.records.length,0);assert.equal((await f.invoke(lead)).body.records.length,1);assert.equal((await f.invoke(manager)).body.records.length,1);
 assert.equal((await f.invoke({...owner,role:'ctv'})).code,403);
 assert.equal((await f.invoke(other,'GET',{}, {id,photo:'photo'})).code,403);
 assert.equal((await f.invoke(manager,'POST',{action:'issue',id,revision:99,quantity:5})).code,409);
 f.records.get(id).data.status='requested';f.records.get(id).data.issuedQuantity=0;assert.equal((await f.invoke(manager,'POST',{action:'issue',id,revision:1,quantity:5})).code,200);
 f.setRace();assert.equal((await f.invoke(owner,'POST',{...receipt,id,revision:2,photoIds:['photo']})).code,400); // missing proof must fail before a write
 f.records.get(id).data.photos=[{id:'photo',status:'ready'}];assert.equal((await f.invoke(owner,'POST',{...receipt,id,revision:2})).code,409);
});

test('TP and team lead can archive/restore, staff and outside team cannot; receipts remain intact',async()=>{
 const f=fixture(),id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';await f.invoke(owner,'POST',{action:'create',id,item:'Áo mưa',quantity:3});
 assert.equal((await f.invoke(owner,'POST',{action:'delete',id,revision:1})).code,403);
 assert.equal((await f.invoke({...lead,acc:'DNG.HoaNTB6'},'POST',{action:'delete',id,revision:1})).code,403);
 assert.equal((await f.invoke(lead,'POST',{action:'delete',id,revision:1})).code,200);
 assert.equal((await f.invoke(owner)).body.records.length,0);assert.equal((await f.invoke(lead)).body.records.length,1);assert.equal(f.records.get(id).data.issuedQuantity,3);
 assert.equal((await f.invoke(owner,'POST',{...receipt,id,revision:2})).code,409);
 assert.equal((await f.invoke(manager,'POST',{action:'restore',id,revision:2})).code,200);assert.equal((await f.invoke(owner)).body.records.length,1);
});

test('CCCD preserves leading zero, accepts old records without CCCD and rejects invalid numbers',()=>{
 const data=changeMaterial(issued(),{...receipt,cccd:'012345678901'},{owner:true,now});assert.equal(data.receipts[0].cccd,'012345678901');
 assert.equal(changeMaterial(issued(),receipt,{owner:true,now}).receipts[0].cccd,'');
 for(const cccd of ['123','0123456789012','01234567890X'])assert.throws(()=>changeMaterial(issued(),{...receipt,cccd},{owner:true,now}),/12 chữ số/);
});
