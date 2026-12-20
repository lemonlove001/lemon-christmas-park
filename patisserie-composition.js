function sprite(asset,at,w,frameRatio,anchor=asset.anchor,extra={}) {
  const h=w*asset.height/asset.width*frameRatio*(extra.depth??1);
  return {asset,x:at[0]-anchor[0]*w,y:at[1]-anchor[1]*h,w,h,anchor,...extra};
}

function assemblyLayer(asset,part) {
  return {...asset,id:asset.id+"_"+part,path:"assets/minigames/patisserie/assembly/"+asset.id+"_"+part+".webp"};
}

export function spriteBounds(sprites,frameRatio) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const layer of sprites) {
    const {x,y,w,h,anchor:[ax,ay],item,clip}=layer;
    const angle=(item?.angle??0)*Math.PI/180;
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const px=x+ax*w,py=y+ay*h;
    for(const [cx,cy] of clip??[[0,0],[1,0],[1,1],[0,1]]) {
      const dx=(cx-ax)*w*(item?.flip?-1:1),dy=(cy-ay)*h/frameRatio;
      const sx=px+dx*cos-dy*sin,sy=py+(dx*sin+dy*cos)*frameRatio;
      left=Math.min(left,sx);right=Math.max(right,sx);top=Math.min(top,sy);bottom=Math.max(bottom,sy);
    }
  }
  return {left,right,top,bottom};
}

function transform(layer,scale,from,to) {
  return {...layer,x:to[0]+(layer.x-from[0])*scale,y:to[1]+(layer.y-from[1])*scale,w:layer.w*scale,h:layer.h*scale};
}

export function composePatisserie(model,design,variant) {
  const {layout,assets,presentation}=model;
  const frameRatio=layout.frame[0]/layout.frame[1];
  const settings=layout.workbench;
  const shape=model.shapeOf(design);
  const config=layout.presentation;
  const editing=variant==="workbench";
  const pick=editing?{mode:"bare",asset:null}:presentation.current(design);
  const linerId=presentation.liner(design);
  const plate=pick.mode==="plate"?assets.get(pick.asset):null;
  const support=plate && config.plates[plate.id];
  // A support raises the point of contact. It never changes recipe coordinates.
  let [x,y]=editing?settings.anchor:config.contact;
  let width=settings.widths[shape];
  const supports=[];
  if(support){
    width*=support.dessertScale??1;
    const breadth=width*(support.widths?.[shape]??support.width);
    const h=breadth*plate.height/plate.width*frameRatio*(support.depth??1);
    if(support.foot)y=support.foot-h*(.98-support.contact[1]);
    supports.push(sprite(plate,[x,y],breadth,frameRatio,support.contact,{part:"support",depth:support.depth}));
  }
  const asset=model.displayAsset(design);
  const cut=linerId && config.cupcakeCuts[asset.id];
  const body=sprite(asset,[x,y],width,frameRatio,[.5,layout.bodyContact[shape]],{
    body:true,clip:cut?[[0,0],[1,0],...cut.map(([px,py])=>[px,py-.012]).reverse()]:undefined,
  });
  const local=([px,py])=>[body.x+px*body.w,body.y+py*body.h];
  const dessert=[body];

  if(cut) {
    const liner=assets.get(linerId),spec=config.liners[linerId];
    const breadth=body.w*spec.width,h=breadth*liner.height/liner.width*frameRatio;
    // The scalloped front lip meets the trimmed cake exactly where the old gold edge was.
    const middle=cut.reduce((best,p)=>Math.abs(p[0]-.5)<Math.abs(best[0]-.5)?p:best,cut[0])[1];
    const rim=local([.5,middle-.021])[1];
    const floor=rim+(spec.base-spec.mouth)*h;
    const anchor=[.5,spec.base];
    dessert.unshift(sprite(assemblyLayer(liner,"back"),[x,floor],breadth,frameRatio,anchor,{part:"liner-back"}));
    dessert.push(sprite(assemblyLayer(liner,"front"),[x,floor],breadth,frameRatio,anchor,{part:"liner-front"}));
  }

  for(const item of model.ordered(design)) {
    const decoration=assets.get(item.asset);
    let w=body.w*decoration.default_width_ratio*item.scale*(layout.decorationWidths[shape]??1);
    if(decoration.tags.includes("medallion"))w*=layout.decorationWidths.medallion;
    if(decoration.id.endsWith("_swag"))w*=layout.decorationWidths.swag;
    const [ax,ay]=decoration.anchor;
    const contact=item.zone==="side"?[ax,.51]:decoration.category==="toppers"?[ax,.95]:
      ["piping","sweets","decorations"].includes(decoration.category)?[ax,.68]:[ax,ay];
    dessert.push(sprite(decoration,local([item.x,item.y]),w,frameRatio,contact,{item}));
  }

  const layers=[...supports,...dessert];
  const bounds=spriteBounds(layers,frameRatio);
  const [minX,minY,maxX,maxY]=config.dessertSafe;
  const displayScale=editing?1:Math.min(1,(maxX-minX)/(bounds.right-bounds.left),(maxY-minY)/(bounds.bottom-bounds.top));
  const oldContact=[x,y];
  const displayContact=editing?oldContact:[
    Math.max(minX+(x-bounds.left)*displayScale,Math.min(maxX-(bounds.right-x)*displayScale,x)),
    Math.max(minY+(y-bounds.top)*displayScale,Math.min(maxY-(bounds.bottom-y)*displayScale,y)),
  ];
  const adjusted=layers.map(layer=>transform(layer,displayScale,oldContact,displayContact));
  const container=config.containers[pick.asset], background=variant==="card"?null:assets.get("workbench");
  const unassembled=editing?[]:presentation.unassembled(design);
  const legacyNotice=unassembled.length?"這份舊作品原選用的"+unassembled.map(id=>assets.get(id).name).join("、")+"需要更換適用的組裝素材。":"";
  const frame=(sprites,problem=legacyNotice)=> {
    const shown=sprites.find(layer=>layer.body);
    return {sprites,body:shown,bodyToFrame:([px,py])=>[shown.x+px*shown.w,shown.y+py*shown.h],background,problem};
  };
  if(!container || editing)return frame(adjusted);
  const pkg=assets.get(pick.asset),frameSpec=config.packagingFrame;
  const pkgWidth=Math.min(container.width,frameSpec.widthLimit,frameSpec.heightLimit/(pkg.height/pkg.width*frameRatio));
  const back=sprite(pkg,[.5,frameSpec.foot],pkgWidth,frameRatio,[.5,.98],{part:"container-back"});
  const front={...back,asset:assemblyLayer(pkg,"front"),part:"container-front"};
  const [lx,ty,rx,by]=container.inside;
  const [cx,cy]=container.floor;
  const floor=[back.x+cx*back.w,back.y+cy*back.h];
  const lower=Math.max(0,bounds.bottom-y);
  const scale=Math.min(1,
    (cx-lx)*back.w/Math.max(.001,x-bounds.left),
    (rx-cx)*back.w/Math.max(.001,bounds.right-x),
    (by-ty)*back.h/(y-bounds.top+lower)
  );
  if(scale<container.minimum){
    return frame(adjusted,pkg.name+"的空間不足。請選更寬高的包裝，或改用餐盤展示。");
  }
  const contact=[floor[0],floor[1]-Math.min(lower*scale,back.h*.035)];
  return frame([back,...dessert.map(layer=>transform(layer,scale,oldContact,contact)),front],"");
}
