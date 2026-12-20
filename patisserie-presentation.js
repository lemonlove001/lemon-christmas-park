export const presentationModes = {
  bare:"裸蛋糕展示", plate:"餐盤展示", glass:"玻璃罩展示", gift:"禮盒包裝",
};

export function createPatisseriePresentation(layout,shapeOf) {
  const {plates,liners,containers}=layout.presentation;
  const bare={mode:"bare",asset:null};

  function valid(design,pick) {
    if(!pick || !Object.hasOwn(presentationModes,pick.mode))return false;
    if(pick.mode==="bare")return pick.asset===null;
    const spec=pick.mode==="plate"?plates[pick.asset]:containers[pick.asset];
    return Boolean(spec?.shapes?.includes(shapeOf(design)) && (pick.mode==="plate" || spec.mode===pick.mode));
  }

  function current(design) {
    if(design.presentation!==undefined)return valid(design,design.presentation)?design.presentation:bare;
    const legacy=[
      {mode:"gift",asset:design.packaging},
      {mode:"glass",asset:design.plate},
      {mode:"plate",asset:design.plate},
    ];
    return legacy.find(pick=>valid(design,pick))??bare;
  }

  function liner(design) {
    const asset=design.liner===undefined?design.plate:design.liner;
    return shapeOf(design)==="cupcake" && Object.hasOwn(liners,asset)?asset:null;
  }

  function choices(design,mode) {
    if(mode==="bare")return [bare];
    const ids=Object.keys(mode==="plate"?plates:containers);
    return ids.map(asset=>({mode,asset})).filter(pick=>valid(design,pick));
  }

  function unassembled(design) {
    if(design.presentation!==undefined)return [];
    const unsupported=[];
    if(design.plate && !liner(design) && !valid(design,{mode:"plate",asset:design.plate}) &&
      !valid(design,{mode:"glass",asset:design.plate}))unsupported.push(design.plate);
    if(design.packaging && !valid(design,{mode:"gift",asset:design.packaging}))unsupported.push(design.packaging);
    return unsupported;
  }

  return {valid,current,liner,choices,unassembled};
}
