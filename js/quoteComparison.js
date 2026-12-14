import { quoteOptions,quoteTotals } from './quoteModel.js';
import { quoteText, quoteMoneyIn } from './quoteI18n.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function quoteComparison(quote){
  const t=quoteText(quote.lang),money=quoteMoneyIn(quote.lang);
  const text=value=>esc(value||t.policyDefault).replace(/\n/g,'<br>');
  const vatLabel=option=>option.vat==='included'?t.vatIncl:option.vat==='excluded'?t.vatExcl+option.vatRate+'%':t.vatNone;
  const total=totals=>money(totals.errors.length?null:totals.total);
  const extras=option=>option.extras?.length?option.extras.map(item=>esc(item.name||t.extraDefault)+' × '+esc(item.qty)+' · '+money(item.price===''?null:Number(item.price))+(item.billing==='monthly'?t.perMonth:t.perOnce)).join('<br>'):t.none;
  const source=option=>option.source?esc((option.source.customized?t.srcCustom:option.source.manual?t.srcJson:t.srcFpt)+' · '+option.source.province+' / '+option.source.ward):t.srcHand;
  const period=totals=>totals.postpaid?t.cmpPostpaid(totals.months??'—'):t.cmpPrepaid(totals.months??'—',totals.gift??'—');
  const options=quoteOptions(quote),totals=options.map(quoteTotals);
  const intro='<div class="q-compare-intro"><strong>'+esc(t.cmpTitle(options.length))+'</strong><p>'+esc(t.cmpNote)+'</p></div>';
  if(options.length===2)return intro+'<div class="q-two-options">'+options.map((option,index)=>{
    const sum=totals[index];
    return '<section class="q-option-card"><small>'+esc(t.option(index+1))+'</small><h2>'+esc(option.packageName||t.noPackage)+'</h2><p class="q-option-specs">'+text(option.specs)+'</p><div class="q-option-period">'+esc(period(sum))+'</div><div class="q-option-upfront"><small>'+esc(t.upfront)+'</small><strong>'+total(sum)+'</strong></div><dl><dt>'+esc(t.monthlyUnit)+'</dt><dd>'+money(sum.monthly)+'</dd><dt>'+esc(t.fee)+'</dt><dd>'+money(sum.fee)+'</dd><dt>'+esc(t.extrasLabel)+'</dt><dd>'+extras(option)+'</dd><dt>'+esc(t.discountLbl)+'</dt><dd>'+money(sum.discount)+'</dd><dt>VAT</dt><dd>'+esc(vatLabel(option))+'</dd></dl><div class="q-option-conditions"><strong>'+esc(t.conditions)+'</strong><p>'+text(option.notes)+'</p></div><p class="q-option-source">'+source(option)+'</p></section>';
  }).join('')+'</div>';
  let result=intro;
  for(let start=0;start<options.length;start+=3){
    const group=options.slice(start,start+3),sums=totals.slice(start,start+3);
    const rows=[
      [t.specsLbl,option=>text(option.specs)],
      [t.cycle,(_,index)=>esc(period(sums[index]))],
      [t.monthlyUnit,(_,index)=>money(sums[index].monthly)],
      [t.fee,(_,index)=>money(sums[index].fee)],
      [t.extrasLabel,extras],
      [t.discountLbl,(_,index)=>money(sums[index].discount)],
      ['VAT',option=>esc(vatLabel(option))],
      [t.upfrontLbl,(_,index)=>total(sums[index]),'q-compare-total'],
      [t.conditions,option=>text(option.notes)],
      [t.srcLbl,source],
    ];
    result+='<section class="q-compare-group">'+(options.length>3?'<h3>'+esc(t.optionsRange(start+1,start+group.length))+'</h3>':'')+'<table class="q-compare-table"><thead><tr><th>'+esc(t.content)+'</th>'+group.map((option,index)=>'<th><small>'+esc(t.option(start+index+1))+'</small>'+esc(option.packageName||t.noPackage)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([label,value,className])=>'<tr class="'+(className||'')+'"><th>'+esc(label)+'</th>'+group.map((option,index)=>'<td>'+value(option,index)+'</td>').join('')+'</tr>').join('')+'</tbody></table></section>';
  }
  return result;
}
