export const palettes={thermal:[[255,45,63],[255,200,40],[10,209,184],[33,42,191]],neon:[[236,255,78],[36,255,192],[124,47,255],[16,8,35]],mono:[[255,255,255],[0,0,0]],ocean:[[216,255,255],[28,205,240],[9,75,165],[4,8,40]],ember:[[255,246,173],[255,125,20],[166,20,54],[10,5,23]],source:[[255,255,255],[0,0,0]]};
const clamp=v=>Math.max(0,Math.min(1,v));
const luts={};
for(const [name,colors] of Object.entries(palettes)){
  const lut=new Uint8ClampedArray(256*3);
  for(let i=0;i<256;i++){
    const v=i/255*(colors.length-1),a=Math.floor(v),b=Math.min(a+1,colors.length-1),f=v-a;
    for(let c=0;c<3;c++)lut[i*3+c]=colors[a][c]+(colors[b][c]-colors[a][c])*f;
  }
  luts[name]=lut;
}
let buffer;

export function render(canvas,frame,s){
  if(!frame)return;
  const {rgb,depth,focal}=frame,w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d');
  const {mode,near,far,contrast,invert,spacing,dotSize,mix,angle,palette}=s;
  if(mode==='original'){ctx.putImageData(rgb,0,0);return;}
  const lut=luts[palette],pixels=rgb.data,scale=1/Math.max(.01,far-near),power=1/contrast;
  const norm=d=>{
    let t=clamp((d-near)*scale);
    if(power!==1)t=Math.pow(t,power);
    return invert?1-t:t;
  };
  if(mode==='dots'||mode==='point'){
    ctx.fillStyle='#050608';ctx.fillRect(0,0,w,h);
    const points=[],rad=angle*Math.PI/180,co=Math.cos(rad),si=Math.sin(rad),step=spacing;
    for(let y=step/2;y<h;y+=step)for(let x=step/2;x<w;x+=step){
      const i=Math.floor(y)*w+Math.floor(x),d=depth[i];
      if(!Number.isFinite(d)||d>far||d<near)continue;
      let px=x,py=y,z=d;
      if(mode==='point'){
        const X=(x-w/2)*d/focal,Y=(y-h/2)*d/focal,pivot=(near+far)/2;
        z=si*X+co*(d-pivot)+pivot;if(z<.05)continue;
        px=w/2+focal*(co*X-si*(d-pivot))/z;py=h/2+focal*Y/z;
      }
      const t=norm(d),k=Math.round(t*255)*3,j=i*4;
      const c=palette==='source'?
        [pixels[j],pixels[j+1],pixels[j+2]]:
        [lut[k]*(1-mix)+pixels[j]*mix,lut[k+1]*(1-mix)+pixels[j+1]*mix,lut[k+2]*(1-mix)+pixels[j+2]*mix];
      const p={x:px,y:py,z,r:Math.max(.5,step*dotSize*(1-.65*t)*.5),c};
      if(mode==='point')points.push(p);else dot(ctx,p);
    }
    if(mode==='point'){points.sort((a,b)=>b.z-a.z);for(const p of points)dot(ctx,p);}
    return;
  }
  if(!buffer||buffer.width!==w||buffer.height!==h)buffer=ctx.createImageData(w,h);
  const out=buffer.data,source=palette==='source';
  for(let i=0,j=0;i<depth.length;i++,j+=4){
    const d=depth[i];
    if(mode==='mask'){
      const visible=Number.isFinite(d)&&d>=near&&d<=far;
      out[j]=visible?pixels[j]:5;out[j+1]=visible?pixels[j+1]:6;out[j+2]=visible?pixels[j+2]:8;
    }else{
      const t=norm(Number.isFinite(d)?d:far),k=Math.round(t*255)*3;
      const light=mode==='contour'&&Math.abs(t*18-Math.round(t*18))>=.09?.13:1;
      out[j]=(source?pixels[j]:lut[k]*(1-mix)+pixels[j]*mix)*light;
      out[j+1]=(source?pixels[j+1]:lut[k+1]*(1-mix)+pixels[j+1]*mix)*light;
      out[j+2]=(source?pixels[j+2]:lut[k+2]*(1-mix)+pixels[j+2]*mix)*light;
    }
    out[j+3]=255;
  }
  ctx.putImageData(buffer,0,0);
}
function dot(ctx,p){
  ctx.fillStyle=`rgb(${Math.round(p.c[0])},${Math.round(p.c[1])},${Math.round(p.c[2])})`;
  ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();
}
