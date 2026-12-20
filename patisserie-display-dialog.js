import {art,button,el} from "./festival-art.js";
import {createPatisserieBoard} from "./patisserie-board.js";
import {presentationModes} from "./patisserie-presentation.js";

export function openPatisserieDisplay(model,design,commit) {
  const dialog=el("dialog","detail-dialog pastry-display");
  dialog.setAttribute("aria-label","甜點擺盤與包裝");
  const header=el("header","collection-dialog-header",el("h2","","甜點擺盤與包裝"));
  const close=button("×",()=>dialog.close());
  close.className="collection-dialog-close";
  close.setAttribute("aria-label","關閉擺盤與包裝");
  header.append(close);
  const board=createPatisserieBoard(model,{},"showcase");
  const modes=el("div","pastry-display-modes");
  const choices=el("div","pastry-display-choices");
  const status=el("p","pastry-display-status");
  status.setAttribute("role","status");
  const start=model.presentation.current(design);
  let pick=start,busy=false,problem="";
  const apply=button("套用設定",async()=>{
    if(busy || problem || !pick)return;
    if(pick.mode===start.mode && pick.asset===start.asset && design.presentation!==undefined) {
      dialog.close();return;
    }
    busy=true;
    draw();
    try {
      await commit(pick);
      if(dialog.open)dialog.close();
    } catch(error) {
      if(dialog.open)status.textContent=error.message;
    } finally {
      busy=false;
      apply.disabled=Boolean(problem || !pick);
    }
  },true);

  const controls=Object.entries(presentationModes).map(([mode,label])=>{
    const node=button(label,()=>{
      const candidates=model.presentation.choices(design,mode);
      pick=candidates.find(option=>option.asset===start.asset)??candidates[0]??{mode,asset:null};
      draw();
    });
    node.dataset.mode=mode;
    return node;
  });
  modes.append(...controls);

  function draw() {
    const candidates=model.presentation.choices(design,pick.mode);
    const valid=model.presentation.valid(design,pick);
    for(const node of controls) {
      node.setAttribute("aria-pressed",String(node.dataset.mode===pick.mode));
      node.disabled=busy;
    }
    const selectedKey=document.activeElement?.dataset?.presentationAsset;
    choices.replaceChildren(...candidates.filter(entry=>entry.asset).map(entry=>{
      const asset=model.assets.get(entry.asset);
      const option=button(asset.name,()=>{pick=entry;draw();});
      option.setAttribute("aria-label",asset.name);
      option.setAttribute("aria-pressed",String(entry.asset===pick.asset));
      option.dataset.presentationAsset=entry.asset;
      option.prepend(art(asset.path,"",""));
      option.disabled=busy;
      return option;
    }));
    choices.hidden=choices.childElementCount===0;
    if(selectedKey && !busy)[...choices.children].find(node=>node.dataset.presentationAsset===selectedKey)?.focus({preventScroll:true});
    const preview={...design,presentation:valid?pick:{mode:"bare",asset:null}};
    board.refresh(preview);
    problem=valid?board.viewport.dataset.presentationIssue:"這個甜點造型沒有相容的展示素材，請選另一種展示方式。";
    status.textContent=problem||"";
    apply.disabled=busy||Boolean(problem);
  }

  dialog.append(header,el("div","pastry-display-body",board.viewport,modes,choices,status),
    el("footer","pastry-display-actions",button("取消",()=>dialog.close()),apply));
  dialog.addEventListener("close",()=>{board.destroy();dialog.remove();},{once:true});
  document.body.append(dialog);
  draw();
  dialog.showModal();
}

