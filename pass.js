'use strict';
const $ = s => document.querySelector(s);
const piece = $('#piece'), video = $('video'), photo = $('canvas');
const ctx = photo.getContext('2d', {willReadFrequently:true});
const demo = new URLSearchParams(location.search).get('demo');
// The current photo source can be either device. The browser remains the Bluetooth host.
let performer, cameraUI;
let left, link, channel, stream, shot, drag, retry, partner;
let online = false, ready = false, sending = false;
const defaultWidth='min(60vw,45dvh)';
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));

function setSource(local){
  left=local;
  document.body.classList.toggle('spectator',local);
}
function paired(){
  return ready && (!link || link.connected);
}
function disconnect(){
  partner=null;
  online=ready=sending=false;
  clearTimeout(retry);
  // Keep the current cutout usable locally, including on the receiver.
  status();
}
function status(){
  $('#dot').style.background = ready ? '#45de85' : online ? '#ffcf40' : '#666';
}
function send(data){
  if(channel) channel.postMessage(data);
  else link.send('pass-v2',data,partner ? {to:partner} : {}).catch(()=>{});
}
function sync(){
  if(left && shot) send({type:'load',...shot});
  else send({type:'hello'});
}
function clear(){
  clearTimeout(retry);
  watchVolume(false);
  resetView();
  hitMask=shot=null;
  piece.style.width=defaultWidth;
  document.body.classList.remove('vanished');
  ready = sending = false;
  piece.hidden = true;
  motion.stop();
  status();
}
async function receive(data,from){
  if(!data || (partner && from !== partner)) return;
  if(performer && from) partner = from;
  online = true;
  status();
  if(data.type==='bye') return disconnect();
  if(data.type==='hello'){
    if(left && shot) sync();
    return;
  }
  if(!left && data.type==='clear') return clear();
  if(data.type==='load'){
    if(!/^data:image\/(png|webp);base64,/.test(data.src)) return;
    if(shot?.id!==data.id){
      if(left && shot) cameraUI.discard();
      clear();
      setSource(false);
      shot = data;
      piece.src = data.src;
      try { await piece.decode(); } catch { if(shot===data) clear(); return; }
      if(shot!==data) return;
      // The remote image has transparent padding too. Use its decoded
      // alpha so a tap beside the object cannot vanish it.
      const layer=document.createElement('canvas');
      layer.width=piece.naturalWidth;
      layer.height=piece.naturalHeight;
      const brush=layer.getContext('2d');
      brush.drawImage(piece,0,0);
      hitMask=brush.getImageData(0,0,layer.width,layer.height);
      ready = true;
      if(!channel) watchVolume(true);
      if(shot.turn) applyState();
    } else if(!hitMask) return;
    ready=true;
    status();
    send({type:'ready',id:shot.id,turn:shot.turn,flight:shot.flight});
    return;
  }
  if(!shot || data.id!==shot.id) return;
  if(data.type==='vanish' && data.turn===shot.turn && !piece.hidden) toggleObject();
  if(left && data.type==='ready'){
    ready = true;
    status();
  }
  if(data.type==='move' || data.type==='ready'){
    if(Number.isSafeInteger(data.turn) && data.turn>shot.turn){
      clearTimeout(retry);
      sending = false;
      shot.turn = data.turn;
      shot.flight = data.flight;
      applyState();
    }
    // The spectator can tap while the initial photo is still decoding.
    if(data.type==='ready' && data.turn<shot.turn) publishState(shot.flight,shot.turn);
    if(data.type==='move') send({type:'ack',id:shot.id,turn:shot.turn});
  }
  if(data.type==='ack' && data.turn===shot.turn){
    sending = false;
    clearTimeout(retry);
  }
}

function transform(x,y,scale=1){
  return `translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${scale*(left?view.scale:1)})`;
}
function home(){
  const b=photo.getBoundingClientRect();
  return [b.left+b.width/2,b.top+b.height/2];
}
const motion=createMotion((x,y)=>{piece.style.transform=transform(x,y);});
function settle(crossed){
  piece.hidden=crossed;
  piece.classList.remove('lifted');
  if(!crossed) AuraKit.haptics?.light();
}
// Even turns belong to the App Clip, odd turns to Aura Browser.
// A vanish keeps ownership, while a reveal chooses the tapped phone.
function applyState(){
  motion.stop();
  piece.classList.remove('lifted');
  drag=previewPress=null;
  const state=shot.flight;
  document.body.classList.toggle('vanished',!!state.hidden);
  piece.hidden=state.hidden || (shot.turn%2===0)!==left;
  if(left && $('#camera').hidden) document.body.classList.remove('vanished');
  if(state.hidden && !left) $('#screens').hidden=true;
  if(piece.hidden) return;
  arrive();
}
function toggleObject(){
  if(!shot || !hitMask || document.hidden) return;
  if(left && !document.body.classList.contains('photo-preview')) return;
  if(shot.flight?.hidden){
    tapObject({clientX:innerWidth/2,clientY:innerHeight/2});
  }else if(piece.hidden){
    // Only the owner knows the current size after a pinch or zoom.
    if(paired()) send({type:'vanish',id:shot.id,turn:shot.turn});
  }else{
    const b=piece.getBoundingClientRect();
    tapObject({clientX:b.left+b.width/2,clientY:b.top+b.height/2});
  }
}
function tapObject(e){
  const hidden=!!shot.flight?.hidden;
  const width=hidden ? shot.flight.width : piece.getBoundingClientRect().width;
  const state={hidden:!hidden,width,x:e.clientX/innerWidth,y:e.clientY/innerHeight};
  const turn=shot.turn+(hidden && (shot.turn%2===0)!==left ? 1 : 2);
  publishState(state,turn);
  applyState();
  AuraKit.haptics?.light();
}
function silhouette(){
  const b=hitMask;
  let l=b.width,t=b.height,r=0,bottom=0;
  for(let i=0;i<b.width*b.height;i++){
    if(b.data[i*4+3]<128) continue;
    const u=i%b.width,v=Math.floor(i/b.width);
    l=Math.min(l,u);r=Math.max(r,u+1);
    t=Math.min(t,v);bottom=Math.max(bottom,v+1);
  }
  return {
    x:(l+r)/(2*b.width)-.5,y:(t+bottom)/(2*b.height)-.5,
    halfWidth:(r-l)/(2*b.width),halfHeight:(bottom-t)/(2*b.height),
    extent:Math.max((r-l)/b.width,(bottom-t)/b.height,.01)
  };
}
function arrive(){
  if(!left) $('#screens').hidden=true;
  // The transfer carries the displayed size. The spectator's transform
  // already applies photo zoom, so undo it once in the layout width.
  const width=shot.flight.width;
  if(Number.isFinite(width) && width>0 && width<=8192){
    piece.style.width=width/(left?view.scale:1)+'px';
  }
  piece.hidden=false;
  const {x,y,dx,dy,speed}=shot.flight;
  if(shot.flight.hidden===false){
    const center=silhouette();
    const size=parseFloat(getComputedStyle(piece).width)*(left?view.scale:1);
    piece.style.transform=transform(x*innerWidth-center.x*size,y*innerHeight-center.y*size);
    return;
  }
  piece.classList.add('lifted');
  const radius=Math.min(32,piece.width/2);
  // Both phones inherit the velocity measured at the outgoing edge.
  motion.run({
    x:clamp(x*innerWidth,radius,innerWidth-radius),
    y:clamp(y*innerHeight,radius,innerHeight-radius),
    vx:dx*speed,vy:dy*speed,radius,finish:settle
  });
}
// Photo transformations are independent of the fixed toolbar and the
// screen-space physics engine. Keep mask pixels local to the spectator.
let hitMask,previewPress,pinch,pan;
const fingers=new Map();
const view={scale:1,x:0,y:0};

function hitsObject(e){
  if(!hitMask || piece.hidden || !shot || (shot.turn%2===0)!==left) return false;
  const b=piece.getBoundingClientRect();
  if(!b.width || !b.height) return false;
  const x=Math.floor((e.clientX-b.left)*hitMask.width/b.width);
  const y=Math.floor((e.clientY-b.top)*hitMask.height/b.height);
  return x>=0 && x<hitMask.width && y>=0 && y<hitMask.height &&
    hitMask.data[(y*hitMask.width+x)*4+3]>=128;
}

function setView(scale,x,y){
  const cx=innerWidth/2,cy=innerHeight/2;
  const width=Math.min(innerWidth,innerHeight*.75)*scale;
  const limitX=Math.max(0,width/2-cx),limitY=Math.max(0,width*2/3-cy);
  const nextX=clamp(x,-limitX,limitX),nextY=clamp(y,-limitY,limitY);
  // Express the current object center in photo space before changing zoom.
  const b=piece.getBoundingClientRect();
  const px=(b.left+b.width/2-cx-view.x)/view.scale;
  const py=(b.top+b.height/2-cy-view.y)/view.scale;
  Object.assign(view,{scale,x:nextX,y:nextY});
  photo.style.transform=`translate3d(${nextX}px,${nextY}px,0) scale(${scale})`;
  if(!piece.hidden && shot?.turn%2===0){
    piece.style.transform=transform(cx+nextX+px*scale,cy+nextY+py*scale);
  }
}

function resetView(){
  fingers.clear();
  previewPress=pinch=pan=drag=null;
  if(view.scale!==1) setView(1,0,0);
  piece.classList.remove('lifted');
}

function spread(){
  const [a,b]=fingers.values();
  return {
    x:(a.clientX+b.clientX-innerWidth)/2,
    y:(a.clientY+b.clientY-innerHeight)/2,
    distance:Math.max(1,Math.hypot(b.clientX-a.clientX,b.clientY-a.clientY))
  };
}
function press(e){
  if(!shot || e.target.closest('#homeButton') || (!left && e.target.closest('#camera') && !shot.flight?.hidden)) return;
  if(left){
    if(!document.body.classList.contains('photo-preview') ||
       (e.target!==photo && e.target!==piece)) return;
  }else if(!hitMask || (!shot.flight?.hidden && (piece.hidden || shot.turn%2===0)) ||
           e.target.closest('#screens')) return;
  // Track a second finger beyond the transparent image bounds, even for
  // tiny objects. Ordinary single taps on calculator keys still work.
  if(e.cancelable && (left || fingers.size || e.target===piece || shot.flight?.hidden)) e.preventDefault();
  fingers.set(e.pointerId,e);
  if(fingers.size===2){
    if((shot?.turn%2===0)===left) motion.stop();
    if(drag){
      const b=piece.getBoundingClientRect();
      piece.style.transform=transform(b.left+b.width/2,b.top+b.height/2);
      piece.classList.remove('lifted');
    }
    drag=previewPress=pan=null;
    pinch={...spread(),view:{...view}};
    if(!left && !piece.hidden){
      const rect=piece.getBoundingClientRect(),center=silhouette();
      pinch.object={center,width:rect.width,
        x:rect.left+(.5+center.x)*rect.width,
        y:rect.top+(.5+center.y)*rect.height};
    }
  }else if(fingers.size===1 && !pinch){
    const hit=hitsObject(e);
    if(hit) motion.stop();
    previewPress={start:e,hit};
  }
}
function move(e){
  if(!fingers.has(e.pointerId)) return;
  if(e.cancelable) e.preventDefault();
  fingers.set(e.pointerId,e);
  if(pinch){
    if(fingers.size!==2) return;
    const now=spread(),base=pinch.view;
    if(!left){
      if(!pinch.object) return;
      // Scale about the visible silhouette rather than its transparent padding.
      const {center,width,x,y}=pinch.object;
      const min=Math.min(width,32/center.extent);
      const max=Math.max(width,Math.min(4096,innerWidth*1.5/center.extent));
      const size=clamp(width*now.distance/pinch.distance,min,max);
      piece.style.width=size+'px';
      piece.style.transform=transform(x-center.x*size,y-center.y*size);
      return;
    }
    const scale=clamp(base.scale*now.distance/pinch.distance,1,5);
    setView(scale,now.x-(pinch.x-base.x)*scale/base.scale,
      now.y-(pinch.y-base.y)*scale/base.scale);
    return;
  }
  if(previewPress){
    const {start,hit}=previewPress;
    if(Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<8) return;
    previewPress=null;
    if(hit) beginDrag(start);
    else if(!left) return;
    else if(view.scale>1){
      if((shot?.turn%2===0)===left) motion.stop();
      pan={start,x:view.x,y:view.y};
    }else pan={start,dismiss:start.clientY<Math.max(64,(innerHeight-innerWidth*4/3)/2)};
  }
  if(pan){
    if(view.scale>1) setView(view.scale,pan.x+e.clientX-pan.start.clientX,pan.y+e.clientY-pan.start.clientY);
    return;
  }
  moveDrag(e);
}
function release(e){
  if(!fingers.delete(e.pointerId)) return;
  if(pinch){
    // A remaining pinch finger cannot accidentally flick or toggle the UI.
    if(!fingers.size) pinch=null;
    return;
  }
  if(pan){
    const dismiss=pan.dismiss && e.type!=='pointercancel' && e.clientY-pan.start.clientY>90;
    pan=null;
    if(dismiss) $('#photoBack').click();
    return;
  }
  if(previewPress){
    const {start,hit}=previewPress;
    previewPress=null;
    if(e.type!=='pointercancel' && e.timeStamp-start.timeStamp<450 &&
       Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<8){
      if(shot?.flight?.hidden || hit) return tapObject(e);
      if(!left) return;
      $('#photoPanel').hidden=true;
      document.body.classList.toggle('photo-clean');
    }
    return;
  }
  endDrag(e);
}
function beginDrag(e){
  if(!shot || piece.hidden || (e.target!==piece && !(left && e.target===photo))) return;
  if(drag || !e.isPrimary || Boolean(shot.turn%2)===left) return;
  const b=piece.getBoundingClientRect();
  motion.stop();
  if(e.cancelable) e.preventDefault();
  try { e.target.setPointerCapture?.(e.pointerId); } catch { /* Document listeners still track the pointer. */ }

  const x=b.left+b.width/2,y=b.top+b.height/2;
  drag={id:e.pointerId,dx:x-e.clientX,dy:y-e.clientY,start:e,samples:[e]};
  piece.classList.add('lifted');
  piece.style.transform=transform(x,y,1.08);
  AuraKit.haptics?.soft();
};
function moveDrag(e){
  if(drag?.id!==e.pointerId) return;
  if(e.cancelable) e.preventDefault();
  drag.samples.push(e);
  drag.samples=drag.samples.filter(p=>e.timeStamp-p.timeStamp<=100);
  piece.style.transform=transform(e.clientX+drag.dx,e.clientY+drag.dy,1.08);
};

// Use the opaque footprint, not the transparent square around the object.
function soloBounds(){
  const shape=silhouette();
  const size=parseFloat(getComputedStyle(piece).width)*(left?view.scale:1);
  function limits(length,center,half){
    // A cutout larger than the viewport stays centered on that axis.
    const margin=Math.min(length/2,half*size);
    return [margin-center*size,length-margin-center*size];
  }
  const [minX,maxX]=limits(innerWidth,shape.x,shape.halfWidth);
  const [minY,maxY]=limits(innerHeight,shape.y,shape.halfHeight);
  return {minX,maxX,minY,maxY};
}
function slideAway(e,nx,ny){
  const b=piece.getBoundingClientRect();
  const dx=nx<0?-b.right:nx>0?innerWidth-b.left:0;
  const dy=ny<0?-b.bottom:ny>0?innerHeight-b.top:0;
  const ghost=piece.cloneNode();
  ghost.removeAttribute('id');
  ghost.setAttribute('aria-hidden','true');
  Object.assign(ghost.style,{position:'fixed',left:b.left+'px',top:b.top+'px',
    width:b.width+'px',height:b.height+'px',transform:'none',pointerEvents:'none',zIndex:7});
  document.body.append(ghost);
  const exit=ghost.animate([{transform:'none'},{transform:'translate('+dx+'px,'+dy+'px)'}],
    {duration:180,easing:'ease-out'});
  exit.onfinish=exit.oncancel=()=>ghost.remove();
  tapObject(e);
}
function passAcross(flight){
  if(!paired() || !shot) return false;
  // Exclude the temporary lift effect applied while the finger is down.
  flight.width=piece.getBoundingClientRect().width;
  publishState(flight,shot.turn+1);
  return true;
}
function publishState(flight,turn){
  clearTimeout(retry);
  shot.flight=flight;
  shot.turn=turn;
  sending=ready;
  if(!ready) return;
  const message={type:'move',id:shot.id,turn:shot.turn,flight};
  function transmit(){
    if(!sending || shot?.id!==message.id || shot.turn!==message.turn) return;
    send(message);
    retry=setTimeout(transmit,900);
  }
  transmit();
}
function endDrag(e){
  if(drag?.id!==e.pointerId) return;
  const cancelled=e.type==='pointercancel';
  const point=cancelled ? drag.samples.at(-1) : e;
  const first=drag.samples.find(p=>e.timeStamp-p.timeStamp<=100) || e;
  const dt=Math.max(24,e.timeStamp-first.timeStamp);
  let vx=(e.clientX-first.clientX)/dt,vy=(e.clientY-first.clientY)/dt;
  const edges=[e.clientX,innerWidth-e.clientX,e.clientY,innerHeight-e.clientY];
  const gap=Math.min(...edges);
  const [nx,ny]=[[-1,0],[1,0],[0,-1],[0,1]][edges.indexOf(gap)];
  const outward=(e.clientX-drag.start.clientX)*nx+(e.clientY-drag.start.clientY)*ny;
  const linked=paired();
  const edge=linked && gap<=24 && outward>=14;
  // A deliberate edge placement has very little release velocity. A flick
  // stays in play even when the last touch sample is right at the bezel.
  if(!linked && !cancelled && gap<=18 && outward>=14 &&
     e.timeStamp-drag.start.timeStamp>=150 && Math.hypot(vx,vy)<.65){
    drag=null;
    slideAway(e,nx,ny);
    return;
  }
  const radius=Math.min(32,piece.width/2);
  const bounds=linked?null:soloBounds();
  const x=clamp(point.clientX+drag.dx,bounds?.minX??radius,bounds?.maxX??(innerWidth-radius));
  const y=clamp(point.clientY+drag.dy,bounds?.minY??radius,bounds?.maxY??(innerHeight-radius));
  drag=null;
  if(edge && vx*nx+vy*ny<1){vx=nx;vy=ny;}
  const speed=Math.hypot(vx,vy);
  if(cancelled || speed<.13){
    piece.style.transform=transform(x,y);
    piece.classList.remove('lifted');
    return;
  }
  const scale=Math.min(1,4/speed);
  motion.run({x,y,vx:vx*scale,vy:vy*scale,radius,
    transfer:linked && speed>=.75 ? passAcross : null,finish:settle,
    bounds,offline:()=>paired()?null:soloBounds()});
};

// Use native touch events in iPhone web views. Prevent the system image
// callout and avoid handling the same gesture twice as a pointer event.
const useTouch=navigator.maxTouchPoints && 'ontouchstart' in window;
if(useTouch){
  function touchHandler(fn){
    return event=>{
      for(const touch of event.changedTouches){
        fn({target:event.target,pointerId:touch.identifier,isPrimary:true,
          clientX:touch.clientX,clientY:touch.clientY,timeStamp:event.timeStamp,
          type:event.type==='touchcancel'?'pointercancel':event.type,
          cancelable:event.cancelable,preventDefault:()=>event.preventDefault()});
      }
    };
  }
  document.addEventListener('touchstart',touchHandler(press),{passive:false});
  document.addEventListener('touchmove',touchHandler(move),{passive:false});
  document.addEventListener('touchend',touchHandler(release));
  document.addEventListener('touchcancel',touchHandler(release));
}
function pointerHandler(fn){
  return e=>{
    if(e.pointerType!=='touch' || !useTouch) fn(e);
  };
}
document.addEventListener('pointerdown',pointerHandler(press));
document.addEventListener('pointermove',pointerHandler(move));
document.addEventListener('pointerup',pointerHandler(release));
document.addEventListener('pointercancel',pointerHandler(release));

let background;
function separate(){
  const n=540, startX=180, startY=330;
  const crop=ctx.getImageData(startX,startY,n,n);
  const empty=background?.getImageData(startX,startY,n,n);
  if(!isolate(crop,empty)) return;
  if(background){
    refineEdge(crop,i=>i*4,empty.data);
    finishMask(crop);
    ctx.drawImage(background.canvas,0,0);
  }
  else if(!restoreTexture(ctx,crop,startX,startY)) return;
  const layer=document.createElement('canvas');
  layer.width=layer.height=n;
  const brush=layer.getContext('2d');
  brush.putImageData(crop,0,0);
  const fill=document.createElement('canvas');
  fill.width=fill.height=240;
  fill.getContext('2d').drawImage(layer,0,0,240,240);
  return {mask:crop,local:layer.toDataURL(),src:fill.toDataURL('image/webp',.83)};
}

function calculator(){
  let value='0',previous,op,fresh=false;
  for(const key of 'AC ± % ÷ 7 8 9 × 4 5 6 − 1 2 3 + 0 . ='.split(' ')){
    const button=document.createElement('button');
    button.textContent=key;
    $('#keys').append(button);
    button.onclick=()=>{
      if(key==='AC'){value='0';op=null;fresh=false;}
      else if(/[0-9.]/.test(key)){
        if(fresh || value==='Error') value='0';
        fresh=false;
        if(value.length<9 && !(key==='.' && value.includes('.')))
          value=value==='0' && key!=='.' ? key : value+key;
      } else if(key==='±' || key==='%') value=String(key==='±'?-value:value/100);
      else {
        const b=Number(value);
        if(op && !fresh){
          const result={'+':previous+b,'−':previous-b,'×':previous*b,'÷':previous/b}[op];
          value=Number.isFinite(result)?String(+result.toPrecision(8)):'Error';
        }
        previous=Number(value);
        op=key==='='?null:key;
        fresh=true;
      }
      $('output').textContent=value;
    };
  }
}

function setupScreens(){
  const menu=$('#screens'), wall=$('#wallpaper'), file=$('#screenFile');
  const hint=$('#screenHint'), instructions=hint.textContent;
  let current,hold,revision=0;
  const home=$('#homeScreen'),camera=$('#camera'),calc=$('#calc'),back=$('#homeButton');
  let transition;
  function screen(target){
    transition?.cancel();
    transition=null;
    home.inert=false;
    document.body.classList.remove('app-transition');
    const wasOpen=document.body.classList.contains('app-open');
    const isOpen=target!==home;
    document.body.classList.toggle('app-open',isOpen);
    if(!demo && AuraKit.systemGestures && wasOpen!==isOpen){
      const gestures=AuraKit.systemGestures;
      (target===home ? gestures.reset() : gestures.defer(['bottom'])).catch(()=>{});
    }
    if(!camera.hidden && target!==camera) cameraUI.close();
    document.body.classList.toggle('vanished',!!shot?.flight?.hidden && (!left || target===camera));
    for(const panel of [home,camera,calc,wall]) panel.hidden=panel!==target;
    back.hidden=target===home;
    menu.hidden=true;
    if(target===camera) cameraUI.open();
  }
  $('#openCalculator').onclick=()=>openApp(calc);
  $('#openCamera').onclick=()=>openApp(camera);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function openApp(panel){
    screen(panel);
    if(!reduced.matches) animateApp(panel,true);
  }
  function goHome(){ revision++; screen(home); }
  function shrinkHome(){
    if(transition) return;
    const panel=!camera.hidden ? camera : !calc.hidden ? calc : null;
    if(!panel || reduced.matches) return goHome();
    animateApp(panel,false);
  }
  function animateApp(panel,opening){
    home.inert=true;
    home.hidden=false;
    back.hidden=menu.hidden=true;
    document.body.classList.add('app-transition');
    const icon=$(panel===camera?'#openCamera':'#openCalculator').getBoundingClientRect();
    const dx=icon.left+icon.width/2-innerWidth/2;
    const dy=icon.top+icon.height/2-innerHeight/2;
    const scale=icon.width/innerWidth;
    // Crop the tall view to a rounded square as it reaches the icon.
    const inset=Math.max(0,(innerHeight-innerWidth)/2);
    const full={transform:'translate(0,0) scale(1)',clipPath:'inset(0px 0px round 0px)',opacity:1};
    const small={transform:'translate('+dx+'px,'+dy+'px) scale('+scale+')',
      clipPath:'inset('+inset+'px 0px round '+innerWidth*.23+'px)',opacity:0};
    const frames=opening ? [small,{opacity:1,offset:.22},full] : [
      full,
      {transform:'translate(0,-24px) scale(.91)',clipPath:'inset(0px 0px round 46px)',opacity:1,offset:.17},
      {opacity:1,offset:.77},small
    ];
    const animation=transition=panel.animate(frames,{
      duration:430,easing:opening?'cubic-bezier(.22,.78,.24,1)':'cubic-bezier(.28,.68,.28,1)',fill:'both'
    });
    animation.onfinish=()=>{
      if(transition!==animation) return;
      if(!opening) return goHome();
      home.hidden=true;
      home.inert=false;
      back.hidden=false;
      document.body.classList.remove('app-transition');
      animation.cancel();
      transition=null;
    };
  }
  // Keep keyboard, accessibility and camera discard activation. Ignore physical taps.
  back.onclick=e=>{ if(e.detail===0) goHome(); };
  // Keep the lower toolbar swipeable without intercepting its taps.
  function beginSwipe(e){
    if(!e.isPrimary) return;
    const track=move=>{
      if(move.pointerId!==e.pointerId) return;
      const rise=e.clientY-move.clientY;
      if(rise>24 && rise>Math.abs(move.clientX-e.clientX)){
        stop();
        shrinkHome();
      }
    };
    function stop(){
      window.removeEventListener('pointermove',track);
      window.removeEventListener('pointerup',stop);
      window.removeEventListener('pointercancel',stop);
    }
    window.addEventListener('pointermove',track);
    window.addEventListener('pointerup',stop);
    window.addEventListener('pointercancel',stop);
  }
  back.onpointerdown=beginSwipe;
  $('.bottombar').addEventListener('pointerdown',beginSwipe);
  screen(home);
  function choose(url){
    if(current) URL.revokeObjectURL(current);
    current=url;
    if(url) wall.src=url;
    else wall.removeAttribute('src');
    screen(url?wall:calc);
    hint.textContent=instructions;
  }
  async function display(blob){
    const id=++revision;
    const url=URL.createObjectURL(blob);
    const image=new Image();
    image.src=url;
    try {
      await image.decode();
      if(id===revision) return choose(url);
    } catch {
      if(id===revision) hint.textContent='Unable to open this image. Try another screenshot.';
    }
    URL.revokeObjectURL(url);
  }
  $('#pasteScreen').onclick=async()=>{
    const id=++revision;
    try {
      const items=await navigator.clipboard.read();
      for(const item of items){
        const type=item.types.find(t=>t.startsWith('image/'));
        if(!type) continue;
        const blob=await item.getType(type);
        if(id===revision) await display(blob);
        return;
      }
      if(id===revision) hint.textContent='Copy a screenshot first, then tap Paste screenshot.';
    } catch {
      if(id===revision) hint.textContent='Clipboard unavailable. Choose a screenshot from Photos.';
    }
  };
  document.addEventListener('paste',e=>{
    const image=Array.from(e.clipboardData?.files || []).find(f=>f.type.startsWith('image/'));
    if(image){ e.preventDefault(); display(image); }
  });
  $('#pickScreen').onclick=()=>file.click();
  file.onchange=()=>{
    if(file.files[0]) display(file.files[0]);
    file.value='';
  };
  $('#useCalc').onclick=()=>{ revision++; choose(null); };
  document.addEventListener('pointerdown',e=>{
    if(!camera.hidden || (!left && shot?.flight?.hidden) || !menu.hidden || !e.isPrimary || e.target===piece || e.clientY>innerHeight*.2) return;
    hold={x:e.clientX,y:e.clientY,timer:setTimeout(()=>{if(!pinch && !drag) menu.hidden=false;},650)};
  });
  for(const type of ['pointerup','pointercancel','pointermove']){
    document.addEventListener(type,e=>{
      if(!hold) return;
      if(type==='pointermove' && Math.hypot(e.clientX-hold.x,e.clientY-hold.y)<12) return;
      clearTimeout(hold.timer);
      hold=null;
    });
  }
}

async function start(){
  const env=await AuraKit.ready();
  if(!env.available && !['left','right'].includes(demo)) return;
  performer=env.available ? !env.appClip : demo==='right';
  setSource(!performer);
  $('#intro').hidden=true;
  $('#camera').hidden=performer;
  cameraUI=setupCamera(env);
  if(performer){ calculator(); setupScreens(); }
  else cameraUI.open();
  piece.style.width=defaultWidth;
  if(env.available){
    link=AuraKit.link({name:'Pass',rememberRoom:false,urlParams:false});
    link.onMessage('pass-v2',receive);
    // Only the browser initiates the handshake, regardless of photo source.
    if(performer) link.onSync(sync);
    link.on('disconnect',peer=>{
      if(partner && partner!==peer?.id) return;
      disconnect();
    });
    AuraKit.keepScreenAwake().catch(()=>{});
  }else{
    channel=new BroadcastChannel('pass-rehearsal');
    channel.onmessage=e=>receive(e.data);
    window.addEventListener('pagehide',()=>send({type:'bye'}));
    window.addEventListener('pageshow',e=>{if(e.persisted) sync();});
    sync();
  }

}
