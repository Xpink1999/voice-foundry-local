/* Recoverable single/batch asset deletion, shared by every production list. */
(()=>{
 const view={kind:'results',deleted:false,offset:0,selected:new Map(),book:'',items:[],total:0,busy:false};let kinds={},pending=null,previewToken=0,previewReady=false,deleting=false;
 function identityLabel(item){
  const parts=[],kind=item.kind||view.kind,id=String(item.id);
  const detail=kind==='results'?state.results.find(result=>result.id===id):kind==='references'?state.references.find(reference=>reference.id===id):null;
  if(detail?.candidate!=null)parts.push(tr('候选 {0}',[detail.candidate]));
  if(Number.isFinite(detail?.duration))parts.push(tr('{0} 秒',[detail.duration.toFixed(2)]));
  const no=id.split(':').at(-1);if(/^\d+$/.test(no)&&['longform_segments','longform_chapters'].includes(kind))parts.push(tr(kind==='longform_segments'?'第 {0} 段':'第 {0} 章',[no]));
  parts.push(tr('标识尾号 {0}',[id.slice(-12)]));return parts.join(' · ');
 }
 const nav=document.createElement('button');nav.className='nav';nav.dataset.page='assets';nav.innerHTML=("<span>⌫</span>"+tr("管理与回收站"));document.querySelector('nav').insertBefore(nav,document.querySelector('[data-page="settings"]'));nav.onclick=()=>open();
 const page=document.createElement('section');page.id='page-assets';page.className='page';page.innerHTML=("<div class=\"page-heading\"><div><h1>"+tr("资产与回收站")+"</h1><p>"+tr("批量删除或恢复资产。删除前会显示关联记录。")+"</p></div></div><div class=\"toolbar panel\"><label>"+tr("资产类别")+"<select id=\"asset-kind\"></select></label><label>"+tr("查看")+"<select id=\"asset-view\"><option value=\"active\">"+tr("当前资产")+"</option><option value=\"trash\">"+tr("回收站")+"</option></select></label><label id=\"asset-book-scope\" hidden>"+tr("所属作品")+"<select id=\"asset-book\"></select></label></div><div class=\"toolbar\"><button id=\"asset-select-page\" class=\"secondary\">"+tr("全选本页")+"</button><button id=\"asset-delete-selected\" class=\"secondary\" disabled>"+tr("删除所选")+"</button><span id=\"asset-selected-count\" class=\"hint\"></span></div><p class=\"hint\">"+tr("删除会从日常列表移除，可恢复；不直接释放音频占用。模型、配置、原文件和冻结的生成来源不会被清空。")+"</p><div id=\"asset-list\"></div><div id=\"asset-pagination\" class=\"lf-pager\"></div>");document.querySelector('.content').append(page);
 const dialog=document.createElement('dialog');dialog.id='asset-delete-dialog';dialog.setAttribute('aria-labelledby','asset-delete-title');dialog.innerHTML=("<form method=\"dialog\"><h2 id=\"asset-delete-title\">"+tr("移入回收站")+"</h2><p id=\"asset-preview-summary\"></p><div id=\"asset-preview-items\" class=\"asset-preview-items\"></div><label class=\"checkbox\"><input id=\"asset-cascade\" type=\"checkbox\" checked>"+tr("同时整理关联的结果和子记录")+"</label><p id=\"asset-preview-note\" class=\"hint\"></p><p id=\"asset-preview-blocked\" class=\"reference-warnings\"></p><div class=\"dialog-actions\"><button value=\"cancel\" class=\"secondary\">"+tr("取消")+"</button><button id=\"asset-delete-confirm\" type=\"button\" class=\"primary\">"+tr("确认移入回收站")+"</button></div></form>");document.body.append(dialog);
 const purgeSelected = document.createElement('button');
 purgeSelected.id = 'asset-purge-selected'; purgeSelected.type = 'button'; purgeSelected.className = 'secondary danger-link';
 purgeSelected.textContent = tr('永久移除所选'); purgeSelected.hidden = true;
 const emptyCategory = document.createElement('button');
 emptyCategory.id = 'asset-empty-category'; emptyCategory.type = 'button'; emptyCategory.className = 'text-link danger-link';
 emptyCategory.textContent = tr('清空此类回收站'); emptyCategory.hidden = true;
 $('asset-delete-selected').after(purgeSelected, emptyCategory);
 const purgeDialog = document.createElement('dialog');
 purgeDialog.id = 'asset-purge-dialog'; purgeDialog.setAttribute('aria-labelledby','asset-purge-title');
 purgeDialog.innerHTML = `<form method="dialog"><h2 id="asset-purge-title"></h2>
   <p id="asset-purge-summary" role="status"></p><div id="asset-purge-items" class="asset-preview-items"></div>
   <p class="hint">${e(tr('移除后无法恢复。原文件和追踪记录仍保留，不会释放磁盘空间。'))}</p>
   <p id="asset-purge-error" class="reference-warnings" role="alert"></p>
   <div class="dialog-actions"><button value="cancel" class="secondary" autofocus>${e(tr('取消'))}</button>
   <button id="asset-purge-confirm" type="button" class="secondary danger-link" disabled>${e(tr('确认永久移除'))}</button></div></form>`;
 document.body.append(purgeDialog);
 let purgeRequest = null, purging = false;
 function selection(){
  const selected = view.selected.size;
  $('asset-delete-selected').disabled = view.busy || !selected;
  $('asset-delete-selected').textContent = view.deleted ? tr('恢复所选') : tr('移入回收站');
  purgeSelected.hidden = emptyCategory.hidden = !view.deleted;
  purgeSelected.disabled = view.busy || purging || !selected;
  emptyCategory.disabled = view.busy || purging || !view.total;
  $('asset-selected-count').textContent = tr('已选择 {0} 项', [selected]);
 }
 async function openPurge(ids){
  if (!view.deleted || view.busy || purging) return;
  const body = ids ? {kind: view.kind, ids} : {kind: view.kind};
  const request = {body}; purgeRequest = request;
  $('asset-purge-title').textContent = tr(ids ? '永久移除所选' : '清空此类回收站');
  $('asset-purge-summary').textContent = '';
  $('asset-purge-items').replaceChildren();
  $('asset-purge-error').textContent = '';
  $('asset-purge-confirm').disabled = true;
  if (!purgeDialog.open) purgeDialog.showModal();
  try {
   const data = await api('/assets/purge-preview', {method:'POST',body});
   if (purgeRequest !== request || !purgeDialog.open) return;
   request.revision = data.revision;
   $('asset-purge-summary').textContent = tr('将从「{0}」回收站永久移除 {1} 项。', [tr(kinds[body.kind]),data.total]);
   $('asset-purge-items').innerHTML = data.items.map(item=>`<p><strong>${e(item.name)}</strong><br><span class="hint">${e(identityLabel(item))}</span></p>`).join('');
   $('asset-purge-confirm').disabled = !data.total;
  } catch (error) {
   if (purgeRequest === request && purgeDialog.open) $('asset-purge-error').textContent = error.message;
  }
 }
 purgeSelected.onclick = () => openPurge([...view.selected.keys()]);
 emptyCategory.onclick = () => openPurge();
 purgeDialog.addEventListener('close', () => {if (!purgeDialog.open) purgeRequest = null;});
 $('asset-purge-confirm').onclick = async () => {
  const request = purgeRequest;
  if (!request?.revision || purging) return;
  purging = true; $('asset-purge-confirm').disabled = true;
  try {
   const result = await api('/assets/purge', {method:'POST',body:{...request.body,revision:request.revision}});
   purgeDialog.close(); view.selected.clear();
   toast(tr('已永久移除 {0} 项', [result.purged]));
   await load();
  } catch (error) {
   if (purgeDialog.open) $('asset-purge-error').textContent = error.message;
   else toast(error.message,true);
   await load();
  } finally {purging = false; selection();}
 };
 const scopeKey=()=>JSON.stringify([view.kind,view.deleted,view.book,view.offset]);
 async function load(){
  if(view.busy){view.queued=true;return;}
  view.busy=true;view.queued=false;const requested=scopeKey(),current=()=>requested===scopeKey()&&!view.queued;
  const list=$('asset-list');list.inert=true;list.setAttribute('aria-busy','true');$('asset-select-page').disabled=true;selection();
  try{
   if(!Object.keys(kinds).length){kinds=await api('/assets/kinds');if(!current())return;$('asset-kind').innerHTML=Object.entries(kinds).map(([id,name])=>`<option value="${id}">${e(tr(name))}</option>`).join('');}
   $('asset-kind').value=view.kind;$('asset-view').value=view.deleted?'trash':'active';
   const needsBook=['longform_chapters','longform_segments'].includes(view.kind)&&!view.deleted;$('asset-book-scope').hidden=!needsBook;
   if(needsBook){
    const books=await api('/longform/books?limit=100');if(!current())return;
    setOptions($('asset-book'),books.items.map(b=>({id:b.id,name:b.title})),tr('请选择作品'));
    if(view.book&&books.items.some(b=>b.id===view.book))$('asset-book').value=view.book;
    else{view.book='';$('asset-book').value='';}
    if(!view.book){view.items=[];view.total=0;view.selected.clear();list.innerHTML=`<p class="hint">${tr('请选择要整理的长文作品。也可从章节或分段的删除入口进入。')}</p>`;$('asset-pagination').replaceChildren();selection();return;}
   }
   const query=new URLSearchParams({kind:view.kind,deleted:String(view.deleted),limit:'50',offset:String(view.offset)});if(needsBook)query.set('book_id',view.book);
   const result=await api('/assets?'+query);if(!current())return;
   if(view.offset&&view.offset>=result.total){view.offset=Math.max(0,Math.ceil(result.total/50)-1)*50;view.queued=true;return;}
   view.items=result.items;view.total=result.total;
   const ids=new Set(result.items.map(i=>i.id));view.selected=new Map([...view.selected].filter(([id])=>ids.has(id)));
   list.innerHTML=result.items.map(i=>`<div class="workspace-history-row"><label class="checkbox"><input type="checkbox" data-asset-check="${e(i.id)}" ${view.selected.has(i.id)?'checked':''}><div><b>${e(i.name)}</b><p class="hint">${e(identityLabel(i))}</p><p class="hint">${e(view.deleted?date(i.deleted_at):(labels[i.status]||i.status||tr(kinds[i.kind])))}</p></div></label><div class="toolbar">${view.deleted?`<button class="text-link" data-asset-restore="${e(i.id)}">${tr('恢复')}</button><button class="text-link" data-asset-restore-batch="${e(i.batch_id)}">${tr('恢复同批')}</button><button type="button" class="text-link danger-link" data-asset-purge="${e(i.id)}">${tr('永久移除')}</button>`:`<button class="text-link danger-link" data-trash-kind="${i.kind}" data-trash-id="${e(i.id)}">${tr('删除')}</button>`}</div></div>`).join('')||empty(tr(view.deleted?'回收站为空':'暂无此类资产'),tr('原件保留；恢复后的记录会重新出现在对应列表。'));
   $('asset-pagination').innerHTML=`<button class="secondary" id="asset-prev" ${view.offset===0?'disabled':''}>${tr('上一页')}</button><span class="hint">${result.total?view.offset+1:0}–${Math.min(view.offset+50,result.total)} / ${result.total}</span><button class="secondary" id="asset-next" ${view.offset+50>=result.total?'disabled':''}>${tr('下一页')}</button>`;
   $('asset-prev').onclick=()=>{view.offset-=50;view.selected.clear();load();};$('asset-next').onclick=()=>{view.offset+=50;view.selected.clear();load();};selection();window.dispatchEvent(new Event('voice-context-change'));
  }catch(error){if(current()){view.items=[];view.total=0;view.selected.clear();list.innerHTML=`<p role="alert">${e(error.message)}</p><button type="button" class="secondary" data-asset-retry>${tr('重新加载')}</button>`;$('asset-pagination').replaceChildren();selection();}}
  finally{view.busy=false;if(view.queued){view.queued=false;load();}else{list.inert=false;list.removeAttribute('aria-busy');$('asset-select-page').disabled=!view.items.length;selection();}}
 }
 async function open(kind,book){if(kind){view.kind=kind;view.deleted=false;}if(book)view.book=book;view.offset=0;view.selected.clear();navigate('assets');await load();window.dispatchEvent(new Event('voice-context-change'));}
 async function preview(items){if(deleting)return;pending=items.map(item=>({...item}));previewReady=false;$('asset-cascade').checked=true;$('asset-delete-confirm').disabled=true;$('asset-preview-summary').textContent='';$('asset-preview-items').replaceChildren();$('asset-preview-note').textContent='';$('asset-preview-blocked').textContent='';if(!dialog.open)dialog.showModal();await renderPreview();}
 async function renderPreview(){if(!pending||deleting)return;const token=++previewToken;previewReady=false;$('asset-delete-confirm').disabled=true;try{const p=await api('/assets/delete-preview',{method:'POST',body:{items:pending,cascade:$('asset-cascade').checked}});if(token!==previewToken||!dialog.open||!pending)return;$('asset-preview-summary').textContent=tr("将移入 {0} 条资产记录：", [p.total])+Object.entries(p.counts).map(([k,n])=>tr(kinds[k]||k)+' '+n+tr(" 项")).join('，');$('asset-preview-items').innerHTML=p.items.slice(0,20).map(i=>`<p><strong>${e(i.name)}</strong><br><span class="hint">${e(identityLabel(i))}</span></p>`).join('');$('asset-preview-note').textContent=tr(p.note);$('asset-preview-blocked').textContent=p.blocked.map(value=>uiMessage(value)).join(' · ');previewReady=!p.blocked.length&&!!p.total;$('asset-delete-confirm').disabled=!previewReady;}catch(error){if(token===previewToken&&dialog.open)$('asset-preview-blocked').textContent=error.message;}}
 dialog.addEventListener('close',()=>{previewToken++;pending=null;previewReady=false;$('asset-delete-confirm').disabled=true;});
 async function changed(detail){view.selected.clear();await refresh(true);state.selected=new Set([...state.selected].filter(id=>state.results.some(r=>r.id===id)));updateSelection();window.jobArchiveUI?.refresh();document.dispatchEvent(new CustomEvent('assets-changed',{detail}));await load();}
 $('asset-delete-confirm').onclick=async()=>{if(!pending||!previewReady||deleting)return;const button=$('asset-delete-confirm'),items=pending.map(item=>({...item})),cascade=$('asset-cascade').checked;deleting=true;previewReady=false;button.disabled=true;$('asset-cascade').disabled=true;try{const result=await api('/assets/delete',{method:'POST',body:{items,cascade}});dialog.close();pending=null;toast(tr("已移入回收站 {0} 项，可在管理与回收站恢复", [result.deleted]));await changed({items,deleted:true,batch:result.batch_id});}catch(error){if(dialog.open)$('asset-preview-blocked').textContent=error.message;}finally{deleting=false;$('asset-cascade').disabled=false;if(dialog.open&&pending)await renderPreview();}};
 $('asset-cascade').onchange=renderPreview;$('asset-kind').onchange=()=>{view.kind=$('asset-kind').value;view.offset=0;view.selected.clear();load();};$('asset-view').onchange=()=>{view.deleted=$('asset-view').value==='trash';view.offset=0;view.selected.clear();load();};$('asset-book').onchange=()=>{view.book=$('asset-book').value;view.offset=0;view.selected.clear();load();};$('asset-select-page').onclick=()=>{if(view.busy)return;const all=view.items.length&&view.items.every(i=>view.selected.has(i.id));view.selected=new Map(all?[]:view.items.map(i=>[i.id,{kind:i.kind,id:i.id}]));load();};$('asset-delete-selected').onclick=async()=>{if(view.busy)return;try{if(view.deleted){await api('/assets/restore',{method:'POST',body:{items:[...view.selected.values()]}});await changed({restored:true});toast(tr("已恢复所选资产"));}else await preview([...view.selected.values()]);}catch(error){toast(error.message,true);}};
 document.addEventListener('change',event=>{if(event.target.dataset.assetCheck&&!view.busy){const id=event.target.dataset.assetCheck;if(event.target.checked)view.selected.set(id,{kind:view.kind,id});else view.selected.delete(id);selection();}});
 document.addEventListener('click',async event=>{const del=event.target.closest('[data-trash-kind]'),manager=event.target.closest('[data-assets-open]'),restore=event.target.closest('[data-asset-restore]'),batch=event.target.closest('[data-asset-restore-batch]'),purge=event.target.closest('[data-asset-purge]');try{if(purge)await openPurge([purge.dataset.assetPurge]);if(del){if(view.busy&&del.closest('#asset-list'))return;event.preventDefault();await preview([{kind:del.dataset.trashKind,id:del.dataset.trashId}]);}if(manager)await open(manager.dataset.assetsOpen,manager.dataset.bookId);if(restore&&!view.busy){await api('/assets/restore',{method:'POST',body:{items:[{kind:view.kind,id:restore.dataset.assetRestore}]}});await changed({restored:true});}if(batch&&!view.busy){await api('/assets/restore-batch/'+batch.dataset.assetRestoreBatch,{method:'POST'});await changed({restored:true});toast(tr("同批关联资产已恢复"));}}catch(error){toast(error.message,true);}});
 function addDelete(container,kind,id){if(!container||container.querySelector('[data-trash-kind]'))return;const b=document.createElement('button');b.type='button';b.className='text-link danger-link asset-inline-delete';b.dataset.trashKind=kind;b.dataset.trashId=id;b.textContent=tr("删除");container.append(b);}
 function decorate(){
  document.querySelectorAll('#result-list [data-result]').forEach(row=>addDelete(row.querySelector('.card-more-popover')||row.querySelector('.result-buttons'),'results',row.dataset.result));
  for(const [root,selector,kind] of [['voice-list','[data-action="use-voice"]','voices'],['project-list','[data-action="use-project"]','projects'],['job-list','[data-action="detail"]','jobs'],['export-list','a[href*="/exports/"]','exports'],['recording-list','[data-voice-action="open-recording"]','recordings'],['processing-history','[data-voice-action="open-processing"]','audio_processing']])document.querySelectorAll('#'+root+' '+selector).forEach(control=>{const id=control.dataset.id||control.getAttribute('href')?.split('/exports/')[1]?.split('/')[0];addDelete(control.closest('.voice-card,.job-row,.workspace-history-row'),kind,id);});
  const tasks=$('task-archive-selected');if(tasks&&!$('task-delete-selected')){const b=document.createElement('button');b.id='task-delete-selected';b.type='button';b.className='secondary';b.textContent=tr("删除所选任务");b.onclick=()=>{const items=[...document.querySelectorAll('[data-job-select]:checked')].map(i=>({kind:'jobs',id:i.dataset.jobSelect}));if(!items.length)return toast(tr("请先勾选已结束任务"),true);preview(items);};tasks.after(b);}
  for(const [root,kind,label] of [['voice-list','voices',tr("批量管理音色")],['project-list','projects',tr("批量管理项目")],['export-list','exports',tr("批量管理导出")],['recording-list','recordings',tr("批量管理录音")],['processing-history','audio_processing',tr("批量管理处理记录")]]){const target=$(root);if(target&&!document.querySelector(`[data-assets-open="${kind}"]`)){const b=document.createElement('button');b.type='button';b.className='text-link asset-manage-link';b.dataset.assetsOpen=kind;b.textContent=label;target.before(b);}}
 }
 document.addEventListener('click',event=>{if(event.target.closest('[data-asset-retry]'))load();});
 let scheduled=false;new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;decorate();});}).observe(document.querySelector('.content'),{childList:true,subtree:true});
 window.assetUI={open,preview,refresh:load,context:()=>({kind:view.kind,deleted:view.deleted,book:view.book}),restoreContext:async context=>{if(!Object.keys(kinds).length)kinds=await api('/assets/kinds');view.kind=Object.hasOwn(kinds,context.kind)?context.kind:'results';view.deleted=!!context.trash;view.book=context.book||'';view.offset=0;view.selected.clear();await load();},restoreBatch:async id=>{await api('/assets/restore-batch/'+encodeURIComponent(id),{method:'POST'});await changed({restored:true});toast(tr('同批关联资产已恢复'));}};api('/assets/kinds').then(value=>{kinds=value;$('asset-kind').innerHTML=Object.entries(kinds).map(([id,name])=>`<option value="${id}">${e(tr(name))}</option>`).join('');}).catch(()=>{});decorate();
})();
