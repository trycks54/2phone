'use strict';

// Render only the visible part of the spectator's image. The canvas uses
// object-fit:contain, so its black margins and viewer controls are excluded.
function saveFrame(){
  const bounds=photo.getBoundingClientRect();
  const fit=Math.min(bounds.width/photo.width,bounds.height/photo.height);
  const w=photo.width*fit,h=photo.height*fit;
  const x=bounds.left+(bounds.width-w)/2,y=bounds.top+(bounds.height-h)/2;
  const leftEdge=Math.max(0,x),topEdge=Math.max(0,y);
  const width=Math.min(innerWidth,x+w)-leftEdge;
  const height=Math.min(innerHeight,y+h)-topEdge;
  const canvas=document.createElement('canvas');
  // Preserve the source resolution at 1x and the screen detail when zoomed.
  const ratio=Math.max(1/fit,Math.min(devicePixelRatio,3));
  canvas.width=Math.round(width*ratio);
  canvas.height=Math.round(height*ratio);
  const c=canvas.getContext('2d');
  c.scale(canvas.width/width,canvas.height/height);
  c.translate(-leftEdge,-topEdge);
  c.drawImage(photo,x,y,w,h);
  if(!piece.hidden && piece.complete && piece.naturalWidth){
    const rect=piece.getBoundingClientRect();
    c.drawImage(piece,rect.x,rect.y,rect.width,rect.height);
  }
  const gain=Number($('#adjust input').value)/100;
  if(gain!==1){
    const frame=c.getImageData(0,0,canvas.width,canvas.height);
    for(let i=0;i<frame.data.length;i+=4){
      for(let k=i;k<i+3;k++) frame.data[k]*=gain;
    }
    c.putImageData(frame,0,0);
  }
  return canvas;
}

let saveBusy=false,saveTimer,volumeWatch;
function saveNotice(message){
  const notice=$('#saveNotice');
  notice.textContent=message;
  notice.hidden=false;
  clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>{notice.hidden=true;},2300);
}
async function saveCurrent(){
  if(saveBusy || !shot || document.hidden) return;
  if(!left || !document.body.classList.contains('photo-preview')) return;
  saveBusy=true;
  try {
    const result=await AuraKit.savePhoto(saveFrame(),{name:'Pass.png'});
    if(result.saved){
      AuraKit.haptics?.success();
      saveNotice('Saved to Photos');
    }else saveNotice('Photo not saved');
  }catch{
    saveNotice('Could not save. Check Photos access.');
  }finally{
    setTimeout(()=>{saveBusy=false;},600);
  }
}
function watchVolume(active){
  if(!active){
    volumeWatch?.then(watcher=>watcher?.stop());
    volumeWatch=null;
    return;
  }
  if(volumeWatch) return;
  volumeWatch=AuraKit.volumeButtons.watch(({button})=>{
    if(button==='up') toggleObject();
    if(button==='down') saveCurrent();
  },{keepVolume:true}).catch(()=>{
    volumeWatch=null;
    saveNotice('Volume shortcut unavailable');
  });
}
