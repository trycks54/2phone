// Velocities at the app boundary are CSS pixels/ms. Matter uses pixels
// per 60 Hz tick. Run fixed steps even on 120 Hz and throttled displays.
function createMotion(render){
  const {Engine,Composite,Bodies,Body}=Matter;
  const engine=Engine.create({gravity:{x:0,y:0}});
  const step=1000/60;
  let frame,body;
  function stop(){
    cancelAnimationFrame(frame);
    Composite.clear(engine.world,false);
    Engine.clear(engine);
    body=null;
  }
  function run({x,y,vx,vy,radius,transfer,finish,bounds,offline}){
    stop();
    const w=innerWidth,h=innerHeight;
    const damping=transfer ? .085 : .12;
    body=Bodies.rectangle(x,y,2*radius,2*radius,{
      frictionAir:damping,friction:0,restitution:.38,inertia:Infinity
    });
    Composite.add(engine.world,body);
    if(!transfer && !bounds){
      // Allow transparent padding beyond the bezel but keep a grip on screen.
      const wall={isStatic:true,friction:0,restitution:.38};
      Composite.add(engine.world,[
        Bodies.rectangle(-50,h/2,100,h+200,wall),
        Bodies.rectangle(w+50,h/2,100,h+200,wall),
        Bodies.rectangle(w/2,-50,w+200,100,wall),
        Bodies.rectangle(w/2,h+50,w+200,100,wall)
      ]);
    }
    Body.setVelocity(body,{x:vx*step,y:vy*step});
    let previous=performance.now(),elapsed=0,crossed=false;
    function tick(now){
      elapsed+=Math.min(80,Math.max(0,now-previous));
      previous=now;
      while(elapsed>=step){
        Engine.update(engine,step);
        elapsed-=step;
        const p=body.position,v=body.velocity;
        if(!crossed && !bounds && offline) bounds=offline();
        if(bounds){
          transfer=null;
          const bx=Math.max(bounds.minX,Math.min(bounds.maxX,p.x));
          const by=Math.max(bounds.minY,Math.min(bounds.maxY,p.y));
          if(bx!==p.x || by!==p.y){
            const vx=bx===p.x?v.x:-.48*v.x;
            const vy=by===p.y?v.y:-.48*v.y;
            Body.setPosition(body,{x:bx,y:by});
            Body.setVelocity(body,{x:vx,y:vy});
          }
        }
        if(transfer && !crossed && (p.x<=0 || p.x>=w || p.y<=0 || p.y>=h)){
          const horizontal=p.x<=0 || p.x>=w;
          const speed=Math.hypot(v.x,v.y);
          crossed=transfer({
            x:horizontal?Number(p.x<=0):Math.max(0,Math.min(1,p.x/w)),
            y:horizontal?Math.max(0,Math.min(1,p.y/h)):Number(p.y<=0),
            dx:v.x/speed,dy:v.y/speed,speed:speed/step
          });
          if(!crossed) transfer=null;
          else {
            // Clear the outgoing image promptly even on a barely successful throw.
            body.frictionAir=0;
            if(speed<step) Body.setVelocity(body,{x:v.x*step/speed,y:v.y*step/speed});
          }
        }
      }
      const p=body.position;
      render(p.x,p.y);
      const outside=p.x < -radius*3 || p.x>w+radius*3 || p.y < -radius*3 || p.y>h+radius*3;
      if((crossed && outside) || body.speed<.35){
        if(!crossed){
          const target=bounds?[p.x,p.y]:[Math.max(radius,Math.min(w-radius,p.x)),Math.max(radius,Math.min(h-radius,p.y))];
          render(...target);
        }
        stop();
        finish(crossed);
      }else frame=requestAnimationFrame(tick);
    }
    render(x,y);
    frame=requestAnimationFrame(tick);
  }
  return {run,stop};
}
