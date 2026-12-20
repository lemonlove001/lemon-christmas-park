const clamp = (value, low, high) => Math.max(low,Math.min(high,value));
const wrap = angle => Math.atan2(Math.sin(angle),Math.cos(angle));

export const fruitCircles = (fruit,radius,angle=0) => fruit.shapes.map(({x,y,r})=>({
  x:radius*(x*Math.cos(angle)-y*Math.sin(angle)),
  y:radius*(x*Math.sin(angle)+y*Math.cos(angle)),
  r:radius*r,
}));

export function createFruitPhysics(model, Matter, initial, onEvent=()=>{}) {
  const {Engine, World, Composite, Bodies, Body, Sleeping, Events}=Matter;
  const {world,physics,timing,miracle}=model.config;
  const run=structuredClone(initial);
  const engine=Engine.create({enableSleeping:true,gravity:{x:0,y:physics.gravity,scale:.001},
    positionIterations:physics.positionIterations,velocityIterations:physics.velocityIterations});
  const bodies=new Map(), contacts=[];
  let ended=false, aimed=run.x;
  const wall=72;
  const wallHeight=world.floor-world.top+wall;
  World.add(engine.world,[
    Bodies.rectangle(world.left-wall/2,world.top+wallHeight/2,wall,wallHeight,{isStatic:true}),
    Bodies.rectangle(world.right+wall/2,world.top+wallHeight/2,wall,wallHeight,{isStatic:true}),
    Bodies.rectangle(world.width/2,world.floor+wall/2,world.width+wall,wall,{isStatic:true}),
  ]);

  function spawn({id=crypto.randomUUID(),level,x,y,angle=model.byLevel(level).rotation,vx=0,vy=0,spin=0,grace=0,sleep=false}) {
    const spec=model.byLevel(level), radius=model.radius(level);
    const options={restitution:physics.restitution,friction:physics.friction,frictionStatic:physics.frictionStatic,
      frictionAir:physics.air,density:physics.density,sleepThreshold:physics.sleep};
    const parts=fruitCircles(spec,radius).map(part=>Bodies.circle(x+part.x,y+part.y,part.r,options,32));
    const body=parts.length===1?parts[0]:Body.create({...options,parts});
    if(parts.length>1) Body.setCentre(body,{x,y});
    Body.setAngle(body,angle);
    Body.setVelocity(body,{x:vx,y:vy});
    Body.setAngularVelocity(body,spin);
    if(sleep) Sleeping.set(body,true);
    body.fruit={id,level,grace};
    bodies.set(id,body);
    World.add(engine.world,body);
    return body;
  }

  function extents(level,angle) {
    const parts=fruitCircles(model.byLevel(level),model.radius(level),angle);
    return {left:Math.min(...parts.map(c=>c.x-c.r)),right:Math.max(...parts.map(c=>c.x+c.r)),
      top:Math.min(...parts.map(c=>c.y-c.r)),bottom:Math.max(...parts.map(c=>c.y+c.r))};
  }

  function aim(x) {
    const edge=extents(run.current,model.byLevel(run.current).rotation);
    aimed=clamp(x,world.left-edge.left+1,world.right-edge.right-1);
  }

  for(const saved of run.bodies) spawn(saved);
  aim(aimed);
  const catchContacts = ({pairs}) => {
    for(const pair of pairs) {
      const a=pair.bodyA.parent, b=pair.bodyB.parent;
      if(a!==b && a.fruit && b.fruit && a.fruit.level===b.fruit.level) contacts.push([a,b]);
    }
  };
  Events.on(engine,"collisionStart collisionActive",catchContacts);

  function drop() {
    if(ended || run.cooldown>0) return false;
    spawn({level:run.current,x:aimed,y:world.dropY,grace:timing.dropGraceMs});
    run.stats.highest=Math.max(run.stats.highest,run.current);
    run.current=run.next;
    run.next=model.select(run);
    run.cooldown=timing.cooldownMs;
    aim(aimed);
    return true;
  }

  function merge(a,b) {
    const current=model.byLevel(a.fruit.level);
    const next=model.config.fruits.find(fruit=>fruit.id===current.next);
    const x=(a.position.x+b.position.x)/2, y=(a.position.y+b.position.y)/2;
    const vx=clamp((a.velocity.x+b.velocity.x)*physics.mergeVelocity/2,-physics.maxMergedSpeed,physics.maxMergedSpeed);
    const vy=clamp((a.velocity.y+b.velocity.y)*physics.mergeVelocity/2,-physics.maxMergedSpeed,physics.maxMergedSpeed);
    const biggest=current.level===model.levels.length;
    for(const body of [a,b]) {
      bodies.delete(body.fruit.id);
      Composite.remove(engine.world,body);
    }
    if(biggest) {
      run.stats.miracles++;
      run.stats.score+=miracle.score;
    } else {
      const edge=extents(next.level,next.rotation);
      const body=spawn({level:next.level,x:clamp(x,world.left-edge.left+1,world.right-edge.right-1),
        y:clamp(y,world.top-edge.top+1,world.floor-edge.bottom-1),vx,vy,grace:timing.mergeGraceMs});
      body.fruit.born=engine.timing.timestamp;
      run.stats.highest=Math.max(run.stats.highest,next.level);
      run.stats.merged[next.level-1]++;
      run.stats.score+=next.score;
    }
    run.chain=run.comboTime>0 ? run.chain+1 : 1;
    run.comboTime=timing.comboMs;
    run.stats.combo=Math.max(run.stats.combo,run.chain);
    onEvent({type:"merge",x,y,level:next?.level??current.level,score:biggest?miracle.score:next.score,miracle:biggest,chain:run.chain});
  }

  function step() {
    if(ended)return;
    const ms=physics.stepMs;
    run.cooldown=Math.max(0,run.cooldown-ms);
    run.comboTime=Math.max(0,run.comboTime-ms);
    contacts.length=0;
    Engine.update(engine,ms);
    const used=new Set();
    for(const [a,b] of contacts) {
      if(used.has(a)||used.has(b))continue;
      used.add(a);used.add(b);
      merge(a,b);
    }
    let over=false, unsafe=false;
    for(const body of bodies.values()) {
      const {x,y}=body.position;
      const edge=extents(body.fruit.level,body.angle);
      const escaped=x+edge.right<world.left || x+edge.left>world.right || y+edge.top>world.floor || y<world.top;
      // The solver can leave a small penetration when a merge creates a larger fruit against glass.
      // Project it back inside the analytic bounds and discard velocity towards the glass only.
      const correctedX=clamp(x,world.left-edge.left,world.right-edge.right);
      const correctedY=Math.min(y,world.floor-edge.bottom);
      if(!escaped && (Math.abs(correctedX-x)>.45 || y-correctedY>.45)){
        Body.setPosition(body,{x:correctedX,y:correctedY});
        Body.setVelocity(body,{x:correctedX<x?Math.min(0,body.velocity.x):correctedX>x?Math.max(0,body.velocity.x):body.velocity.x,
          y:correctedY<y?Math.min(0,body.velocity.y):body.velocity.y});
      }
      body.fruit.grace=Math.max(0,body.fruit.grace-ms);
      if(body.fruit.grace===0 && y+edge.top<world.warningY)over=true;
      if(escaped)unsafe=true;
    }
    if(over && run.overflow===0)onEvent({type:"warning"});
    run.overflow=over?Math.min(timing.overflowMs,run.overflow+ms):0;
    if(unsafe || run.overflow>=timing.overflowMs) {
      ended=true;
      onEvent({type:"end"});
    }
  }

  function snapshot() {
    return {...run,x:aimed,savedAt:new Date().toISOString(),stats:structuredClone(run.stats),
      bodies:[...bodies.values()].map(body=>({id:body.fruit.id,level:body.fruit.level,x:body.position.x,y:body.position.y,
        angle:wrap(body.angle),vx:body.velocity.x,vy:body.velocity.y,spin:body.angularVelocity,
        grace:body.fruit.grace,sleep:body.isSleeping}))};
  }

  function destroy() {
    Events.off(engine);
    Composite.clear(engine.world,false,true);
    Engine.clear(engine);
    bodies.clear();
  }

  return {drop,step,aim,snapshot,destroy,bodies,run,get x(){return aimed;},get time(){return engine.timing.timestamp;},
    get ended(){return ended;}};
}
