// Find a nearby patch whose border continues the texture around the object.
// Search coarsely first, then refine the alignment at full pixel resolution.
function restoreTexture(ctx,crop,x0,y0){
  const {width:n,data}=crop;
  let l=n,t=n,r=0,b=0;
  for(let i=0;i<n*n;i++){
    if(!data[i*4+3]) continue;
    const x=i%n,y=Math.floor(i/n);
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  const {width:w,height:h}=ctx.canvas;
  const frame=ctx.getImageData(0,0,w,h), pixels=frame.data;
  const border=[];
  function sample(x,y){border.push(4*((y+y0)*w+x+x0));}
  for(let pad=4;pad<=16;pad+=4){
    for(let x=l-pad;x<=r+pad;x+=5){ sample(x,t-pad);sample(x,b+pad); }
    for(let y=t-pad;y<=b+pad;y+=5){ sample(l-pad,y);sample(r+pad,y); }
  }
  let best=Infinity,sx,sy;
  function score(dx,dy){
    if(Math.abs(dx)<=r-l+17 && Math.abs(dy)<=b-t+17) return;
    if(x0+l+dx<16 || x0+r+dx>=w-16 || y0+t+dy<16 || y0+b+dy>=h-16) return;
    const shift=4*(dy*w+dx);
    let cost=border.length*Math.hypot(dx,dy)*.004;
    for(const p of border){
      const q=p+shift;
      cost+=Math.abs(pixels[p]-pixels[q])+Math.abs(pixels[p+1]-pixels[q+1])+Math.abs(pixels[p+2]-pixels[q+2]);
      if(cost>=best) return;
    }
    best=cost;sx=dx;sy=dy;
  }
  for(let y=-576;y<=576;y+=6) for(let x=-432;x<=432;x+=6) score(x,y);
  if(!Number.isFinite(best)) return false;
  const cx=sx,cy=sy;
  for(let y=cy-6;y<=cy+6;y++) for(let x=cx-6;x<=cx+6;x++) score(x,y);
  const shift=4*(sy*w+sx);
  refineEdge(crop,i=>4*((Math.floor(i/n)+y0)*w+x0+i%n)+shift,pixels);
  const box=finishMask(crop);
  // An exact border match already continues a flat or repeating surface.
  const exact=border.every(p=>pixels[p]===pixels[p+shift] &&
    pixels[p+1]===pixels[p+shift+1] && pixels[p+2]===pixels[p+shift+2]);
  if(exact){
    for(let i=0;i<n*n;i++){
      if(!data[4*i+3]) continue;
      const p=4*((Math.floor(i/n)+y0)*w+x0+i%n);
      for(let c=0;c<3;c++) pixels[p+c]=pixels[p+shift+c];
    }
  }else blendTexture(frame,crop,x0,y0,sx,sy,box);
  ctx.putImageData(frame,0,0);
  return true;
}

// Average small cells so thin printed lines don't become part of the deck.
// Match against the surrounding palette or the same cell of the empty scene.
function isolate(crop,empty){
  const n=crop.width, size=4, m=n/size, total=m*m;
  function average(data){
    const rgb=new Float32Array(total*3);
    for(let i=0;i<n*n;i++){
      const j=(Math.floor(i/(n*size))*m+Math.floor((i%n)/size))*3;
      for(let c=0;c<3;c++) rgb[j+c]+=data[i*4+c]/(size*size);
    }
    return rgb;
  }
  const rgb=average(crop.data),ref=empty?average(empty.data):rgb;
  const palette=[];
  for(let i=0;i<total;i+=2){
    const x=i%m,y=Math.floor(i/m);
    if(Math.min(x,y,m-1-x,m-1-y)<3) palette.push(i*3);
  }
  const mask=new Uint8Array(total);
  for(let i=0;i<total;i++){
    const p=i*3;
    const matches=q=>Math.abs(rgb[p]-ref[q])+Math.abs(rgb[p+1]-ref[q+1])+Math.abs(rgb[p+2]-ref[q+2])<78;
    if(!(empty?matches(p):palette.some(matches))) mask[i]=1;
  }
  // Close narrow breaks where lettering or reflections match the mat.
  function morph(expand){
    const src=mask.slice();
    for(let i=m+1;i<total-m-1;i++){
      if(i%m===0 || i%m===m-1) continue;
      const count=src[i]+src[i-1]+src[i+1]+src[i-m]+src[i+m];
      mask[i]=Number(expand ? count>0 : count===5);
    }
  }
  morph(true);morph(true);morph(false);morph(false);
  // Fill enclosed details, then retain the dominant central component.
  function flood(seed,value,mark){
    const group=[seed];
    mask[seed]=mark;
    function add(i){if(mask[i]===value){mask[i]=mark;group.push(i);}}
    for(let j=0;j<group.length;j++){
      const i=group[j];
      if(i%m) add(i-1);
      if(i%m<m-1) add(i+1);
      add(i-m);add(i+m);
    }
    return group;
  }
  for(let i=0;i<total;i++){
    if(!mask[i] && (i<m || i>=total-m || i%m===0 || i%m===m-1)) flood(i,0,2);
  }
  for(let i=0;i<total;i++) mask[i]=Number(mask[i]!==2);
  let keep=[],best=0;
  for(let i=0;i<total;i++){
    if(mask[i]!==1) continue;
    const group=flood(i,1,2);
    let score=0;
    for(const j of group) score+=1/(1+Math.hypot(j%m-m/2,Math.floor(j/m)-m/2)/12);
    if(score>best){keep=group;best=score;}
  }
  if(keep.length<55 || keep.length>total*.8) return false;
  mask.fill(0);
  for(const i of keep) mask[i]=1;
  for(let i=0;i<n*n;i++){
    const j=Math.floor(i/(n*size))*m+Math.floor((i%n)/size);
    if(!mask[j]) crop.data[i*4+3]=0;
  }
  return true;
}

// Resolve the cells that straddle the deck boundary at camera resolution.
// Read the original mask throughout so corrections cannot spread into the mat.
function refineEdge(crop,index,backgroundPixels){
  const {width:n,data}=crop;
  const original=data.slice();
  for(let i=0;i<n*n;i++){
    const x=i%n,y=Math.floor(i/n),p=i*4;
    if(x<4 || y<4 || x>=n-4 || y>=n-4) continue;
    const alpha=original[p+3];
    if(![-n-1,-n,1-n,-1,1,n-1,n,n+1].some(step=>original[p+step*16+3]!==alpha)) continue;
    const q=index(i);
    const difference=Math.abs(data[p]-backgroundPixels[q])+
      Math.abs(data[p+1]-backgroundPixels[q+1])+Math.abs(data[p+2]-backgroundPixels[q+2]);
    data[p+3]=difference>(alpha?44:105)?255:0;
  }
}

// Fit four straight sides only when the silhouette supports a box.
// Each line predicts the boundary coordinate from the perpendicular axis.
function boxEdges({width:n,data}){
  const rows=new Int16Array(n).fill(n),ends=new Int16Array(n);
  const cols=rows.slice(),bottom=ends.slice();
  let area=0;
  for(let i=0;i<n*n;i++){
    if(!data[i*4+3]) continue;
    const x=i%n,y=Math.floor(i/n);
    rows[y]=Math.min(rows[y],x);ends[y]=Math.max(ends[y],x+1);
    cols[x]=Math.min(cols[x],y);bottom[x]=Math.max(bottom[x],y+1);
    area++;
  }
  const l=Math.min(...rows),r=Math.max(...ends),t=Math.min(...cols),b=Math.max(...bottom);
  if(area<.76*(r-l)*(b-t) || Math.min(r-l,b-t)<60) return;
  function fit(side,start,end){
    let points=[];
    const inset=Math.floor((end-start)*.14);
    for(let i=start+inset;i<end-inset;i++) points.push([i+.5,side[i]]);
    const required=points.length*.78;
    let slope,offset;
    for(const tolerance of [9,5,3]){
      let x=0,y=0,xx=0,xy=0;
      for(const [u,v] of points){x+=u;y+=v;xx+=u*u;xy+=u*v;}
      slope=(points.length*xy-x*y)/(points.length*xx-x*x);
      offset=(y-slope*x)/points.length;
      points=points.filter(([u,v])=>Math.abs(v-u*slope-offset)<=tolerance);
      if(points.length<required || Math.abs(slope)>.45) return;
    }
    return u=>u*slope+offset;
  }
  const sides=[fit(rows,t,b),fit(ends,t,b),fit(cols,l,r),fit(bottom,l,r)];
  if(sides.every(Boolean)) return sides;
}

function finishMask(crop){
  const {width:n,data}=crop;
  const sides=boxEdges(crop);
  if(sides){
    const [left,right,top,base]=sides;
    for(let i=0;i<n*n;i++){
      const x=i%n+.5,y=Math.floor(i/n)+.5;
      const d=Math.min(x-left(y),right(y)-x,y-top(x),base(x)-y);
      data[i*4+3]=Math.round(255*Math.max(0,Math.min(1,d*.65+.45)));
    }
    return sides;
  }
  // Smooth isolated specks and stair steps without reshaping curved objects.
  const alpha=new Uint8Array(n*n);
  for(let i=0;i<n*n;i++) alpha[i]=data[i*4+3];
  for(let i=n+1;i<alpha.length-n-1;i++){
    if(i%n===0 || i%n===n-1) continue;
    const sum=alpha[i-n-1]+alpha[i-n]+alpha[i-n+1]+alpha[i-1]+alpha[i]+
      alpha[i+1]+alpha[i+n-1]+alpha[i+n]+alpha[i+n+1];
    data[i*4+3]=(sum-510)/5;
  }
}

// The lifted object and the hole have different edges. Extend the repair
// past cast shadows, then match the low-frequency light on the surrounding
// surface while retaining the fine texture from the donor patch.
function blendTexture(frame,crop,x0,y0,sx,sy,box){
  const {width:w,height:h,data:src}=frame;
  const n=crop.width,pad=88,m=n+2*pad;
  const distance=new Float32Array(m*m).fill(999);
  for(let i=0;i<n*n;i++){
    if(crop.data[i*4+3]) distance[(Math.floor(i/n)+pad)*m+i%n+pad]=0;
  }
  // Two-pass chamfer distance follows irregular silhouettes too.
  for(const step of [1,-1]){
    for(let j=m+1;j<m*m-m-1;j++){
      const i=step>0?j:m*m-1-j;
      distance[i]=Math.min(distance[i],distance[i-step]+1,distance[i-step*m]+1,
        distance[i-step*(m-1)]+1.414,distance[i-step*(m+1)]+1.414);
    }
  }
  const block=8,g=Math.ceil(m/block),cells=g*g;
  const dst=new Float32Array(cells*3),donor=new Float32Array(cells*3);
  const samples=new Uint16Array(cells),known=new Uint16Array(cells);
  const offset=sy*w+sx,source=src.slice();
  const feather=box?32:20;
  const start=box?10:3;
  function donorSafe(x,y){
    if(x+x0+sx<0 || x+x0+sx>=w || y+y0+sy<0 || y+y0+sy>=h) return false;
    const j=x+sx+pad,k=y+sy+pad;
    return j<0 || k<0 || j>=m || k>=m || distance[k*m+j]>start;
  }
  for(let i=0;i<m*m;i++){
    const u=i%m,v=Math.floor(i/m),x=u-pad,y=v-pad;
    const cell=Math.floor(v/block)*g+Math.floor(u/block);
    const p=((y+y0)*w+x+x0)*4,q=p+offset*4;
    if(donorSafe(x,y)){
      samples[cell]++;
      for(let c=0;c<3;c++) donor[3*cell+c]+=source[q+c];
    }
    if(distance[i]<(box?64:start+feather)) continue;
    known[cell]++;
    for(let c=0;c<3;c++) dst[3*cell+c]+=source[p+c];
  }
  // Interpolate the empty scene's illumination from the surrounding ring.
  for(let i=0;i<cells;i++){
    for(let c=0;c<3;c++){
      dst[3*i+c]/=known[i]||1;
      donor[3*i+c]/=samples[i]||1;
      if(!known[i]) dst[3*i+c]=donor[3*i+c];
    }
  }
  for(let pass=0;pass<90;pass++){
    for(let i=g+1;i<cells-g-1;i++){
      if(known[i] || !(i%g) || i%g===g-1) continue;
      for(let k=i*3;k<i*3+3;k++){
        const avg=(dst[k-3]+dst[k+3]+dst[k-g*3]+dst[k+g*3])*.25;
        dst[k]+=1.7*(avg-dst[k]);
      }
    }
  }
  // Blur the lighting correction, not the texture or the original image.
  const correctionMap=new Float32Array(dst.length);
  for(let i=0;i<cells;i++){
    if(!samples[i]) continue;
    for(let c=0;c<3;c++) correctionMap[3*i+c]=dst[3*i+c]-donor[3*i+c];
  }
  for(let pass=0;pass<2;pass++){
    const prev=correctionMap.slice();
    for(let k=g*3+3;k<prev.length-g*3-3;k++){
      correctionMap[k]=(4*prev[k]+prev[k-3]+prev[k+3]+prev[k-3*g]+prev[k+3*g])/8;
    }
  }
  const smooth=t=>t*t*(3-2*t);
  for(let i=0;i<m*m;i++){
    const d=distance[i];
    if(d>=(box?68:start+feather)) continue;
    const u=i%m,v=Math.floor(i/m),x=u-pad,y=v-pad;
    if(!donorSafe(x,y)) continue;
    const p=((y+y0)*w+x+x0)*4,q=p+offset*4;
    const a=u/block-.5,b=v/block-.5;
    const j=Math.floor(b)*g+Math.floor(a),fx=a%1,fy=b%1;
    let mix=smooth(Math.max(0,Math.min(1,(start+feather-d)/feather)));
    if(box && y>=box[3](x) && d<68){
      const shade=(source[q]+source[q+1]+source[q+2]-source[p]-source[p+1]-source[p+2]-18)/65;
      mix=Math.max(mix,Math.min(1,shade,(68-d)/12));
    }
    if(mix<=0) continue;
    for(let c=0;c<3;c++){
      const k=3*j+c;
      const delta=correctionMap;
      const correction=(1-fy)*((1-fx)*delta[k]+fx*delta[k+3])+
        fy*((1-fx)*delta[k+3*g]+fx*delta[k+3*g+3]);
      const value=source[q+c]+correction;
      src[p+c]+=mix*(value-source[p+c]);
    }
  }
}
