(function attachMasajUtils(global){
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const fd=d=>d.split('-').reverse().join('.');
  const money=p=>Math.round(p)+' грн';
  function mask(v){const d=v.replace(/\D/g,'').replace(/^380|^0/,'').slice(0,9);let r='+380';if(d)r+=' ('+d.slice(0,2);if(d.length>2)r+=') '+d.slice(2,5);if(d.length>5)r+='-'+d.slice(5,7);if(d.length>7)r+='-'+d.slice(7,9);return r}
  const phoneOk=v=>v.replace(/\D/g,'').length===12;
  const ST=Object.freeze({pending:'Очікує підтвердження',confirmed:'Підтверджено',completed:'Завершено',no_show:'Не з’явився',rejected:'Відхилено',cancelled:'Скасовано'});
  global.MasajUtils=Object.freeze({esc,fd,money,ST,mask,phoneOk});
})(window);
