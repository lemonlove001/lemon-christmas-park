let matterPromise;
const imageCache = new Map();

function loadMatter() {
  if (globalThis.Matter) return Promise.resolve(globalThis.Matter);
  matterPromise ??= new Promise((resolve,reject) => {
    const script=document.createElement("script");
    script.src=new URL("./vendor/matter-0.20.0.min.js",import.meta.url);
    script.onload=()=>resolve(globalThis.Matter);
    script.onerror=()=>{script.remove();matterPromise=null;reject(new Error("水果物理引擎載入失敗，請再試一次。"));};
    document.head.append(script);
  });
  return matterPromise;
}

function decode(path) {
  if (!imageCache.has(path)) {
    const image=new Image();
    image.src="./"+path;
    imageCache.set(path,image.decode().then(()=>image).catch(error=>{imageCache.delete(path);throw error;}));
  }
  return imageCache.get(path);
}

export async function preloadGraphics(config) {
  const [Matter,glass,...sprites]=await Promise.all([loadMatter(),decode(config.container),...config.fruits.map(f=>decode(f.image)),decode(config.background)]);
  return {Matter,glass,sprites};
}

export function makeFruitRenderer(canvas,model,{glass,sprites}) {
  const ctx=canvas.getContext("2d");
  const {world}=model.config;
  const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
  const glitter=["#f4cf81","#ffedbe","#e8aabe","#e4bdf2","#b8dec2"];
  const effects=[];
  let width=0,height=0;

  function size() {
    const bounds=canvas.getBoundingClientRect(), scale=Math.min(devicePixelRatio||1,2,840/Math.max(1,bounds.width));
    if(bounds.width===0 || bounds.height===0)return;
    width=Math.max(1,Math.round(bounds.width*scale));
    height=Math.max(1,Math.round(bounds.height*scale));
    if(canvas.width!==width || canvas.height!==height){canvas.width=width;canvas.height=height;}
  }

  function renderFruit(level,x,y,angle,scale=1,alpha=1) {
    const fruit=model.byLevel(level), radius=model.radius(level)*scale, a=fruit.artwork;
    ctx.save();
    ctx.globalAlpha=alpha;
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.drawImage(sprites[level-1],radius*a.x,radius*a.y,radius*a.width,radius*a.height);
    ctx.restore();
  }

  function drawGlassFront() {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,67,world.width,62);
    ctx.rect(0,129,world.left+3,346);
    ctx.rect(world.right-3,129,world.width-world.right+3,346);
    ctx.rect(0,466,world.width,world.height-466);
    ctx.clip();
    ctx.drawImage(glass,0,0,world.width,world.height);
    ctx.restore();
  }

  function line(x1,y1,x2,y2,color,pattern) {
    ctx.beginPath();ctx.setLineDash(pattern);
    ctx.strokeStyle=color;ctx.lineWidth=2;
    ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
    ctx.setLineDash([]);
  }

  function sparkles(time) {
    while(effects.length && time-effects[0].at>760)effects.shift();
    for(const effect of effects) {
      const progress=Math.max(0,(time-effect.at)/760);
      const alpha=1-progress;
      if(alpha<=0)continue;
      const y=effect.y-(reducedMotion.matches?0:27*progress);
      ctx.save();
      ctx.globalAlpha=alpha;
      ctx.fillStyle="#84495e";ctx.strokeStyle="#fff2db";ctx.lineWidth=3;
      ctx.font="bold 20px system-ui,sans-serif";ctx.textAlign="center";
      ctx.strokeText("+"+effect.score,effect.x,y);
      ctx.fillText("+"+effect.score,effect.x,y);
      if(effect.chain>1){
        ctx.font="bold 13px system-ui,sans-serif";
        ctx.strokeText("COMBO ×"+effect.chain,effect.x,y-19);
        ctx.fillText("COMBO ×"+effect.chain,effect.x,y-19);
      }
      if(!reducedMotion.matches) {
        const n=effect.miracle?11:6;
        for(let i=0;i<n;i++) {
          const a=i*Math.PI*2/n,d=15+progress*(effect.miracle?65:34);
          ctx.fillStyle=effect.miracle?glitter[i%2]:glitter[(i+effect.level)%glitter.length];
          ctx.font=(effect.miracle&&i===0?"20":"13")+"px system-ui";
          ctx.fillText(i===0&&effect.miracle?"♛":i%2?"✧":"✦",effect.x+Math.cos(a)*d,effect.y+Math.sin(a)*d);
        }
      }
      ctx.restore();
    }
  }

  function draw(physics,guide) {
    if(!width || !height)return;
    ctx.setTransform(width/world.width,0,0,height/world.height,0,0);
    ctx.clearRect(0,0,world.width,world.height);
    ctx.drawImage(glass,0,0,world.width,world.height);
    for(const body of physics.bodies.values()){
      const age=physics.time-(body.fruit.born??-1000);
      const pulse=age<190&&!reducedMotion.matches ? 1+.085*Math.sin(Math.PI*age/190) : 1;
      renderFruit(body.fruit.level,body.position.x,body.position.y,body.angle,pulse);
    }
    drawGlassFront();
    line(world.left+5,world.warningY,world.right-5,world.warningY,physics.run.overflow>0?"#a94463":"#a56271",[5,7]);
    if(!physics.ended){
      if(guide) line(physics.x,world.dropY+8,physics.x,world.floor-10,"rgba(136,87,113,.50)",[4,7]);
      renderFruit(physics.run.current,physics.x,world.previewY,model.byLevel(physics.run.current).rotation,1,physics.run.cooldown>0?.58:1);
    }
    sparkles(physics.time);
  }

  return {size,draw,burst(event,time){effects.push({...event,at:time});}};
}
