import './tableZoom.css';
const STORE='ibb5_table_zoom_v1';
const MIN=60,MAX=140,STEP=10;
export function installTableZoom(root=document.body){
 const records=new Map();let saved={},frame=0;
 try{saved=JSON.parse(localStorage.getItem(STORE)||'{}');if(!saved||typeof saved!=='object'||Array.isArray(saved))saved={};}catch{}
 const tableKey=table=>{const scope=table.closest('.panel[id],[role="dialog"][id],dialog[id]')||table.parentElement.closest('[id]')||root;return (scope.id||'dashboard')+':'+(table.id||'table-'+[...scope.querySelectorAll('table')].indexOf(table));};
 const eligible=table=>!table.matches('.perf-table')&&!table.closest('#perfStickyClone,[id$="StickyClone"],.table-zoom-controls,.dpv-stage')&&(!table.id||document.getElementById(table.id)===table);
 function mount(table,toolbar){
  const dayTools=table.matches('.dr-late-table')?table.closest('[data-late-summary]')?.querySelector(':scope>.dr-card-head'):table.id==='dpTable'?document.querySelector('#ibbDayPerf .dp-head'):null;
  let head=null;
  if(dayTools)head=dayTools;
  else for(let block=table.parentElement;block&&block!==root;block=block.parentElement){
   if(block.querySelectorAll('table').length!==1)continue;
   head=[...block.children].find(child=>!child.contains(table)&&!child.matches('.table-zoom-controls')&&(child.matches('h2,h3,h4,.heading,.pending-schedule-head,.pending-head,.dc-heading,.ibbc-block-head,.dp-contract-head,.wr-section-head,.dr-card-head,.mk-head,.ana-channel-head')||child.querySelector('h2,h3,h4')));
   if(head)break;
  }
  if(head){
   if(head.matches('h2,h3,h4')){const line=document.createElement('div');line.className='table-zoom-heading';head.before(line);line.append(head);head=line;}
   const tools=head.matches('.dp-head')?null:head.querySelector('.filters,.dc-controls,.wr-tools,.mk-tools,.dp-controls,.dr-late-tools');const target=tools||head;
   target.classList.add('table-zoom-heading');toolbar.classList.add('table-zoom-inline');
   const date=target.matches('.pending-schedule-head')?target.querySelector(':scope>label'):null;if(date)date.before(toolbar);else target.append(toolbar);return;
  }
  const container=table.closest('.tablewrap,.dc-scroll,.dp-scroll,.ibbc-scroll,.mk-scroll,.wr-scroll,.ana-monthly-scroll');const anchor=container&&container.querySelectorAll('table').length===1?container:table;anchor.before(toolbar);
 }
 function attach(table){const key=tableKey(table),toolbar=document.createElement('div');toolbar.className='table-zoom-controls';toolbar.setAttribute('data-capture-ui','');toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Thu phóng bảng');toolbar.dataset.tableZoomFor=key;
  toolbar.innerHTML='<button type="button" data-zoom="-1" aria-label="Thu nhỏ bảng" title="Thu nhỏ bảng">A−</button><button type="button" data-zoom="reset" aria-label="Khôi phục kích thước bảng" title="Trở về 100%"><output aria-live="polite">100%</output></button><button type="button" data-zoom="1" aria-label="Phóng to bảng" title="Phóng to bảng">A+</button>';
  mount(table,toolbar);
  let percent=Number.isFinite(saved[key])?Math.max(MIN,Math.min(MAX,saved[key])):100;
  function apply(){table.style.zoom=percent===100?'':String(percent/100);toolbar.querySelector('output').textContent=percent+'%';toolbar.querySelector('[data-zoom="-1"]').disabled=percent<=MIN;toolbar.querySelector('[data-zoom="1"]').disabled=percent>=MAX;table.dataset.tableZoom=String(percent);}
  toolbar.addEventListener('click',event=>{const button=event.target.closest('[data-zoom]');if(!button||button.disabled)return;percent=button.dataset.zoom==='reset'?100:Math.max(MIN,Math.min(MAX,percent+Number(button.dataset.zoom)*STEP));saved[key]=percent;try{localStorage.setItem(STORE,JSON.stringify(saved));}catch{}apply();window.dispatchEvent(new Event('resize'));});apply();records.set(table,{toolbar});
 }
 function alignDialogActions(){
  for(const dialog of root.querySelectorAll('dialog,[role="dialog"]')){
   for(const head of dialog.querySelectorAll('header,.heading,.dr-card-head,.aged-contract-head,.mk-head,.wr-section-head,.rc-dialog-head,.ct-dialog-heading')){
    if(head.closest('dialog,[role="dialog"]')!==dialog||!head.querySelector('h2,h3,h4'))continue;
    const close=[...head.querySelectorAll('button')].find(button=>button.textContent.trim()==='Đóng'||/^Đóng(?:\s|$)/i.test(button.getAttribute('aria-label')||''));
    if(!close)continue;
    head.classList.add('dialog-actions-heading');
    let actions=head.querySelector(':scope>.dialog-heading-actions');
    if(!actions){actions=document.createElement('div');actions.className='dialog-heading-actions';actions.setAttribute('role','group');actions.setAttribute('aria-label','Thao tác cửa sổ');head.append(actions);}
    if(close.parentElement!==actions)actions.prepend(close);
    for(const toolbar of head.querySelectorAll('.table-zoom-controls'))if(toolbar.parentElement!==actions)actions.append(toolbar);
   }
  }
 }
 function scan(){frame=0;for(const [table,record]of records)if(!root.contains(table)||!root.contains(record.toolbar)){record.toolbar.remove();records.delete(table);}root.querySelectorAll('table').forEach(table=>{if(eligible(table)&&!records.has(table))attach(table);});alignDialogActions();}
 const observer=new MutationObserver(()=>{if(!frame)frame=requestAnimationFrame(scan);});observer.observe(root,{childList:true,subtree:true});scan();return()=>{observer.disconnect();if(frame)cancelAnimationFrame(frame);for(const [table,{toolbar}]of records){table.style.zoom='';delete table.dataset.tableZoom;toolbar.remove();}records.clear();};
}
