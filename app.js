(function(){
var KEY="monedita:v1",OPEN=0; /* no hay saldo inicial: el saldo es la suma de los movimientos registrados */
var CATS=["Movilidad","Súper","Delivery","Suscripciones","Recargas","Servicios","Hogar","Salud","Ocio","Otros"];
var INCS=["Sueldo","Devolución","Trabajo adicional","Venta","Otros ingresos"];
var MES=["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
var $=function(i){return document.getElementById(i)};
var nf=new Intl.NumberFormat("es-PY",{maximumFractionDigits:0});
var gs=function(n){return nf.format(n)+" Gs"};
var pad=function(n){return String(n).padStart(2,"0")};
var mk=function(y,m){return y+"-"+pad(m+1)};
function fmt(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())}
function tk(){return fmt(new Date())}
function dparts(s){var p=s.split("-");return new Date(+p[0],+p[1]-1,+p[2])}
function dshort(d){var p=d.split("-");return +p[2]+" "+MES[+p[1]-1].slice(0,3).toLowerCase()}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
function kk(n){var a=Math.abs(n);return a>=1e6?(a/1e6).toFixed(1).replace(".0","")+"M":a>=1000?Math.round(a/1000)+"k":String(a)}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function toast(t){var el=$("toast");el.textContent=t;el.classList.add("on");clearTimeout(toast.t);toast.t=setTimeout(function(){el.classList.remove("on")},2200)}
function sg(n){return (n>0?"+":n<0?"−":"")+gs(Math.abs(n))}
function sgb(n){return (n<0?"−":"")+gs(Math.abs(n))}

/* ---------- datos: validación y migración ---------- */
function cleanData(s){
  if(!s||typeof s!=="object"||!Array.isArray(s.expenses))return null;
  var DRE=/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,MRE=/^\d{4}-(0[1-9]|1[0-2])$/,seen={};
  function amt(n){n=Math.round(Number(n));return isFinite(n)&&n>0&&n<=1e13?n:0}
  function dayOk(d){return typeof d==="string"&&DRE.test(d)&&fmt(dparts(d))===d}
  function row(e,inc,force){
    if(!e||typeof e!=="object")return null;
    var a=amt(e.amount),d=dayOk(e.day)?e.day:null,m=d?d.slice(0,7):(typeof e.month==="string"&&MRE.test(e.month)?e.month:null);
    if(!a||!m)return null;
    var id=typeof e.id==="string"&&/^[a-z0-9]{4,24}$/.test(e.id)?e.id:uid();
    while(seen[id])id=uid();seen[id]=1;
    var nm=String(e.name==null?"":e.name).replace(/[\u0000-\u001f]/g,"").trim().slice(0,40);
    var r={id:id,month:m,day:d,amount:a,name:nm||(inc?"":"Sin nombre")};
    if(inc){r.cat=force||(INCS.indexOf(e.cat)>=0?e.cat:"Otros ingresos");var rc=force?e.cat:e.rcat;if(r.cat==="Devolución"&&CATS.indexOf(rc)>=0)r.rcat=rc}
    else r.cat=CATS.indexOf(e.cat)>=0?e.cat:"Otros";
    return r;
  }
  var o={schema:2,defaultIncome:0,income:{},incomes:[],zero:{},expenses:[],seen:s.seen===true},di=Math.round(Number(s.defaultIncome));
  if(isFinite(di)&&di>0&&di<=1e13)o.defaultIncome=di;
  s.expenses.slice(0,50000).forEach(function(e){
    var rf=!!e&&e.refund===true,r=rf?row(e,true,"Devolución"):row(e,false);   /* migración: devolución antigua → ingreso */
    if(r)(rf?o.incomes:o.expenses).push(r)});
  (Array.isArray(s.incomes)?s.incomes:[]).slice(0,50000).forEach(function(e){var r=row(e,true);if(r)o.incomes.push(r)});
  if(s.income&&typeof s.income==="object")Object.keys(s.income).forEach(function(k){var n=Math.round(Number(s.income[k]));if(MRE.test(k)&&isFinite(n)&&n>=0&&n<=1e13)o.income[k]=n});
  if(s.zero&&typeof s.zero==="object")Object.keys(s.zero).forEach(function(k){if(dayOk(k))o.zero[k]=true});
  return o;
}
function load(){
  try{var r=localStorage.getItem(KEY);if(r){var raw=JSON.parse(r),s=cleanData(raw);if(s){
    var old=raw.schema!==2,okb=true;
    if(old&&localStorage.getItem(KEY+":pre-v2")===null){try{localStorage.setItem(KEY+":pre-v2",r)}catch(e){okb=false}}
    var n0=(raw.expenses||[]).length+(Array.isArray(raw.incomes)?raw.incomes.length:0);
    if(s.expenses.length+s.incomes.length<n0){try{localStorage.setItem(KEY+":raw",r)}catch(e){}}
    if(old&&okb){try{localStorage.setItem(KEY,JSON.stringify(s))}catch(e){}}
    return s}}}catch(e){}
  return cleanData({expenses:[]});
}
var S=load(),view="day",sel=tk(),editId=null,kind="gasto",cat="Otros";
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){toast("No se pudo guardar en este navegador")}}
function refOf(k){return S.income[k]!=null?S.income[k]:S.defaultIncome}   /* sueldo de referencia: solo planificación */

/* ---------- motor único de cálculo ---------- */
function moves(){
  var a=[];
  S.expenses.forEach(function(e){a.push({id:e.id,t:"g",cat:e.cat,amt:e.amount,day:e.day,mon:e.month,date:e.day||e.month+"-01"})});
  S.incomes.forEach(function(e){a.push({id:e.id,t:"i",cat:e.cat,amt:e.amount,day:e.day,mon:e.month,date:e.day||e.month+"-01"})});
  return a;
}
function bk(m){return m.t==="g"?"g":m.cat==="Sueldo"?"s":m.cat==="Devolución"?"d":"o"}
function sm(f){var r={s:0,o:0,d:0,g:0};moves().forEach(function(m){if(f(m))r[bk(m)]+=m.amt});r.ing=r.s+r.o+r.d;r.net=r.ing-r.g;return r}
function bal(upTo){return OPEN+sm(function(m){return m.date<=upTo}).net}
var per={
  day:function(d){return sm(function(m){return m.day===d})},
  month:function(k){return sm(function(m){return m.mon===k})},
  year:function(y){return sm(function(m){return m.mon.slice(0,4)===String(y)})}
};
function dayMap(k){var g={},i={};moves().forEach(function(m){if(m.mon!==k||!m.day)return;if(m.t==="g")g[m.day]=(g[m.day]||0)+m.amt;else i[m.day]=1});return{g:g,i:i}}
function flagI(a){return a.map(function(e){var o={};for(var p in e)o[p]=e[p];o.isInc=true;return o})}
function byDayDesc(a){return a.slice().reverse().sort(function(x,y){return (y.day||"").localeCompare(x.day||"")})}
function heat(v,mx){return "background:rgba(var(--heat),"+(.14+.5*Math.max(0,v)/mx).toFixed(2)+")"}
function land(y,m){var t=tk();return t.slice(0,7)===mk(y,m)?t:mk(y,m)+"-01"}
function srow(l,v,c){return '<div class="sr'+(c?" "+c:"")+'"><span>'+l+'</span><b>'+v+'</b></div>'}
function sumHtml(r,b,lbl){return srow("Ingresos reales",gs(r.ing))+srow("Sueldos cobrados",gs(r.s),"sub")+srow("Otros ingresos",gs(r.o),"sub")+srow("Devoluciones",gs(r.d),"sub")+srow("Gastos",gs(r.g))+srow("Movimiento neto",sg(r.net),r.net>0?"pos":(r.net<0?"neg":""))+srow(lbl,sgb(b),"bal"+(b<0?" neg":""))}
function items(l,showDay){return l.map(function(e){var inc=e.isInc;
  return '<button class="item" data-id="'+esc(e.id)+'"><span class="nm"><b>'+esc(inc?(e.name||e.cat):e.name)+'</b><small>'+(showDay&&e.day?dshort(e.day)+", ":"")+esc(e.cat)+'</small></span><span class="am'+(inc?" ok":"")+'">'+(inc?"+":"")+gs(e.amount)+'</span></button>'}).join("")}

/* ---------- vistas ---------- */
function render(){
  ["day","month","year"].forEach(function(v){$("v-"+v).hidden=v!==view;$("t-"+v).setAttribute("aria-selected",v===view)});
  var t=tk(),same=view==="day"?sel===t:(view==="month"?sel.slice(0,7)===t.slice(0,7):sel.slice(0,4)===t.slice(0,4));
  $("goToday").hidden=same;
  var d=dparts(sel);
  if(view==="day"){
    $("navT").textContent=sel===t?"Hoy":cap(d.toLocaleDateString("es-PY",{weekday:"long"}));
    $("navS").textContent=d.toLocaleDateString("es-PY",{day:"numeric",month:"long",year:d.getFullYear()===new Date().getFullYear()?undefined:"numeric"});
    renderDay();
  }else if(view==="month"){
    $("navT").textContent=MES[d.getMonth()]+" "+d.getFullYear();$("navS").textContent="";renderMonth();
  }else{
    $("navT").textContent=d.getFullYear();$("navS").textContent="Todo el año";renderYear();
  }
}
function renderDay(){
  var le=S.expenses.filter(function(e){return e.day===sel}),li=flagI(S.incomes.filter(function(e){return e.day===sel})),z=S.zero[sel],isT=sel===tk(),n=le.length+li.length,r=per.day(sel);
  $("dAmt").textContent=gs(r.g);
  $("dNote").textContent=n?n+(n===1?" movimiento":" movimientos"):(z?"Marcaste este día sin gastos":(isT?"Todavía no anotaste nada hoy":"No anotaste nada este día"));
  var zb=$("zero");zb.hidden=!!le.length;zb.textContent=z?"Quitar marca":"No gasté nada";
  $("dSum").innerHTML=sumHtml(r,bal(sel),isT?"Saldo acumulado a hoy":"Saldo acumulado a este día");
  $("lTitle").textContent=isT?"Lo de hoy":"Movimientos del día";
  $("list").innerHTML=n?items(le.concat(li),false):'<div class="empty">Anotá tu primer movimiento arriba.</div>';
}
function renderMonth(){
  var y=+sel.slice(0,4),m=+sel.slice(5,7)-1,k=mk(y,m),r=per.month(k),b=bal(k+"-99"),ref=refOf(k),t=tk();
  var B=$("mBal");B.textContent=sgb(b);B.classList.toggle("neg",b<0);
  $("mNet").textContent="Movimiento neto del mes: "+sg(r.net);
  $("mMeter").style.width=Math.max(0,Math.min(100,ref>0?r.g/ref*100:0))+"%";
  $("mPct").textContent=ref>0?"Gastaste el "+Math.round(r.g/ref*100)+"% de tu sueldo de referencia ("+gs(ref)+")":"Podés cargar tu sueldo de referencia para comparar tus gastos (opcional)";
  $("mSum").innerHTML=sumHtml(r,b,"Saldo al cierre del mes");
  var n=new Date(y,m+1,0).getDate(),off=(new Date(y,m,1).getDay()+6)%7,dm=dayMap(k),mx=1,miss=0,h="";
  Object.keys(dm.g).forEach(function(d){mx=Math.max(mx,dm.g[d])});
  ["L","M","X","J","V","S","D"].forEach(function(w){h+='<div class="wd">'+w+'</div>'});
  for(var i=0;i<off;i++)h+='<div></div>';
  for(var d=1;d<=n;d++){
    var id=k+"-"+pad(d),has=dm.g[id]!==undefined,z=S.zero[id],c="cd";
    if(id>t)c+=" fut";else if(!has&&!z&&!dm.i[id]&&id<t){c+=" miss";miss++}
    if(id===t)c+=" today";if(id===sel)c+=" sel";
    h+='<button class="'+c+'" data-d="'+id+'" style="'+(has?heat(dm.g[id],mx):"")+'" aria-label="'+d+' de '+MES[m]+(has?": gastos "+gs(dm.g[id]):"")+'"><span>'+d+'</span><small>'+(has?kk(dm.g[id]):(z?"0":(dm.i[id]?"+":"")))+'</small></button>';
  }
  $("mCal").innerHTML=h;
  $("mCalNote").textContent=(miss?"Los días punteados todavía no tienen nada anotado. ":"")+"Tocá un día para abrirlo.";
  var by={};moves().forEach(function(x){if(x.mon===k&&x.t==="g")by[x.cat]=(by[x.cat]||0)+x.amt});
  var rows=Object.keys(by).sort(function(a,b){return by[b]-by[a]});
  $("cats").innerHTML=rows.length?rows.map(function(c){var v=by[c],p=r.g?v/r.g*100:0;
    return '<div class="crow"><div class="row"><b>'+esc(c)+'</b><span>'+gs(v)+'</span></div><div class="cb"><i style="width:'+Math.min(100,p)+'%"></i></div><small>'+Math.round(p)+'% de tus gastos</small></div>'}).join("")
    :'<div class="empty">Cuando anotes gastos, acá ves en qué categoría se va tu plata.</div>';
  var il=S.incomes.filter(function(e){return e.month===k});
  $("incCard").hidden=!il.length;$("incList").innerHTML=items(flagI(byDayDesc(il)),true);
  var sd=S.expenses.filter(function(e){return e.month===k&&!e.day}).concat(flagI(S.incomes.filter(function(e){return e.month===k&&!e.day})));
  $("sinDia").hidden=!sd.length;$("sinList").innerHTML=items(sd,false);
}
function renderYear(){
  var y=+sel.slice(0,4),t=tk(),mx=1,data=[];
  for(var m=0;m<12;m++){var k=mk(y,m),dm=dayMap(k);Object.keys(dm.g).forEach(function(d){mx=Math.max(mx,dm.g[d])});data.push({m:m,k:k,dm:dm,g:per.month(k).g})}
  $("ySum").innerHTML=sumHtml(per.year(y),bal(y+"-12-99"),"Saldo al cierre del año");
  $("ys").innerHTML=data.map(function(o){
    var n=new Date(y,o.m+1,0).getDate(),off=(new Date(y,o.m,1).getDay()+6)%7,c="";
    for(var i=0;i<off;i++)c+='<div></div>';
    for(var d=1;d<=n;d++){var id=o.k+"-"+pad(d),has=o.dm.g[id]!==undefined;
      c+='<button class="mc'+(id===t?" today":"")+'" data-d="'+id+'" style="'+(has?heat(o.dm.g[id],mx):"")+'" aria-label="'+d+' de '+MES[o.m]+(has?": gastos "+gs(o.dm.g[id]):"")+'"></button>'}
    return '<div class="ym"><button class="yh" data-m="'+o.m+'"><b>'+MES[o.m]+'</b><span>'+(o.g?gs(o.g):"")+'</span></button><div class="mini">'+c+'</div></div>'}).join("");
}

/* ---------- navegación ---------- */
function nav(dir){
  var d=dparts(sel);
  if(view==="day"){d.setDate(d.getDate()+dir);sel=fmt(d)}
  else if(view==="month"){var n=new Date(d.getFullYear(),d.getMonth()+dir,1);sel=land(n.getFullYear(),n.getMonth())}
  else sel=land(d.getFullYear()+dir,d.getMonth());
  render();
}
$("prev").onclick=function(){nav(-1)};$("next").onclick=function(){nav(1)};
$("goToday").onclick=function(){sel=tk();render()};
function setView(v){view=v;render();window.scrollTo({top:0})}
document.querySelector(".tabs").onclick=function(e){var b=e.target.closest("[data-v]");if(b)setView(b.dataset.v)};
$("mCal").onclick=function(e){var b=e.target.closest("[data-d]");if(b){sel=b.dataset.d;setView("day")}};
$("ys").onclick=function(e){
  var d=e.target.closest("[data-d]");if(d){sel=d.dataset.d;return setView("day")}
  var m=e.target.closest("[data-m]");if(m){sel=land(+sel.slice(0,4),+m.dataset.m);setView("month")}
};

/* ---------- formulario ---------- */
function chips(){var L=kind==="ing"?INCS:CATS;$("chips").innerHTML=L.map(function(c){return '<button type="button" class="chip" aria-pressed="'+(c===cat)+'" data-c="'+c+'">'+c+'</button>'}).join("")}
function sync(){
  Array.prototype.forEach.call($("fKind").children,function(b){b.setAttribute("aria-pressed",b.dataset.k===kind)});
  var g=kind==="ing",ed=!!editId;
  $("name").placeholder=g?"Descripción (opcional)":"Nombre del gasto";
  $("save").textContent=ed?"Guardar cambios":(g?"Anotar ingreso":"Anotar");
  $("del").hidden=!ed;$("cancel").hidden=!ed;$("fDate").hidden=!ed;
  chips();
}
function resetForm(){editId=null;kind="gasto";cat="Otros";$("name").value="";$("amt").value="";$("date").value="";sync()}
$("fKind").onclick=function(e){var b=e.target.closest("[data-k]");if(!b)return;kind=b.dataset.k;if((kind==="ing"?INCS:CATS).indexOf(cat)<0)cat=kind==="ing"?"Otros ingresos":"Otros";sync()};
$("chips").onclick=function(e){var b=e.target.closest("[data-c]");if(b){cat=b.dataset.c;chips()}};
$("amt").oninput=function(){var n=Math.min(parseInt(this.value.replace(/\D/g,""),10)||0,1e13);this.value=n?nf.format(n):""};
$("name").onkeydown=function(e){if(e.key==="Enter"){e.preventDefault();$("amt").focus()}};
$("amt").onkeydown=function(e){if(e.key==="Enter"){e.preventDefault();$("save").click()}};
function find(id){var x=S.expenses.filter(function(i){return i.id===id})[0];if(x)return{x:x,inc:false};x=S.incomes.filter(function(i){return i.id===id})[0];return x?{x:x,inc:true}:null}
function startEdit(id){
  var f=find(id);if(!f)return;
  if(view!=="day")setView("day");
  editId=id;kind=f.inc?"ing":"gasto";cat=f.x.cat||(f.inc?"Otros ingresos":"Otros");
  $("name").value=f.x.name||"";$("amt").value=nf.format(f.x.amount);$("date").value=f.x.day||sel;
  sync();$("form").scrollIntoView({behavior:"smooth",block:"center"});setTimeout(function(){$("name").focus()},250);
}
$("list").onclick=function(e){var b=e.target.closest("[data-id]");if(b)startEdit(b.dataset.id)};
$("sinList").onclick=$("list").onclick;$("incList").onclick=$("list").onclick;
$("cancel").onclick=resetForm;
$("save").onclick=function(){
  var nm=$("name").value.trim().slice(0,40),n=parseInt($("amt").value.replace(/\D/g,""),10)||0,gi=kind==="ing";
  if(!gi&&!nm){$("name").focus();toast("Escribí un nombre");return}
  if(!n){$("amt").focus();toast("Escribí el monto");return}
  var dv=editId?($("date").value||sel):sel,mo=dv.slice(0,7),f=editId?find(editId):null;
  if(f&&f.inc===gi){                       /* se modifica el registro original */
    f.x.name=nm;f.x.amount=n;f.x.cat=cat;f.x.day=dv;f.x.month=mo;
  }else{
    var id=editId||uid();
    if(f){S.expenses=S.expenses.filter(function(x){return x.id!==editId});S.incomes=S.incomes.filter(function(x){return x.id!==editId})}
    if(gi)S.incomes.push({id:id,month:mo,day:dv,name:nm,amount:n,cat:cat});
    else S.expenses.push({id:id,month:mo,day:dv,name:nm,cat:cat,amount:n});
  }
  if(!gi)delete S.zero[dv];
  sel=dv;toast(editId?"Cambios guardados":(gi?"Ingreso anotado":"Gasto anotado"));
  save();resetForm();render();$("name").focus();
};
$("del").onclick=function(){S.expenses=S.expenses.filter(function(x){return x.id!==editId});S.incomes=S.incomes.filter(function(x){return x.id!==editId});save();resetForm();render();toast("Eliminado")};
$("zero").onclick=function(){if(S.zero[sel])delete S.zero[sel];else S.zero[sel]=true;save();render()};

/* ---------- sueldo de referencia ---------- */
var incDlg=$("incDlg");
$("incBtn").onclick=function(){
  var m=+sel.slice(5,7)-1,k=sel.slice(0,7);
  $("incT").textContent="Sueldo de referencia de "+MES[m].toLowerCase();
  var v=refOf(k);$("incAmt").value=v?nf.format(v):"";incDlg.showModal();setTimeout(function(){$("incAmt").focus()},30);
};
$("incAmt").oninput=$("amt").oninput;
$("incAmt").onkeydown=function(e){if(e.key==="Enter"){e.preventDefault();$("incOk").click()}};
$("incNo").onclick=function(){incDlg.close()};
incDlg.addEventListener("click",function(e){if(e.target===incDlg)incDlg.close()});
$("incOk").onclick=function(){
  var n=parseInt($("incAmt").value.replace(/\D/g,""),10)||0,k=sel.slice(0,7);
  S.income[k]=n;if(k>=tk().slice(0,7))S.defaultIncome=n;
  save();incDlg.close();render();toast("Sueldo de referencia actualizado");
};

/* ---------- copia de seguridad ---------- */
$("exp").onclick=function(){
  var a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify(Object.assign({app:"monedita",version:2,exportedAt:new Date().toISOString()},S),null,1)],{type:"application/json"}));
  a.download="monedita-copia-"+tk().slice(0,7)+".json";a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href)},1000);toast("Copia guardada");
};
$("imp").onclick=function(){$("file").click()};
$("file").onchange=function(){
  var f=this.files[0];this.value="";if(!f)return;
  if(f.size>5242880){toast("El archivo es demasiado grande");return}
  var r=new FileReader();
  r.onload=function(){
    var s=null;try{s=cleanData(JSON.parse(r.result))}catch(e){}
    if(!s){toast("Ese archivo no es una copia válida de Monedita");return}
    var a=S.expenses.length+S.incomes.length,b=s.expenses.length+s.incomes.length;
    if(!confirm("Vas a reemplazar tus "+a+" movimientos por "+b+" del archivo. Esto no se puede deshacer. ¿Continuar?"))return;
    s.seen=true;S=s;save();resetForm();render();toast("Copia cargada")};
  r.readAsText(f);
};

/* ---------- privacidad ---------- */
var pd=$("privDlg");
$("priv").onclick=function(){pd.showModal()};
$("privOk").onclick=function(){S.seen=true;save();pd.close()};
pd.addEventListener("click",function(e){if(e.target===pd)pd.close()});
$("wipe").onclick=function(){if(confirm("Se borrarán TODOS tus gastos, ingresos y ajustes de este dispositivo. No se puede deshacer. ¿Seguro?")){S=cleanData({expenses:[]});S.seen=true;save();resetForm();pd.close();render();toast("Datos borrados")}};

/* ---------- instalación ---------- */
var dip=null,ios=/iphone|ipad|ipod/i.test(navigator.userAgent),standalone=(window.matchMedia&&matchMedia("(display-mode: standalone)").matches)||navigator.standalone;
window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();dip=e;$("install").hidden=false});
window.addEventListener("appinstalled",function(){dip=null;$("install").hidden=true});
if(ios&&!standalone)$("install").hidden=false;
$("install").onclick=function(){if(dip){dip.prompt();dip=null;$("install").hidden=true}else toast("En iPhone: Compartir y “Agregar a inicio”")};

resetForm();render();
if(navigator.storage&&navigator.storage.persist){navigator.storage.persist().catch(function(){})}
document.addEventListener("visibilitychange",function(){if(!document.hidden&&view==="day"&&!editId){var t=tk();if(sel!==t&&sel===fmt(new Date(Date.now()-864e5))){sel=t;render()}}});
if("serviceWorker" in navigator&&location.protocol.indexOf("http")===0){navigator.serviceWorker.register("sw.js").catch(function(){})}
})();
