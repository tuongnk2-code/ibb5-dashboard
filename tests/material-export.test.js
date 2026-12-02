import test from 'node:test';import assert from 'node:assert/strict';import JSZip from 'jszip';import * as XLSX from 'xlsx';
import {monthlyMaterialReceipts,buildMaterialArchive} from '../js/materialExport.js';
const base={id:'advance',owner_id:'staff',data:{ownerAcc:'DNG.ChuongHM',item:'Mũ bảo hiểm',createdAt:'2026-11-01',photos:[{id:'p1',status:'ready',mime:'image/jpeg'},{id:'p2',status:'ready',mime:'image/jpeg'}],receipts:[{contract:'DAAAR123',customer:'=literal name',phone:'0900000000',cccd:'012345678901',address:'Đà Nẵng',quantity:1,date:'2026-12-02',status:'approved',photoIds:['p1','p2'],reviewedAt:'2026-12-03T00:00:00Z',reviewedBy:'TP'},{contract:'PENDING',status:'pending',date:'2026-12-02',photoIds:['p1']},{contract:'NOVEMBER',status:'approved',date:'2026-11-30',photoIds:['p1']} ]}};
test('monthly export uses gift month, approval and caller-scoped owner filters, excludes deleted records',()=>{
 assert.equal(monthlyMaterialReceipts([base],'2026-12').length,1);assert.equal(monthlyMaterialReceipts([base],'2026-11')[0].receipt.contract,'NOVEMBER');assert.equal(monthlyMaterialReceipts([base],'2026-12','other').length,0);assert.equal(monthlyMaterialReceipts([{...base,data:{...base.data,deletedAt:'now'}}],'2026-12').length,0);assert.throws(()=>monthlyMaterialReceipts([base],''));
});
test('ZIP includes all proof images and Excel links; CCCD/phone remain strings and formulas stay literal',async()=>{
 const entries=monthlyMaterialReceipts([base],'2026-12'),calls=[];const bytes=await buildMaterialArchive(entries,{month:'2026-12',outputType:'uint8array',getPhoto:async(id,photo)=>{calls.push([id,photo]);return new Uint8Array([255,216,255,photo==='p1'?1:2]);}}),zip=await JSZip.loadAsync(bytes);
 assert.equal(calls.length,2);const images=Object.keys(zip.files).filter(name=>name.endsWith('.jpg'));assert.equal(images.length,2);assert.ok(images.every(name=>name.startsWith('Hinh_anh/DNG_ChuongHM/001_DAAAR123/')));assert.ok(zip.file('HUONG_DAN.txt'));
 const book=XLSX.read(await zip.file('Bang_hoan_ung_2026-12.xlsx').async('uint8array'),{type:'array'}),sheet=book.Sheets['Bang hoan ung'];assert.equal(sheet.D2.v,'012345678901');assert.equal(sheet.D2.t,'s');assert.equal(sheet.C2.v,'0900000000');assert.equal(sheet.B2.v,'=literal name');assert.equal(sheet.B2.f,undefined);assert.equal(sheet.L2.l.Target,images[0]);assert.equal(XLSX.utils.sheet_to_json(book.Sheets['Danh sach anh']).length,2);
});
test('export fails instead of downloading incomplete proof bundles',async()=>{
 const entries=monthlyMaterialReceipts([base],'2026-12');await assert.rejects(buildMaterialArchive([],{month:'2026-12'}),/Không có hoàn ứng/);
 await assert.rejects(buildMaterialArchive(entries,{month:'2026-12',getPhoto:async()=>{throw Error('Ảnh không tải được');}}),/Ảnh không tải được/);
 await assert.rejects(buildMaterialArchive(entries,{month:'2026-12',maxBytes:1,getPhoto:async()=>new Uint8Array(2)}),/vượt 250 MB/);
});
