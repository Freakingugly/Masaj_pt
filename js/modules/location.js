(function attachMasajLocation(global){
  const $=selector=>global.document.querySelector(selector);
  const normPlace=v=>String(v||'').trim().toLocaleLowerCase('uk-UA').replace(/\s+/g,' ');
  function specialistPlaces(p){const cfg=p.location_settings||{},rows=[],base=cfg.base||{};if(base.settlement&&(base.studio!==false||base.visit===true))rows.push({region:base.region||'',district:base.district||'',settlement:base.settlement,mode:base.studio&&base.visit?'both':base.visit?'visit':'studio'});(Array.isArray(cfg.additional)?cfg.additional:[]).forEach(x=>{if(x.settlement)rows.push({...x,mode:['studio','both'].includes(x.mode)?x.mode:'visit'})});const excluded=new Set((Array.isArray(cfg.travel?.exclude)?cfg.travel.exclude:[]).map(normPlace));return rows.filter(x=>!excluded.has(normPlace(x.settlement)))}
  function placeKey(x){return [normPlace(x.region),normPlace(x.district),normPlace(x.settlement)].join('|')}
  async function discoverNearbySettlements(){
 const region=$('#loc-region')?.value.trim(),district=$('#loc-district')?.value.trim(),settlement=$('#loc-settlement')?.value.trim(),radius=Number($('#loc-radius')?.value||0),status=$('#geo-discover-status'),area=$('#loc-additional');
 if(!region||!settlement)throw new Error('Спочатку вкажи область і основний населений пункт.');
 if(!radius)throw new Error('Обери радіус виїзду від 10 до 100 км.');
 if(status)status.textContent='Шукаємо координати населеного пункту…';
 const query=encodeURIComponent([settlement,district,region,'Україна'].filter(Boolean).join(', '));
 const geo=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q='+query,{headers:{'Accept':'application/json'}});
 if(!geo.ok)throw new Error('Сервіс пошуку адрес тимчасово недоступний. Спробуй пізніше.');
 const places=await geo.json(),origin=places[0];
 if(!origin||origin.address?.country_code!=='ua')throw new Error('Не вдалося точно визначити населений пункт в Україні. Перевір назву й область.');
 if(status)status.textContent='Знайшли координати. Шукаємо населені пункти в радіусі '+radius+' км…';
 const meters=radius*1000,lat=Number(origin.lat),lon=Number(origin.lon);
 const overpass='[out:json][timeout:25];(nwr(around:'+meters+','+lat+','+lon+')["place"~"city|town|village|hamlet|isolated_dwelling"];);out center tags;';
 const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
 let data=null,lastError=null;
 for(const endpoint of endpoints){try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:'data='+encodeURIComponent(overpass)});if(!response.ok)throw new Error('HTTP '+response.status);data=await response.json();break}catch(err){lastError=err}}
 if(!data)throw new Error('Не вдалося отримати список населених пунктів. '+(lastError?.message||''));
 const found=new Map();
 for(const item of data.elements||[]){const tags=item.tags||{},name=tags['name:uk']||tags.name;if(!name)continue;const p=item.center||item;if(!Number.isFinite(Number(p.lat))||!Number.isFinite(Number(p.lon)))continue;const key=name.trim().toLocaleLowerCase('uk-UA');if(key===settlement.toLocaleLowerCase('uk-UA'))continue;const addr=tags['addr:district']||tags['is_in:county']||district||'';found.set(key,[name,addr,region,'виїзд'].join(' | '))}
 const lines=[...found.values()].sort((a,b)=>a.localeCompare(b,'uk'));
 if(!lines.length)throw new Error('У цьому радіусі не знайдено населених пунктів. Можеш додати їх вручну.');
 const existing=(area.value||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),seen=new Set(existing.map(x=>x.split('|')[0].trim().toLocaleLowerCase('uk-UA'))),added=lines.filter(x=>!seen.has(x.split('|')[0].trim().toLocaleLowerCase('uk-UA')));
 area.value=[...existing,...added].join('\n');
 if(status)status.textContent='Знайдено '+lines.length+' населених пунктів; додано нових: '+added.length+'. Перевір список перед збереженням.';
}

  global.MasajLocation=Object.freeze({normPlace,specialistPlaces,placeKey,discoverNearbySettlements});
})(window);
