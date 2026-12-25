'use strict';
const $ = id => document.getElementById(id);
const LABELS = {fio:'ФИО',reg:'Регион',hours:'Часы',workshop:'Мастерская',level:'Уровень',squad:'Отряд',date:'Дата',main:'Основной текст'};
const ALIASES = {fio:/фио|фамилия|имя|name/i,reg:/регион|город|область/i,workshop:/мастерск|студи|цех|лаборатор/i,level:/уровень|квалификац|разряд|класс/i,squad:/отряд|команда|группа|смена|дружина/i,main:/благодарност|текст/i};
const clone = value => JSON.parse(JSON.stringify(value));
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const finite = (v,min,max,fallback) => Number.isFinite(Number(v)) ? clamp(Number(v),min,max) : fallback;
const SYSTEM_FONTS = ['Roboto Serif','Arial','Cambria','Georgia','Times New Roman','Verdana'];
let dirty=false, selected='fio', person=0, headers=[], rows=[], workbook=null, background=null, boxes=[], drag=null, pipette=false, cancelled=false, customFace=null, googleRequest=0;
function defaults(){
 const field=(source,text,y,size,visible=true)=>({source,text,x:120,y,width:1000,size,font:'Roboto Serif',ownFont:false,bold:false,italic:false,align:'center',visible,wrapRegion:false});
 return {version:1,name:'Мой сертификат',width:1240,height:1754,background:null,backgroundName:'Встроенный пример оформления',design:'sample',font:'Roboto Serif',fontData:null,fontName:'',color:'#244c43',paper:'auto',fields:{
 fio:field('ФИО','',660,50),reg:field('Регион','',765,25,false),hours:field(null,'',1110,25,false),workshop:field('Мастерская','',1000,30,false),level:field('Уровень','',1100,28,false),squad:field('Отряд','',1370,23,false),date:field(null,'',1440,24),main:field(null,'за участие в образовательной программе\nи стремление к новым открытиям',870,32)}};
}

let state=defaults();
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
function changed(){dirty=true;}
function errorMessage(e){return e instanceof Error ? e.message : String(e);}
function safeAction(fn){return async event=>{try{await fn(event);}catch(e){status(errorMessage(e),true);}};}
function option(text,value){const o=document.createElement('option');o.textContent=text;o.value=value;return o;}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function filename(name){return (name||'Сертификаты').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100);}
function fileData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Не удалось прочитать файл.'));r.readAsDataURL(file);});}
async function imageFrom(data){if(!/^data:image\/(png|jpeg|bmp|x-ms-bmp);base64,/i.test(data))throw new Error('Нужен фон PNG, JPG или BMP.');const img=new Image();img.src=data;await img.decode();if(img.width>10000||img.height>10000||img.width*img.height>40000000)throw new Error('Фон слишком большой. Используйте изображение до 40 мегапикселей и 10 000 px по стороне.');return img;}
function fit(){const c=$('preview'),stage=$('stage');const z=$('zoom').value;const style=getComputedStyle(stage),padX=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight),padY=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);const scale=z==='fit'?Math.min((stage.clientWidth-padX-2)/state.width,(stage.clientHeight-padY-2)/state.height,1):Number(z);c.style.width=Math.max(1,state.width*scale)+'px';c.style.height=Math.max(1,state.height*scale)+'px';}
function drawBackground(ctx){
 const w=state.width,h=state.height;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);
 if(background){ctx.drawImage(background,0,0,w,h);return;}
 if(state.design!=='sample')return;
 ctx.save();ctx.scale(w/1240,h/1754);ctx.fillStyle='#fbfaf5';ctx.fillRect(0,0,1240,1754);
 ctx.strokeStyle='#bba477';ctx.lineWidth=2;ctx.strokeRect(55,55,1130,1644);ctx.strokeStyle='#e0d8c5';ctx.strokeRect(68,68,1104,1618);
 ctx.fillStyle='#244c43';ctx.fillRect(110,120,65,5);ctx.fillRect(1065,120,65,5);
 ctx.textAlign='center';ctx.fillStyle='#7b866a';ctx.font='19px Arial';ctx.fillText('ЗНАНИЯ  /  РАЗВИТИЕ  /  ДОСТИЖЕНИЯ',620,230);
 ctx.fillStyle='#244c43';ctx.font='90px "Roboto Serif", Georgia';ctx.fillText('Сертификат',620,425);
 ctx.font='23px Arial';ctx.fillStyle='#7a846e';ctx.fillText('Н А Г Р А Ж Д А Е Т С Я',620,540);
 ctx.strokeStyle='#c3af86';ctx.beginPath();ctx.moveTo(470,1220);ctx.lineTo(770,1220);ctx.stroke();
 ctx.font='20px Arial';ctx.fillStyle='#87907a';ctx.fillText('Каждое достижение — начало нового пути',620,1290);
 ctx.beginPath();ctx.arc(620,1510,48,0,Math.PI*2);ctx.stroke();ctx.font='34px Georgia';ctx.fillStyle='#a89161';ctx.fillText('✦',620,1523);ctx.restore();
}
function textFor(field,index,preview=false){
 let value='';
 if(field.source===null)value=field.text;
 else{const col=headers.indexOf(field.source);if(col>=0&&rows[index])value=rows[index][col]||'';else if(preview&&!rows.length)value=field.source===state.fields.fio.source?'Имя Фамилия':'';}
 if(field===state.fields.reg){value=String(value).trim();return value?(value.startsWith('(')&&value.endsWith(')')?value:'('+value+')'):'';}
 return value;
}
function wrap(ctx,text,width){const result=[];for(const paragraph of String(text).replace(/\r/g,'').split('\n')){let line='';for(const word of paragraph.split(/\s+/)){if(!word)continue;const candidate=line?line+' '+word:word;if(ctx.measureText(candidate).width<=width){line=candidate;continue;}if(line){result.push(line);line='';}if(ctx.measureText(word).width<=width){line=word;continue;}for(const char of Array.from(word)){if(line&&ctx.measureText(line+char).width>width){result.push(line);line='';}line+=char;}}result.push(line);}return result;}
function paint(canvas,index,preview=false,cliche=false){
 if(canvas.width!==state.width)canvas.width=state.width;if(canvas.height!==state.height)canvas.height=state.height;
 const ctx=canvas.getContext('2d');if(cliche)ctx.clearRect(0,0,canvas.width,canvas.height);else drawBackground(ctx);const bounds=[];ctx.fillStyle=state.color;ctx.textBaseline='top';
 for(const [id,f] of Object.entries(state.fields)){
  if(!f.visible)continue;const text=textFor(f,index,preview);ctx.font=(f.italic?'italic ':'')+(f.bold?'bold ':'')+f.size+'px "'+(f.ownFont?f.font:state.font)+'", Arial';ctx.textAlign=f.align;
  const lines=wrap(ctx,text,f.width),height=Math.max(f.size*1.25,lines.length*f.size*1.25);
  const tx=f.align==='center'?f.x+f.width/2:f.align==='right'?f.x+f.width:f.x;
  lines.forEach((line,i)=>ctx.fillText(line,tx,f.y+i*f.size*1.25));
  bounds.push({id,x:f.x,y:f.y,width:f.width,height,text,overflow:!!text&&(f.y+height>state.height||f.x+f.width>state.width)});
 }
 if(preview){boxes=bounds;const b=bounds.find(b=>b.id===selected);if(b){ctx.save();ctx.strokeStyle='#6e9f87';ctx.lineWidth=Math.max(2,state.width/700);ctx.setLineDash([12,8]);ctx.strokeRect(b.x-4,b.y-4,b.width+8,b.height+8);ctx.restore();}}
 return bounds;
}
function render(){paint($('preview'),person,true);fit();$('pageSize').textContent=state.width+' × '+state.height+' px';}
function refreshFields(){const container=$('fields');container.replaceChildren();for(const [id,label] of Object.entries(LABELS)){const b=document.createElement('button');b.textContent=label;b.className=(id===selected?'active ':'')+(!state.fields[id].visible?'off':'');b.onclick=()=>{selected=id;refreshFields();refreshEditor();render();};container.append(b);}}
function refreshEditor(){const f=state.fields[selected];$('fieldTitle').textContent=LABELS[selected];$('visible').checked=f.visible;$('source').replaceChildren(option('Общий для всех',''));headers.forEach((h,i)=>$('source').append(option(XLSX.utils.encode_col(i)+' — '+h,h)));if(f.source!==null&&!headers.includes(f.source))$('source').append(option(f.source+' · нет в таблице',f.source));$('source').value=f.source??'';$('textLabel').hidden=f.source!==null;$('text').value=f.text;for(const key of ['size','x','y','width','align'])$(key).value=f[key];refreshFontEditor();$('x').max=state.width;$('y').max=state.height;$('width').max=state.width;}
function refreshPeople(){const el=$('person');el.replaceChildren();const nameIndex=headers.indexOf(state.fields.fio.source);if(!rows.length)el.append(option('Предпросмотр','0'));else rows.forEach((row,i)=>el.append(option((i+1)+'. '+(row[nameIndex]||row[0]||'Участник'),String(i))));person=clamp(person,0,Math.max(0,rows.length-1));el.value=String(person);$('prev').disabled=!rows.length||person===0;$('next').disabled=!rows.length||person===rows.length-1;$('rowCount').textContent=rows.length?'Участников: '+rows.length:'Добавьте участников для экспорта';}
function fontOptions(id,value){const el=$(id);el.replaceChildren(...SYSTEM_FONTS.map(name=>option(name==='Roboto Serif'?name+' · встроен':name,name)));if(state.fontData)el.append(option(state.fontName||'Загруженный шрифт','UserFont'));el.value=value;}
function refreshFontEditor(){const f=state.fields[selected];$('ownFont').checked=f.ownFont;fontOptions('fieldFont',f.ownFont?f.font:state.font);$('fieldFont').disabled=!f.ownFont;for(const key of ['bold','italic'])$(key).setAttribute('aria-pressed',String(f[key]));}
function refreshAll(){refreshFields();refreshEditor();refreshPeople();fontOptions('font',state.font);$('color').value=state.color;$('paper').value=state.paper;$('presetName').value=state.name;$('backgroundName').textContent=state.backgroundName;render();}
function headerRow(){if(!$('headerRow').value.trim())return 0;const n=Number($('headerRow').value);if(!Number.isInteger(n)||n<1||n>10000)throw new Error('Укажите строку заголовков от 1 до 10 000.');return n;}
function detectHeaderRow(matrix,merges=[]){
 const first=matrix[0]||[],second=matrix[1]||[];
 const values=row=>row.map((v,i)=>String(v??'').trim()).filter((v,i)=>v&&v!==XLSX.utils.encode_col(i));
 const a=values(first),b=values(second);
 const merged=merges.some(m=>m.s.r===0&&m.e.r===0&&m.e.c>m.s.c);
 const labels=b.filter(v=>/фио|фамилия|регион|отряд|программ|благодарност|диплом|название|дательный|именительный/i.test(v)).length;
 return b.length>=2&&(merged||(b.length>a.length&&a.length<=2&&labels>=2))?2:1;
}
function normalizeTable(matrix,startRow=1){if(!Array.isArray(matrix)||!matrix.length)throw new Error('В таблице нет данных.');matrix=matrix.slice(startRow-1);if(!matrix[0]?.some(v=>String(v??'').trim()))throw new Error('Выбранная строка заголовков пуста. Укажите другую строку.');const nonEmpty=matrix.filter(row=>Array.isArray(row)&&row.some(v=>String(v??'').trim()));if(nonEmpty.length<2)throw new Error('Нужна строка заголовков и хотя бы один участник.');if(nonEmpty.length>10001)throw new Error('Разделите таблицу на файлы не более 10 000 участников.');const width=Math.max(...nonEmpty.map(r=>r.length));if(width>300)throw new Error('В таблице слишком много колонок (максимум 300).');const seen=new Set();const names=Array.from({length:width},(_,i)=>{const base=String(nonEmpty[0][i]??'').trim()||'Колонка '+(i+1);let value=base,n=2;while(seen.has(value))value=base+' ('+(n++)+')';seen.add(value);return value;});return {headers:names,rows:nonEmpty.slice(1).map(row=>Array.from({length:width},(_,i)=>String(row[i]??'')))};}
function setTable(matrix,name,startRow=headerRow(),merges=[]){startRow=startRow||detectHeaderRow(matrix,merges);const table=normalizeTable(matrix,startRow);headers=table.headers;rows=table.rows;person=0;for(const [id,f]of Object.entries(state.fields)){if(f.source!==null&&!headers.includes(f.source)){const letterIndex=/^[A-Z]{1,3}$/.test(f.source)?XLSX.utils.decode_col(f.source):-1;const candidate=headers[letterIndex]||headers.find(h=>ALIASES[id]?.test(h));if(candidate)f.source=candidate;}}$('dataName').textContent=name+' · '+rows.length+' строк · Заголовки: строка '+startRow;refreshAll();changed();status('Загружено участников: '+rows.length+'. Проверьте колонки и расположение надписей.');}
function parseCsv(text){text=text.replace(/^\uFEFF/,'');const first=text.split(/\r?\n/)[0];let quoted=false;const counts={',':0,';':0,'\t':0};for(let i=0;i<first.length;i++){if(first[i]==='"')quoted=!quoted;else if(!quoted&&first[i]in counts)counts[first[i]]++;}const delimiter=Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];const matrix=[];let row=[],value='';quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else if(quoted||!value)quoted=!quoted;else value+=c;}else if(!quoted&&(c===delimiter||c==='\n'||c==='\r')){row.push(value);value='';if(c!==delimiter){matrix.push(row);row=[];if(c==='\r'&&text[i+1]==='\n')i++;}}else value+=c;}if(quoted)throw new Error('CSV: не закрыта кавычка в ячейке.');if(value||row.length){row.push(value);matrix.push(row);}return matrix;}
function legacyPreset(p){
 const result=defaults();result.name=String(p.PresetName||'Импортированный шаблон');result.width=2480;result.height=3508;result.design='blank';result.backgroundName='Белый лист — загрузите фон оригинального шаблона';result.color='#'+['ColorR','ColorG','ColorB'].map(k=>Math.round(finite(p[k],0,255,0)).toString(16).padStart(2,'0')).join('');result.font=p.FontFileName===BUILTIN_FONT_NAME?'Roboto Serif':SYSTEM_FONTS.includes(p.SystemFontName)?p.SystemFontName:'Arial';
 const prefixes={fio:'Fio',reg:'Reg',hours:'Hours',workshop:'Workshop',level:'Level',squad:'Squad',date:'Date',main:'MainText'};
 for(const [id,prefix]of Object.entries(prefixes)){const f=result.fields[id];f.y=finite(p[prefix+'Y'],0,3508,0);f.size=finite(Number(p[prefix+'Size'])*4/3,8,600,40);f.width=id==='main'?finite(p.MainTextWidth,20,2480,1600):['fio','reg','workshop'].includes(id)?2280:800;f.x=['fio','reg','workshop','main'].includes(id)?(2480-f.width)/2:finite(p[prefix+'X'],0,2460,0);f.width=Math.min(f.width,2480-f.x);f.align=['fio','reg','workshop','main'].includes(id)?'center':'left';const col=p[prefix+'ColumnName'];f.visible=col!=='-- Не печатать --';f.source=['hours','date','main'].includes(id)?null:String(col||f.source||'');f.text=String(id==='main'?p.MainText||'':p[prefix+'Text']||'');f.wrapRegion=id==='reg';}
 return result;
}
function validatePreset(p){
 if(p&&typeof p.PresetName==='string')return legacyPreset(p);
 if(!p||p.version!==1||!p.fields||typeof p.fields!=='object')throw new Error('Это не шаблон приложения «Сертификаты».');
 const s=defaults();s.name=String(p.name||'Мой сертификат').slice(0,100);s.width=Math.round(finite(p.width,100,10000,1240));s.height=Math.round(finite(p.height,100,10000,1754));if(s.width*s.height>40000000)throw new Error('Размер шаблона превышает 40 мегапикселей.');s.design=p.design==='sample'?'sample':'blank';s.background=typeof p.background==='string'?p.background:null;s.backgroundName=String(p.backgroundName||'Фон из шаблона');s.color=/^#[0-9a-f]{6}$/i.test(p.color)?p.color:s.color;s.paper=['auto','portrait','landscape'].includes(p.paper)?p.paper:'auto';s.fontData=typeof p.fontData==='string'?p.fontData:null;s.fontName=String(p.fontName||'Пользовательский шрифт').slice(0,100);s.font=p.font==='UserFont'&&s.fontData?'UserFont':SYSTEM_FONTS.includes(p.font)?p.font:'Arial';
 for(const id of Object.keys(LABELS)){const f=p.fields[id];if(!f||typeof f!=='object')throw new Error('В шаблоне отсутствует поле «'+LABELS[id]+'».');s.fields[id]={source:f.source===null?null:String(f.source),text:String(f.text||'').slice(0,100000),visible:!!f.visible,x:finite(f.x,0,s.width-20,0),y:finite(f.y,0,s.height,0),width:finite(f.width,20,s.width,500),size:finite(f.size,8,600,40),font:f.font==='UserFont'&&s.fontData?'UserFont':SYSTEM_FONTS.includes(f.font)?f.font:s.font,ownFont:f.ownFont===true,bold:f.bold===true,italic:f.italic===true,align:['center','left','right'].includes(f.align)?f.align:'center',wrapRegion:!!f.wrapRegion};}
 return s;
}
async function prepareFont(data){if(!/^data:[^,]*;base64,[A-Za-z0-9+/=\s]+$/.test(data))throw new Error('Некорректный файл шрифта.');const face=new FontFace('UserFont','url('+data+')');await face.load();return face;}
async function applyPreset(p){const next=validatePreset(p);const img=next.background?await imageFrom(next.background):null;const face=next.fontData?await prepareFont(next.fontData):null;if(img&&(img.width!==next.width||img.height!==next.height))throw new Error('Размер фона не соответствует шаблону.');if(customFace)document.fonts.delete(customFace);customFace=face;if(face)document.fonts.add(face);const keepBackground=!next.background&&background;if(keepBackground){next.background=state.background;next.backgroundName=state.backgroundName;next.design=state.design;}background=keepBackground||img;state=next;if(keepBackground)scaleLayout(background.width,background.height);selected='fio';refreshAll();changed();}
function googleUrl(input){let u;try{u=new URL(input);}catch{throw new Error('Вставьте полную ссылку на Google Таблицу.');}if(u.protocol!=='https:'||u.hostname!=='docs.google.com')throw new Error('Нужна ссылка https://docs.google.com/spreadsheets/d/…');const match=u.pathname.match(/^\/spreadsheets\/d\/([\w-]+)(?:\/|$)/);if(!match||match[1]==='e')throw new Error('Используйте обычную ссылку на таблицу из адресной строки, не ссылку публикации.');const gid=u.searchParams.get('gid')||new URLSearchParams(u.hash.slice(1)).get('gid')||'0';if(!/^\d+$/.test(gid))throw new Error('Некорректный gid вкладки.');return {id:match[1],gid};}
function requestGoogle(input,startRow=headerRow()){
 const {id,gid}=googleUrl(input);const callback='certifGoogle'+(++googleRequest);const url=new URL('https://docs.google.com/spreadsheets/d/'+id+'/gviz/tq');url.searchParams.set('gid',gid);url.searchParams.set('headers','1');url.searchParams.set('range','A'+(startRow||1)+':KN');url.searchParams.set('tqx','out:json;responseHandler:'+callback);url.searchParams.set('tq','select *');
 return new Promise((resolve,reject)=>{const script=document.createElement('script');script.referrerPolicy='no-referrer';let finished=false;const cleanup=()=>{clearTimeout(timer);script.remove();/* Absorb a late network response after timeout. */window[callback]=()=>{};setTimeout(()=>delete window[callback],60000);};const fail=message=>{if(finished)return;finished=true;cleanup();reject(new Error(message));};const timer=setTimeout(()=>fail('Google Таблица не ответила. Проверьте интернет и доступ «Все, у кого есть ссылка — Читатель».'),25000);window[callback]=data=>{if(finished)return;finished=true;cleanup();if(data?.status==='error'||!Array.isArray(data?.table?.cols)||!Array.isArray(data?.table?.rows)){reject(new Error('Google не предоставил данные. Проверьте доступ к таблице и gid вкладки.'));return;}const table=data.table;const matrix=[table.cols.map(c=>String(c.label||c.id||'')),...table.rows.map(r=>table.cols.map((_,i)=>{const cell=r.c?.[i];return String(cell?.f??cell?.v??'');}))];resolve(matrix);};script.onerror=()=>fail('Не удалось загрузить Google Таблицу. Проверьте интернет, ссылку и доступ для всех по ссылке.');script.src=url.href;document.head.append(script);});
}
async function createExportFolder(parent,base){
 for(let n=1;;n++){
  const name=n===1?base:base+' '+n;
  try{await parent.getDirectoryHandle(name);}
  catch(e){
   if(e.name==='TypeMismatchError')continue; // A file already has this name.
   if(e.name!=='NotFoundError')throw e;
   return parent.getDirectoryHandle(name,{create:true});
  }
 }
}
async function writeDocument(folder,name,bytes){
 const file=await folder.getFileHandle(name,{create:true});
 const stream=await file.createWritable();
 try{await stream.write(bytes);await stream.close();}
 catch(e){await stream.abort().catch(()=>{});throw e;}
}
async function exportPdf(cliche,separate){
 if(!rows.length)throw new Error('Добавьте список участников или введите имена вручную.');
 for(const [id,f]of Object.entries(state.fields))if(f.visible&&f.source!==null&&!headers.includes(f.source))throw new Error('Выберите существующую колонку для поля «'+LABELS[id]+'» или отключите его печать.');
 const fioColumn=state.fields.fio.source===null?headers.findIndex(h=>ALIASES.fio.test(h)):headers.indexOf(state.fields.fio.source);
 if(state.fields.fio.source!==null&&fioColumn<0)throw new Error('Выберите колонку ФИО, чтобы исключить строки без имени.');
 const candidates=$('scope').value==='current'?[person]:rows.map((_,i)=>i);
 const indices=candidates.filter(i=>String(fioColumn>=0?rows[i][fioColumn]:state.fields.fio.text).trim());
 const skipped=candidates.length-indices.length;
 if(!indices.length)throw new Error('PDF не создан: у выбранных участников ФИО пустое.');
 const base=cliche?'Клише':'Сертификаты';
 let parent,folder,saved=0;
 if(separate){
  if(!window.showDirectoryPicker)throw new Error('Для выбора папки откройте приложение в Chrome или Edge на компьютере.');
  try{parent=await window.showDirectoryPicker({mode:'readwrite'});}
  catch(e){if(e.name==='AbortError'){status('Экспорт отменён.');return;}throw e;}
 }
 const summary=()=>folder?' Сохранено файлов: '+saved+' в папке «'+folder.name+'».':'';
 cancelled=false;
 $('progress').max=indices.length;$('progress').value=0;$('progressText').textContent='Подготовка…';
 $('progressDialog').showModal();document.body.classList.add('busy');
 try{
  await document.fonts.ready;
  const combined=separate?null:await PDFLib.PDFDocument.create();
  const c=document.createElement('canvas');
  const mm=72/25.4;let pw,ph;if(state.paper==='portrait'){pw=210*mm;ph=297*mm;}else if(state.paper==='landscape'){pw=297*mm;ph=210*mm;}else{const scale=297*mm/Math.max(state.width,state.height);pw=state.width*scale;ph=state.height*scale;}
  for(const [n,index] of indices.entries()){
   await new Promise(resolve=>setTimeout(resolve,0));
   if(cancelled)break;
   const over=paint(c,index,false,cliche).find(b=>b.overflow);
   if(over)throw new Error('Участник '+(index+1)+': «'+LABELS[over.id]+'» выходит за край листа. Уменьшите текст или передвиньте блок.');
   const blob=await new Promise(resolve=>c.toBlob(resolve,cliche?'image/png':'image/jpeg',.95));
   if(!blob)throw new Error('Не удалось создать изображение страницы.');
   const pdf=combined||await PDFLib.PDFDocument.create();
   const bytes=await blob.arrayBuffer();
   const image=cliche?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);
   const page=pdf.addPage([pw,ph]);
   const scale=Math.min(pw/state.width,ph/state.height),w=state.width*scale,h=state.height*scale;
   page.drawImage(image,{x:(pw-w)/2,y:(ph-h)/2,width:w,height:h});
   if(separate){
    const data=await pdf.save();
    if(cancelled)break;
    folder??=await createExportFolder(parent,base);
    const fio=String(fioColumn>=0?rows[index][fioColumn]:state.fields.fio.text).trim();
    const name=String(index+1).padStart(3,'0')+' '+filename(fio)+'.pdf';
    await writeDocument(folder,name,data);
    saved++;
   }
   $('progress').value=n+1;$('progressText').textContent=(n+1)+' из '+indices.length;
  }
  if(combined&&!cancelled){
   const bytes=await combined.save();
   if(!cancelled)download(new Blob([bytes],{type:'application/pdf'}),filename(state.name)+(cliche?' — Клише':'')+'.pdf');
  }
  if(cancelled){status('Экспорт отменён.'+summary());return;}
  status('Готово!'+(separate?summary():' Скачан PDF: '+indices.length+' стр.')+(skipped?' Пропущено строк без ФИО: '+skipped+'.':''));
 }catch(e){throw new Error(errorMessage(e)+summary());}
 finally{$('progressDialog').close();document.body.classList.remove('busy');}
}
for(const key of ['size','x','y','width','align','text','visible','source']){
 $(key).addEventListener(key==='text'||['size','x','y','width'].includes(key)?'input':'change',()=>{const f=state.fields[selected];if(key==='visible')f.visible=$('visible').checked;else if(key==='source'){f.source=$('source').value||null;refreshEditor();}else if(['size','x','y','width'].includes(key)){const el=$(key);if(el.value===''||!Number.isFinite(el.valueAsNumber))return;f[key]=finite(el.valueAsNumber,Number(el.min)||0,Number(el.max)||state.width,f[key]);}else f[key]=$(key).value;changed();refreshFields();if(selected==='fio'&&key==='source')refreshPeople();render();});
}
function moveHeight(direction,step=5){const f=state.fields[selected];f.y=clamp(f.y+direction*step,0,state.height);$('y').value=f.y;render();changed();}
$('heightUp').onclick=()=>moveHeight(-1);
$('heightDown').onclick=()=>moveHeight(1);
$('y').addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();moveHeight(e.key==='ArrowDown'?1:-1,e.shiftKey?10:5);}});
$('center').onclick=()=>{const f=state.fields[selected];f.x=Math.max(0,(state.width-f.width)/2);refreshEditor();render();changed();};
$('person').onchange=()=>{person=Number($('person').value);refreshPeople();render();};
$('prev').onclick=()=>{person--;refreshPeople();render();};$('next').onclick=()=>{person++;refreshPeople();render();};$('zoom').onchange=fit;
$('font').onchange=safeAction(async()=>{state.font=$('font').value;await document.fonts.load('20px "'+state.font+'"');refreshFontEditor();render();changed();});
$('ownFont').onchange=()=>{const f=state.fields[selected];if($('ownFont').checked&&!f.ownFont)f.font=state.font;f.ownFont=$('ownFont').checked;refreshFontEditor();render();changed();};
$('fieldFont').onchange=safeAction(async()=>{const f=state.fields[selected];f.font=$('fieldFont').value;await document.fonts.load('20px "'+f.font+'"');render();changed();});
for(const key of ['bold','italic'])$(key).onclick=()=>{const f=state.fields[selected];f[key]=!f[key];refreshFontEditor();render();changed();};
$('color').oninput=()=>{state.color=$('color').value;render();changed();};$('paper').onchange=()=>{state.paper=$('paper').value;changed();};$('presetName').oninput=()=>{state.name=$('presetName').value;changed();};
$('pipette').onclick=()=>{pipette=!pipette;$('preview').style.cursor=pipette?'crosshair':'move';status(pipette?'Нажмите на нужный цвет на макете. Esc — отмена.':'Пипетка отключена.');};
function mousePoint(e){const r=$('preview').getBoundingClientRect();return{x:clamp((e.clientX-r.left)*state.width/r.width,0,state.width-1),y:clamp((e.clientY-r.top)*state.height/r.height,0,state.height-1)};}
$('preview').onpointerdown=e=>{const p=mousePoint(e);if(pipette){const c=document.createElement('canvas');paint(c,person);const rgb=c.getContext('2d').getImageData(Math.floor(p.x),Math.floor(p.y),1,1).data;state.color='#'+Array.from(rgb).slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join('');$('color').value=state.color;pipette=false;$('preview').style.cursor='move';render();changed();status('Цвет выбран.');return;}const b=[...boxes].reverse().find(b=>p.x>=b.x&&p.x<=b.x+b.width&&p.y>=b.y&&p.y<=b.y+b.height);if(!b)return;selected=b.id;const f=state.fields[selected];drag={dx:p.x-f.x,dy:p.y-f.y};$('preview').setPointerCapture(e.pointerId);$('preview').focus();refreshFields();refreshEditor();render();};
$('preview').onpointermove=e=>{if(!drag)return;const p=mousePoint(e),f=state.fields[selected];f.x=Math.round(clamp(p.x-drag.dx,0,Math.max(0,state.width-f.width)));f.y=Math.round(clamp(p.y-drag.dy,0,state.height-f.size*1.25));refreshEditor();render();changed();};
$('preview').onpointerup=()=>{drag=null;};$('preview').onpointercancel=()=>{drag=null;};
$('preview').onkeydown=e=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const f=state.fields[selected],d=e.shiftKey?10:5;f.x=clamp(f.x+(e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0),0,Math.max(0,state.width-f.width));f.y=clamp(f.y+(e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0),0,state.height-f.size*1.25);refreshEditor();render();changed();};
window.addEventListener('keydown',e=>{if(e.key==='Escape'){pipette=false;drag=null;$('preview').style.cursor='move';}});
function scaleLayout(w,h){const sx=w/state.width,sy=h/state.height;for(const f of Object.values(state.fields)){f.x*=sx;f.y*=sy;f.width*=sx;f.size*=Math.min(sx,sy);}state.width=w;state.height=h;}
$('background').onchange=safeAction(async e=>{const file=e.target.files[0];if(!file)return;try{const data=await fileData(file);const img=await imageFrom(data);scaleLayout(img.width,img.height);background=img;state.background=data;state.design='blank';state.backgroundName=file.name;refreshAll();changed();status('Фон загружен. Расположение полей адаптировано к размеру изображения.');}finally{e.target.value='';}});
$('resetBackground').onclick=()=>{background=null;state.background=null;state.design='sample';state.backgroundName='Встроенный пример оформления';scaleLayout(1240,1754);refreshAll();changed();};
$('fontFile').onchange=safeAction(async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>15000000)throw new Error('Выберите шрифт размером до 15 МБ.');const data=await fileData(file),face=await prepareFont(data);if(customFace)document.fonts.delete(customFace);customFace=face;document.fonts.add(face);state.fontData=data;state.fontName=file.name;state.font='UserFont';refreshAll();changed();status('Шрифт загружен и будет включён в сохраняемый шаблон.');}finally{e.target.value='';}});
$('dataFile').onchange=safeAction(async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>50000000)throw new Error('Размер таблицы должен быть меньше 50 МБ.');const bytes=await file.arrayBuffer();if(/\.(csv|tsv)$/i.test(file.name)){let text=new TextDecoder('utf-8').decode(bytes);if(text.includes('\ufffd'))text=new TextDecoder('windows-1251').decode(bytes);setTable(parseCsv(text),file.name);workbook=null;$('sheetLabel').hidden=true;}else{const next=XLSX.read(bytes,{type:'array'});const first=next.SheetNames.find(name=>XLSX.utils.sheet_to_json(next.Sheets[name],{header:1,defval:'',raw:false,range:0}).filter(row=>row.some(v=>String(v??'').trim())).length>=2);if(!first)throw new Error('В книге нет листа с заголовками и участниками.');const matrix=XLSX.utils.sheet_to_json(next.Sheets[first],{header:1,defval:'',raw:false,range:0});setTable(matrix,file.name,headerRow(),next.Sheets[first]['!merges']||[]);workbook=next;$('sheet').replaceChildren(...next.SheetNames.map(name=>option(name,name)));$('sheet').value=first;$('sheetLabel').hidden=next.SheetNames.length<2;}}finally{e.target.value='';}});
$('sheet').onchange=safeAction(()=>{if(workbook)setTable(XLSX.utils.sheet_to_json(workbook.Sheets[$('sheet').value],{header:1,defval:'',raw:false,range:0}),'Лист «'+$('sheet').value+'»',headerRow(),workbook.Sheets[$('sheet').value]['!merges']||[]);});
$('loadGoogle').onclick=safeAction(async()=>{googleUrl($('googleUrl').value.trim());$('loadGoogle').disabled=true;$('cliche').disabled=$('export').disabled=true;status('Загрузка Google Таблицы…');try{const selectedHeader=headerRow();const matrix=await requestGoogle($('googleUrl').value.trim(),selectedHeader);setTable(matrix,'Google Таблица',selectedHeader?1:0);if(selectedHeader)$('dataName').textContent='Google Таблица · '+rows.length+' строк · Заголовки: строка '+selectedHeader;workbook=null;$('sheetLabel').hidden=true;status('Google Таблица загружена: '+rows.length+' участников. Чтобы получить изменения, нажмите «Загрузить по ссылке» ещё раз.');}finally{$('loadGoogle').disabled=false;$('cliche').disabled=$('export').disabled=false;}});
$('manual').onclick=()=>$('manualDialog').showModal();$('useNames').onclick=safeAction(()=>{const names=$('names').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(!names.length){$('names').setCustomValidity('Введите хотя бы одно имя.');$('names').reportValidity();return;}setTable([['ФИО'],...names.map(n=>[n])],'Ручной список',1);workbook=null;$('sheetLabel').hidden=true;$('manualDialog').close();});$('names').oninput=()=>$('names').setCustomValidity('');
$('sample').onclick=()=>download(new Blob(['\uFEFFФИО;Регион;Мастерская;Уровень;Отряд\r\nИванова Анна Сергеевна;Владивосток;Робототехника;Базовый;Первый\r\nПетров Михаил Андреевич;Хабаровск;Дизайн;Продвинутый;Второй'],{type:'text/csv;charset=utf-8'}),'Пример участников.csv');
$('preset').onchange=safeAction(async()=>{const id=$('preset').value;if(id==='custom')return;const preset=BUILTIN_PRESETS[id];await applyPreset(preset||defaults());status((preset?'Пресет «'+preset.PresetName+'» открыт.':'Встроенный шаблон открыт.')+(background?' Фон сохранён. Проверьте колонки и расположение текста.':preset?' Загрузите фон оригинала и проверьте колонки.':''));});
$('savePreset').onclick=()=>{const saved=clone(state);if(saved.font!=='UserFont'&&!Object.values(saved.fields).some(f=>f.ownFont&&f.font==='UserFont')){saved.fontData=null;saved.fontName='';}download(new Blob([JSON.stringify(saved,null,2)],{type:'application/json'}),filename(state.name)+'.json');dirty=false;status('Шаблон скачан. Фон и пользовательский шрифт сохранены; участники не включены.');};
$('presetFile').onchange=safeAction(async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>80000000)throw new Error('Файл шаблона слишком большой (максимум 80 МБ).');await applyPreset(JSON.parse(await file.text()));$('preset').value='custom';dirty=false;status('Шаблон открыт. Проверьте фон, колонки и расположение текста.');}finally{e.target.value='';}});
function closeMenus(){
 for(const id of ['export','cliche']){
  $(id+'Menu').hidden=true;
  $(id).setAttribute('aria-expanded','false');
 }
}
for(const id of ['export','cliche']){
 const button=$(id),menu=$(id+'Menu');
 button.onclick=()=>{
  const open=menu.hidden;
  closeMenus();
  if(open){menu.hidden=false;button.setAttribute('aria-expanded','true');}
 };
 for(const mode of ['Single','Separate']){
  $(id+mode).onclick=safeAction(()=>{
   closeMenus();button.focus();
   return exportPdf(id==='cliche',mode==='Separate');
  });
 }
}
document.addEventListener('click',e=>{if(!e.target.closest('.save-options'))closeMenus();});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){document.querySelector('.save-options [aria-expanded="true"]')?.focus();closeMenus();}
});
$('cancelExport').onclick=()=>{cancelled=true;$('progressText').textContent='Отмена…';};$('progressDialog').addEventListener('cancel',e=>{e.preventDefault();cancelled=true;});
$('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});new ResizeObserver(fit).observe($('stage'));
async function init(){for(const [id,preset] of Object.entries(BUILTIN_PRESETS))$('preset').insertBefore(option(preset.PresetName,id),$('preset').querySelector('[value=custom]'));const face=new FontFace('Roboto Serif','url(data:font/ttf;base64,'+BUILTIN_FONT+')');await face.load();document.fonts.add(face);refreshAll();}
init().catch(e=>status('Не удалось запустить редактор: '+errorMessage(e),true));


