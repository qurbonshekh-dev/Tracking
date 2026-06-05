// app.js — админка, подключённая к реальному API
const CITIES = {'Душанбе':'#4f8cff','Худжанд':'#34d399','Бохтар':'#fbbf24','Куляб':'#a78bfa'};
const TYPES = {'Флаер':'#fbbf24','Постер':'#f472b6','Подголовник':'#4f8cff','Наклейка':'#34d399','Стела':'#fb923c','Баннер':'#f87171','QR-стенд':'#a78bfa','Приложение':'#94a3b8','Визитка':'#c084fc'};

let BASE = '';
let LINKS = [];

const $ = s => document.querySelector(s);
const el = (t, p = {}) => Object.assign(document.createElement(t), p);
const esc = s => (s || '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function toast(m){const t=$('#toast');$('#toastTxt').textContent=m;t.classList.add('show');clearTimeout(toast._t);toast._t=setTimeout(()=>t.classList.remove('show'),2200);}
const short = l => BASE + 'r/' + l.slug;

// --- API helper (с поддержкой токена, если сервер его требует) ---
function token(){ return localStorage.getItem('jura_admin_token') || ''; }
async function api(path, opts = {}){
  const headers = {'Content-Type':'application/json'};
  if(token()) headers['x-admin-token'] = token();
  let res = await fetch('/api' + path, {headers, ...opts});
  if(res.status === 401){
    const t = prompt('Сервер защищён. Введите ADMIN_TOKEN:');
    if(t){ localStorage.setItem('jura_admin_token', t); return api(path, opts); }
    throw new Error('Нужен токен доступа');
  }
  if(!res.ok){ const e = await res.json().catch(()=>({})); throw new Error(e.error || 'Ошибка запроса'); }
  return res.status === 204 ? null : res.json();
}

// --- load + render ---
async function load(){
  try{
    const search = $('#search').value.trim();
    const r = await api('/links' + (search ? '?search=' + encodeURIComponent(search) : ''));
    BASE = r.base_url.replace(/\/$/,'') + '/';
    LINKS = r.data;
    $('#baseUrl').textContent = BASE + 'r/';
    renderMetrics(); render();
  }catch(e){ toast(e.message); }
}

function renderMetrics(){
  const total = LINKS.reduce((a,l)=>a+(l.clicks_total||0),0);
  const cities = new Set(LINKS.map(l=>l.city).filter(Boolean)).size;
  const avg = Math.round(total/30);
  const m=[
    {ic:'🔗',label:'Всего ссылок',val:LINKS.length},
    {ic:'📈',label:'Переходов всего',val:total.toLocaleString('ru')},
    {ic:'📍',label:'Городов',val:cities},
    {ic:'⚡',label:'~ в день (30д)',val:avg.toLocaleString('ru')},
  ];
  $('#metrics').innerHTML='';
  m.forEach(x=>{const c=el('div',{className:'metric'});
    c.innerHTML=`<div class="ic">${x.ic}</div><div class="label">${x.label}</div><div class="val">${x.val}</div>`;
    $('#metrics').appendChild(c);});
}

function render(){
  const tb=$('#rows'); tb.innerHTML='';
  if(!LINKS.length){tb.innerHTML='<tr><td colspan="8" class="empty">Пока нет ссылок. Нажмите «Создать ссылку».</td></tr>';return;}
  LINKS.forEach((l,idx)=>{
    const tr=el('tr'); tr.style.animationDelay=(idx*30)+'ms';

    const tdL=el('td'); const cell=el('div',{className:'link-cell'});
    cell.append(el('div',{className:'u',textContent:'/r/'+l.slug,title:short(l)}));
    const cp=el('button',{className:'iconbtn',title:'Копировать'});
    cp.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
    cp.onclick=()=>{navigator.clipboard?.writeText(short(l));cp.classList.add('ok');cp.innerHTML='✓';toast('Ссылка скопирована');setTimeout(()=>{cp.classList.remove('ok');cp.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';},1200);};
    cell.append(cp); tdL.appendChild(cell); tr.appendChild(tdL);

    tr.appendChild(tdInput(l,'name','Название'));
    tr.appendChild(tdInput(l,'description','Описание',true));
    tr.appendChild(tdPill(l,'city',CITIES));
    tr.appendChild(tdPill(l,'material_type',TYPES));

    const tdQ=el('td'); const thumb=el('div',{className:'qr-thumb',title:'Открыть QR'});
    thumb.appendChild(el('img',{src:`/api/links/${l.id}/qr.svg`,alt:'QR'}));
    thumb.onclick=()=>openQR(l); tdQ.appendChild(thumb); tr.appendChild(tdQ);

    const tdC=el('td'); tdC.appendChild(el('span',{className:'clicks-cell',innerHTML:`<span class="n">${(l.clicks_total||0).toLocaleString('ru')}</span>`}));
    tr.appendChild(tdC);

    const tdA=el('td'); const acts=el('div',{className:'row-actions'});
    const st=el('button',{className:'iconbtn stat',title:'Аналитика'});
    st.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="6"/><rect x="12" y="7" width="3" height="10"/><rect x="17" y="13" width="3" height="4"/></svg>';
    st.onclick=()=>openStats(l);
    const dl=el('button',{className:'iconbtn del',title:'Удалить'});
    dl.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>';
    dl.onclick=async()=>{if(!confirm('Удалить «'+(l.name||l.slug)+'»?'))return;
      try{await api('/links/'+l.id,{method:'DELETE'});toast('Ссылка удалена');load();}catch(e){toast(e.message);}};
    acts.append(st,dl); tdA.appendChild(acts); tr.appendChild(tdA);
    tb.appendChild(tr);
  });
}
function tdInput(l,key,ph,muted){
  const td=el('td'); const i=el('input',{className:'inp'+(muted?' muted':''),value:l[key]||'',placeholder:ph});
  i.onchange=()=>save(l,{[key]:i.value}); td.appendChild(i); return td;
}
function tdPill(l,key,map){
  const td=el('td'); const val=l[key]; const color=map[val]||'#94a3b8';
  const pill=el('div',{className:'pill'}); pill.style.background=color+'1f'; pill.style.color=color; pill.style.borderColor=color+'40';
  const dot=el('span',{className:'dotc'}); dot.style.background=color;
  pill.append(dot,el('span',{textContent:val||'—'}));
  const sel=el('select'); const opts=['',...Object.keys(map)];
  opts.forEach(o=>sel.appendChild(el('option',{value:o,textContent:o||'—',selected:o===val})));
  sel.onchange=()=>save(l,{[key]:sel.value}); pill.appendChild(sel);
  td.appendChild(pill); return td;
}
async function save(l,patch){
  try{ const upd=await api('/links/'+l.id,{method:'PATCH',body:JSON.stringify(patch)}); Object.assign(l,upd); toast('Сохранено'); render(); }
  catch(e){ toast(e.message); load(); }
}

// --- create ---
function fill(id,map){const s=$(id);s.innerHTML='';Object.keys(map).forEach(o=>s.appendChild(el('option',{value:o,textContent:o})));}
$('#addBtn').onclick=()=>{['f_url','f_slug','f_name','f_desc'].forEach(k=>$('#'+k).value='');$('#createOverlay').classList.add('show');};
$('#createSubmit').onclick=async()=>{
  try{
    const link=await api('/links',{method:'POST',body:JSON.stringify({
      url:$('#f_url').value.trim(), slug:$('#f_slug').value.trim(),
      name:$('#f_name').value.trim(), description:$('#f_desc').value.trim(),
      city:$('#f_city').value, material_type:$('#f_type').value,
    })});
    $('#createOverlay').classList.remove('show');
    toast('Ссылка создана — QR сгенерирован');
    await load(); openQR(link);
  }catch(e){ toast(e.message); }
};

// --- QR (вектор с сервера) ---
let CUR=null;
function openQR(l){CUR=l;$('#qr_title').textContent=l.name||l.slug;$('#qr_url').textContent=short(l);
  $('#qr_big').innerHTML=`<img src="/api/links/${l.id}/qr.svg" alt="QR" />`;
  $('#qr_svg').href=`/api/links/${l.id}/qr.svg?download=1`;
  $('#qr_png').href=`/api/links/${l.id}/qr.png?download=1`;
  $('#qrOverlay').classList.add('show');}

// --- stats ---
let SLINK=null;
function openStats(l){SLINK=l;$('#st_name').textContent='Аналитика: '+(l.name||l.slug);$('#st_url').textContent=short(l);
  const to=new Date(),from=new Date();from.setDate(from.getDate()-30);
  $('#st_from').value=from.toISOString().slice(0,10);$('#st_to').value=to.toISOString().slice(0,10);
  $('#statsOverlay').classList.add('show'); drawStats();}
$('#st_apply').onclick=drawStats;

function eachDay(from,to){ const out=[]; const d=new Date(from); const end=new Date(to);
  while(d<=end){ out.push(d.toISOString().slice(0,10)); d.setDate(d.getDate()+1);} return out; }

async function drawStats(){
  const from=$('#st_from').value, to=$('#st_to').value;
  let s; try{ s=await api(`/stats/${SLINK.slug}?from=${from}&to=${to}`);}catch(e){toast(e.message);return;}
  $('#st_total').textContent=s.total.toLocaleString('ru');
  $('#st_avg').textContent=s.avg_per_day;
  $('#st_days').textContent=s.period.days;

  const chart=$('#st_chart'); chart.innerHTML='';
  const bw=$('#st_breakdowns'); bw.innerHTML='';

  if(s.total===0){
    chart.style.display='block';
    chart.innerHTML='<div style="height:100%;display:grid;place-items:center;color:var(--faint);text-align:center;font-size:13.5px;line-height:1.6">Переходов пока нет.<br>Они появятся здесь, как только по ссылке или QR начнут переходить.</div>';
    bw.innerHTML='<div class="bd" style="grid-column:1/-1;color:var(--faint);text-align:center">Разбивка по устройствам и источникам появится после первых переходов</div>';
    return;
  }
  chart.style.display='flex';
  // заполняем все дни периода (включая нулевые), чтобы ось была сплошной
  const map={}; s.series.forEach(d=>map[d.day]=d.count);
  const days=eachDay(from,to); const mx=Math.max(1,...days.map(d=>map[d]||0));
  days.forEach(day=>{
    const v=map[day]||0; const dd=day.slice(8,10)+'.'+day.slice(5,7);
    const bar=el('div',{className:'bar'});
    bar.append(el('div',{className:'n',textContent:v}),
      Object.assign(el('div',{className:'b',title:v+' переходов'}),{style:'height:0%'}),
      el('div',{className:'d',textContent:dd}));
    chart.appendChild(bar);
    requestAnimationFrame(()=>{bar.querySelector('.b').style.height=(v/mx*100)+'%';});
  });

  const titles={device:'Устройства',os:'ОС',browser:'Браузеры',referer:'Источники'};
  Object.keys(titles).forEach(k=>{
    const rows=(s.breakdown[k]||[]); const box=el('div',{className:'bd'});
    box.appendChild(el('h4',{textContent:titles[k]}));
    if(!rows.length){ box.appendChild(el('div',{className:'bd-row',innerHTML:'<span style="color:var(--faint)">нет данных</span>'})); }
    const mxv=Math.max(1,...rows.map(r=>r.count));
    rows.forEach(r=>{ const row=el('div',{className:'bd-row'});
      row.innerHTML=`<span style="min-width:80px">${esc(r.label)}</span><span class="bar-bg"><i style="width:${r.count/mxv*100}%"></i></span><span class="c">${r.count}</span>`;
      box.appendChild(row);});
    bw.appendChild(box);
  });
}

// --- init ---
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).classList.remove('show'));
document.querySelectorAll('.overlay').forEach(o=>o.onclick=e=>{if(e.target===o)o.classList.remove('show');});
$('#search').addEventListener('input',()=>{clearTimeout(load._t);load._t=setTimeout(load,250);});
fill('#f_city',CITIES); fill('#f_type',TYPES);
load();
