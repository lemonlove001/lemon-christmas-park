const el=(tag,className,text)=>{
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text)node.textContent=text;
  return node;
};
const decoration=(classes,text)=>{
  const item=el("span",classes,text);
  item.setAttribute("aria-hidden","true");
  return item;
};

function addArt(host,path,className){
  if(!path)return null;
  const image=el("img",className);
  image.alt="";
  image.draggable=false;
  image.addEventListener("error",()=>image.remove(),{once:true});
  host.append(image);
  image.src=path;
  return image;
}

function postalArt(art,reading,theme){
  art.querySelector(".postal-envelope-layers")?.remove();
  reading.querySelector(".postal-paper-art")?.remove();
  art.classList.remove("postal-svg-ready");
  if(!theme)return;
  const shared="assets/story/letters/shared/";
  const layers=decoration("postal-envelope-layers");
  art.append(layers);
  const pieces=[
    ["flap-open","envelope_flap_open.svg"],["back","envelope_back.svg"],["liner","envelope_liner.svg"],
    ["front","envelope_front.svg"],["flap-closed","envelope_flap_closed.svg"]
  ];
  const essential=pieces.map(([role,file])=>addArt(layers,shared+file,"postal-layer postal-layer-"+role));
  Promise.all(essential.map(image=>image.decode())).then(()=>{
    if(art.contains(layers))art.classList.add("postal-svg-ready");
  }).catch(()=>{});
  const slip=decoration("postal-slip");
  addArt(slip,shared+"paper_corner_gold.svg","postal-slip-corner");
  layers.append(slip);
  addArt(layers,shared+"paper_corner_gold.svg","postal-layer-filigree");
  addArt(layers,theme.corner,"postal-envelope-corner");
  const wax=decoration("postal-wax","✦");
  addArt(wax,theme.seal,"postal-wax-art")?.decode().then(()=>wax.classList.add("has-wax-art")).catch(()=>{});
  layers.append(wax);
  addArt(layers,shared+"sparkle.svg","postal-envelope-sparkle");

  const paperArt=decoration("postal-paper-art");
  addArt(paperArt,shared+"paper_corner_gold.svg","postal-paper-gold");
  addArt(paperArt,shared+"snowflake_postmark.svg","postal-paper-stamp");
  addArt(paperArt,theme.corner,"postal-paper-floral");
  addArt(paperArt,shared+"gold_divider.svg","postal-paper-divider");
  reading.prepend(paperArt);
}

let nextInstance=0;
export function createLetterReader() {
  const instance="letter-reader-"+(++nextInstance);
  const envelope=el("div","letter-envelope");
  const open=el("button","letter-envelope-button");
  open.type="button";
  open.setAttribute("aria-describedby",instance+"-hint");
  const art=el("span","letter-envelope-art");
  art.setAttribute("aria-hidden","true");
  const ribbon=decoration("letter-envelope-ribbon");
  const fold=decoration("letter-envelope-fold");
  const seal=decoration("letter-envelope-seal","✦");
  art.append(decoration("letter-envelope-back"),decoration("letter-envelope-peek"),decoration("letter-envelope-pocket"),fold,ribbon,seal);
  open.append(art);
  const hint=el("p","letter-envelope-hint");
  hint.id=instance+"-hint";
  envelope.append(open,hint);

  const paper=el("section","letter-reader");
  paper.setAttribute("aria-labelledby",instance+"-title");
  const reading=el("article","letter-paper");
  reading.setAttribute("aria-label","信件正文");
  reading.tabIndex=0;
  const footer=el("div","letter-actions");
  const sparkles=el("div","letter-sparkles");
  sparkles.setAttribute("aria-hidden","true");
  sparkles.append(...["✦","✧","✦","✧","✦","✧"].map(glyph=>decoration("",glyph)));
  paper.append(reading,footer,sparkles);
  let pending;

  function cancel(){
    if(!pending)return;
    clearTimeout(pending.timer);
    pending.resolve(false);
    pending=null;
  }
  function wait(milliseconds){
    if(matchMedia("(prefers-reduced-motion: reduce)").matches)return Promise.resolve(true);
    return new Promise(resolve=>{
      const timer=setTimeout(()=>{pending=null;resolve(true);},milliseconds);
      pending={timer,resolve};
    });
  }
  function reset(){
    cancel();
    envelope.hidden=paper.hidden=true;
    envelope.dataset.phase="ready";
    paper.dataset.phase="reading";
    open.disabled=false;
  }
  reset();
  return {
    envelope,paper,reset,
    configure(letter,{onOpen,actions,opened=false}){
      reset();
      envelope.dataset.letterId=paper.dataset.letterId=letter.id;
      envelope.dataset.opened=String(opened);
      for(const node of [envelope,paper]){
        for(const name of ["paper","ivory","gold","rose","ink","wax"]) {
          node.style.removeProperty("--letter-"+name);
          if(letter.theme?.[name])node.style.setProperty("--letter-"+name,letter.theme[name]);
        }
      }
      open.setAttribute("aria-label",letter.envelope?.label??"拆開信封");
      hint.textContent=letter.envelope?.hint??"輕觸信封開啟信件";
      ribbon.hidden=letter.envelope?.ribbon===false;
      seal.hidden=letter.seal===false;
      seal.textContent=letter.seal?.mark??"✦";
      open.onclick=onOpen;
      const title=el("h3","letter-paper-title",letter.title);
      title.id=instance+"-title";
      const recipient=letter.recipient?el("h4","letter-recipient",letter.recipient):null;
      const paragraphs=letter.paragraphs.map(text=>el("p","",text));
      const signature=el("div","letter-signature");
      const sign=letter.signature?.length?letter.signature:letter.sender?[letter.sender]:[];
      signature.append(...sign.map(text=>el("p","",text)));
      reading.replaceChildren(decoration("letter-paper-ornament","⋄ ✦ ⋄"),title,...(recipient?[recipient]:[]),...paragraphs,signature);
      if(letter.postscript)reading.append(el("p","letter-postscript",letter.postscript));
      for(const node of [envelope,paper]){
        node.classList.toggle("postal-themed",Boolean(letter.art));
        if(letter.art)node.dataset.paperStyle=letter.art.paperStyle??"classic";
        else delete node.dataset.paperStyle;
      }
      postalArt(art,reading,letter.art);
      footer.replaceChildren(...actions.map(action=>{
        const button=el("button",action.primary?"storybook-button storybook-primary":"storybook-button",action.label);
        button.type="button";
        button.addEventListener("click",action.onActivate);
        return button;
      }));
    },
    showEnvelope(visible){
      envelope.hidden=!visible;
      if(visible){
        envelope.dataset.phase="ready";
        open.disabled=false;
      }
    },
    async unfold(animate){
      open.disabled=true;
      envelope.dataset.opened="true";
      envelope.dataset.phase="opening";
      return animate?wait(1030):true;
    },
    showPaper({focus=false}={}){
      const returning=paper.hidden;
      envelope.hidden=true;
      paper.hidden=false;
      paper.dataset.phase="reading";
      for(const button of footer.children)button.disabled=false;
      if(returning)reading.scrollTop=0;
      if(focus)reading.focus({preventScroll:true});
    },
    hidePaper(){paper.hidden=true;},
    async leave(){
      for(const button of footer.children)button.disabled=true;
      paper.dataset.phase="leaving";
      return wait(380);
    }
  };
}
