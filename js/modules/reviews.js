(function attachMasajReviews(global){
  function createReviews({state,api,escapeHtml}){
    const esc=escapeHtml;
    function viewPublicReviews(){
  const rows=state.publicReviews||[];
  const cards=rows.map(r=>'<article class="public-review-card"><div class="public-review-top"><b>'+esc(r.author||'Клієнт')+'</b><time>'+new Date(r.created_at).toLocaleDateString('uk-UA')+'</time></div><div class="public-review-rating">'+('★'.repeat(r.rating))+'<span>'+('☆'.repeat(5-r.rating))+'</span></div><div class="public-review-specialist">Спеціаліст: <b>'+esc(r.specialist_name||'Спеціаліст')+'</b></div><p>'+esc(r.comment||'Без текстового коментаря')+'</p></article>').join('');
  const pages=state.reviewPages||1;
  return '<section class="public-reviews"><div class="public-reviews-head"><div><span class="eyebrow">ВРАЖЕННЯ КЛІЄНТІВ</span><h2>Відгуки</h2></div><small>'+Number(state.reviewTotal||0)+' відгуків</small></div>'+(cards||'<div class="empty">Відгуків поки немає. Будьте першим, хто поділиться враженнями!</div>')+(pages>1?'<div class="reviews-pagination"><button class="btn g" data-a="reviews-page" data-v="-1" '+(state.reviewPage<=1?'disabled':'')+'>← Назад</button><span>Сторінка '+state.reviewPage+' з '+pages+'</span><button class="btn g" data-a="reviews-page" data-v="1" '+(state.reviewPage>=pages?'disabled':'')+'>Далі →</button></div>':'')+'</section>';
}
async function loadPublicReviews(page=1){
  const result=await api('/reviews?page='+page);
  state.publicReviews=result.reviews||[];state.reviewPage=result.page||1;state.reviewPages=result.pages||1;state.reviewTotal=result.total||0;
}
    return Object.freeze({viewPublicReviews,loadPublicReviews});
  }
  global.MasajReviews=Object.freeze({createReviews});
})(window);
