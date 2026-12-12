import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {cleanWarehouseLead,leadPhone,parseWarehouseCsv,warehouseCsv,warehouseIdentity} from '../js/leadWarehouseModel.js';
import fixtureModule from './lead-warehouse-fixture.cjs';
const lead=(patch={})=>cleanWarehouseLead({name:'Quán mẫu',address:'Địa chỉ 1',...patch});
test('warehouse keeps missing and invalid phones, normalizes phones without inventing Zalo',()=>{
 assert.equal(lead().phone_status,'missing');assert.equal(lead().phone,'');assert.equal(lead({phone_raw:'+84 384 563 233'}).phone,'0384563233');assert.equal(leadPhone('0236 123 4567').phone_status,'other');assert.equal(leadPhone('Chưa biết').phone_status,'invalid');assert.equal(lead({phone_raw:'Chưa biết'}).phone_raw,'Chưa biết');assert.equal(lead().zalo,undefined);
 assert.equal(warehouseIdentity(lead({name:' QUÁN Mẫu '})),warehouseIdentity(lead({name:'quan mau'})));
 assert.notEqual(warehouseIdentity(lead({address:'Địa chỉ 2'})),warehouseIdentity(lead()));
});
test('warehouse fields, dates and links validated; unknown values remain unknown',()=>{
 assert.equal(lead().rating,null);assert.equal(lead().verified_at,null);assert.throws(()=>lead({name:''}),/tên/);assert.throws(()=>lead({address:''}),/địa chỉ/);assert.throws(()=>lead({maps_url:'javascript:alert(1)'}),/không hợp lệ/);assert.throws(()=>lead({website:'https://user:secret@example.com'}),/không hợp lệ/);assert.throws(()=>lead({rating:6}),/Đánh giá/);assert.throws(()=>lead({review_count:1.5}),/lượt/);assert.throws(()=>lead({collected_at:'2026-12-12'}),/múi giờ/);assert.throws(()=>lead({extra:'[]'}),/bổ sung/);assert.equal(lead({extra:'{"Có wifi":true}'}).extra['Có wifi'],true);
});
test('CSV round trips multiline data, phones, extra properties and handles unsafe spreadsheet formulas',()=>{
 const a=lead({name:'=HYPERLINK("x")',notes:'Dòng 1\nDòng "hai"',phone_raw:'+84 384 563 233',tags:['Cafe','Tiềm năng'],extra:{wifi:true}}),text=warehouseCsv([a]);assert.match(text,/"'=HYPERLINK/);const b=cleanWarehouseLead(parseWarehouseCsv(text)[0]);assert.deepEqual(b,a);assert.throws(()=>parseWarehouseCsv('name,address\n"a,b'),/ngoặc kép/);assert.throws(()=>parseWarehouseCsv('name,name\na,b'),/trùng/);assert.throws(()=>parseWarehouseCsv('name,address\na,b,c'),/số cột/);
 const extended=cleanWarehouseLead(parseWarehouseCsv('Tên cơ sở,Địa chỉ,Plus Code,Có chỗ đậu xe\nQuán mẫu,Địa chỉ 1,AB12+CD,Có')[0]);assert.equal(extended.extra['Plus Code'],'AB12+CD');assert.equal(extended.extra['Có chỗ đậu xe'],'Có');assert.throws(()=>parseWarehouseCsv('name,address,A,a\nQuán,Địa chỉ,1,2'),/trùng/);
});
test('API enforces manager access, rejects invalid batch atomically, deduplicates and checks revisions',async()=>{
 const {ids,records,history,request}=await fixtureModule.fixture();assert.equal((await request(null)).status,401);assert.equal((await request(ids.staff)).status,403);
 const id=randomUUID(),data=lead();assert.equal((await request(ids.manager,'POST',{action:'import',items:[{id,data},{id:randomUUID(),data:{}}]})).status,400);assert.equal(records.length,0);
 let result=await request(ids.manager,'POST',{action:'create',id,data});assert.equal(result.status,200);assert.equal(result.body.results[0].result,'created');
 result=await request(ids.manager,'POST',{action:'create',id:randomUUID(),data:lead({name:'QUAN MAU',notes:'Không ghi đè'})});assert.equal(result.body.results[0].result,'duplicate');assert.equal(records.length,1);assert.equal(records[0].data.notes,'');
 assert.equal((await request(ids.manager,'GET',null,{phone:'missing'})).body.count,1);assert.equal((await request(ids.manager,'GET',null,{q:'quan mau'})).body.count,1);assert.equal((await request(ids.manager,'GET',null,{province:'Khác'})).body.count,0);
 assert.equal((await request(ids.manager,'POST',{action:'update',id,revision:2,data})).status,409);
 assert.equal((await request(ids.manager,'POST',{action:'update',id,revision:1,data:lead({phone_raw:'0905123456'})})).status,200);assert.equal(records[0].revision,2);assert.equal(history[1].previous_data.phone_status,'missing');assert.equal((await request(ids.manager,'GET',null,{id})).body.history.length,2);
 assert.equal((await request(ids.manager,'GET',null,{phone:'bad'})).status,400);assert.equal((await request(ids.manager,'GET',null,{page:0})).status,400);assert.equal((await request(ids.manager,'POST',{action:'delete',id})).status,400);
});
