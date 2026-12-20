const el=(tag,classes,text)=>{
  const node=document.createElement(tag);
  if(classes)node.className=classes;
  if(text)node.textContent=text;
  return node;
};
const button=(text,action,classes="storybook-button")=>{
  const control=el("button",classes,text);
  control.type="button";
  control.addEventListener("click",action);
  return control;
};

export function createWinterMemories({theaters,assets,status,play,ownsCg}) {
  const dialog=document.querySelector("#winter-memories-dialog");
  const stories=dialog.querySelector("#winter-memory-stories");
  const album=dialog.querySelector("#winter-memory-album");
  const count=dialog.querySelector("#winter-photo-count");
  const progress=el("progress","winter-photo-progress");
  progress.setAttribute("aria-label","紀念插畫收藏進度");
  count.after(progress);
  const collection=document.querySelector("#winter-memories-open");
  const enlarge=document.querySelector("#winter-cg-dialog");
  const largeImage=enlarge.querySelector("img");
  const downloadButton=enlarge.querySelector("#winter-cg-download");
  const error=enlarge.querySelector("[role=status]");
  const availableArt=Object.entries(assets.cg).filter(([,cg])=>!cg.reserved);
  let focusAfterEnlarge, viewed;

  function view(cg,opener){
    focusAfterEnlarge=opener;
    viewed=cg;
    enlarge.querySelector("h2").textContent=cg.title;
    largeImage.hidden=false;
    largeImage.alt=cg.title;
    error.textContent="";
    largeImage.src=cg.path;
    downloadButton.disabled=false;
    enlarge.showModal();
  }

  downloadButton.addEventListener("click",async()=>{
    const cg=viewed;
    downloadButton.disabled=true;
    try{
      const response=await fetch(cg.original);
      if(!response.ok)throw new Error("Original artwork unavailable");
      const blob=await response.blob();
      if(viewed===cg)download(blob,cg.code+".png");
    }catch{
      if(viewed===cg)error.textContent="原始插畫下載失敗，請再試一次。";
    }finally{
      if(viewed===cg)downloadButton.disabled=false;
    }
  });
  largeImage.addEventListener("error",()=>{
    largeImage.hidden=true;
    error.textContent="插畫預覽暫時無法顯示。";
  });
  enlarge.addEventListener("close",()=>{
    viewed=null;
    largeImage.removeAttribute("src");
    focusAfterEnlarge?.focus();
  });

  function open(){
    const unlocked=theaters.filter(book=>status(book).unlocked);
    const owned=availableArt.filter(([id])=>ownsCg(id));
    count.textContent="已收藏 "+owned.length+"/"+availableArt.length;
    progress.max=availableArt.length;
    progress.value=owned.length;
    stories.replaceChildren(...unlocked.map(book=>{
      const state=status(book);
      const name=(state.completed?"重讀：":"閱讀：")+book.title;
      return button(name,()=>{
        dialog.close();
        void play(book);
      });
    }));
    if(!unlocked.length)stories.append(el("p","","造訪各個場景，發現居民的冬日故事。"));
    album.replaceChildren(...owned.map(([,cg])=>{
      const tile=button("",()=>view(cg,tile),"storybook-button winter-photo");
      const image=el("img");
      image.loading="lazy";
      image.decoding="async";
      image.alt="";
      image.addEventListener("error",()=>{image.hidden=true;});
      image.src=cg.thumb;
      tile.append(image,el("span","",cg.title));
      return tile;
    }));
    if(!owned.length)album.append(el("p","","讀完有紀念插畫的冬日故事，就能在這裡收藏。"));
    dialog.showModal();
  }

  collection.hidden=false;
  collection.addEventListener("click",open);
}
import {download} from "./magic-reference.js";

