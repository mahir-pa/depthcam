import{loadModel,estimate}from './model.js?v=3';import{render,palettes}from './render.js?v=3';
const $=id=>document.getElementById(id),canvas=$('output'),input=$('input'),video=$('video'),ctx=input.getContext('2d',{willReadFrequently:true}),w=canvas.width,h=canvas.height;
const controls={near:['Near plane',.1,5,.1,.3,' m'],far:['Far plane',.5,30,.5,8,' m'],contrast:['Contrast',.25,3,.05,1,''],mix:['Original blend',0,100,1,0,'%'],spacing:['Dot spacing',3,28,1,9,' px'],dotSize:['Dot size',.15,1.5,.05,.7,''],angle:['Point cloud rotation',-50,50,1,0,'°'],smooth:['Temporal smoothing',0,90,1,25,'%']};
const settings={mode:'depth'};let frame=null,source=null,stream=null,fileURL=null,modelReady=false,loading=null,generation=0,paused=false,recorder=null,sourceType='',lastTime=-1,previousDepth=null,previousRGB=null,inFlight=null,lastCompleted=0,avgLatency=0,renderPending=false;
for(const [key,[label,min,max,step,value]]of Object.entries(controls))$('sliders').insertAdjacentHTML('beforeend',`<label for="${key}">${label}<output id="${key}Val"></output></label><input id="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">`);
const message=t=>{if ($('message').textContent!==t) $('message').textContent=t;},status=t=>$('status').textContent=t;
function redraw(){if(renderPending)return;renderPending=true;requestAnimationFrame(()=>{renderPending=false;render(canvas,frame,settings);});}
$('fov').oninput=()=>{$('fovVal').textContent=$('fov').value+'°';};
$('fov').onchange=()=>{previousDepth=null;previousRGB=null;if(sourceType==='image'&&modelReady&&!inFlight)loop(generation);};
$('slowVideo').onchange=()=>{if(sourceType==='video')video.playbackRate=$('slowVideo').checked?Math.max(.125,Math.min(1,1000/(12*Math.max(avgLatency,1)))):1;};

function values(){for(const [key,control] of Object.entries(controls)){settings[key]=Number($(key).value);$(`${key}Val`).textContent=settings[key]+control[5];}settings.mix/=100;settings.smooth/=100;settings.palette=$('palette').value;settings.invert=$('invert').checked;$('gradient').style.background=`linear-gradient(90deg,${palettes[settings.palette].map(c=>`rgb(${c.join(',')})`).join(',')})`;redraw();}
for(const key in controls)$(key).addEventListener('input',values);$('palette').onchange=values;$('invert').onchange=values;for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{settings.mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('selected',x===b));$('modeLabel').textContent=b.textContent.slice(2).trim().toUpperCase();redraw();};$('reset').onclick=()=>{for(const key in controls)$(key).value=controls[key][4];$('palette').value='thermal';$('invert').checked=false;document.querySelector('[data-mode=depth]').click();values();};values();
async function ready(){if(modelReady)return true;if(loading)return loading;if(inFlight)await inFlight.catch(()=>{});if(modelReady)return true;if(loading)return loading;loading=(async()=>{try{status('Loading model');$('engine').disabled=true;$('quality').disabled=true;const ep=await loadModel($('engine').value,t=>{status(t);message(t);},$('quality').value);modelReady=true;status(`Depth Pro 2 S · ${$('quality').value==='fast'?'FAST':'AUTO LENS'} · ${ep.toUpperCase()}`);message('Model ready. Choose camera or upload media.');$('start').textContent='Model ready';return true;}catch(e){status('Model unavailable');message('Could not initialize model: '+e.message+'. Try a different engine or the demo.');return false;}finally{$('engine').disabled=false;$('quality').disabled=false;loading=null;}})();return loading;}
$('start').onclick=ready;$('quality').onchange=$('engine').onchange=()=>{if(sourceType&&sourceType!=='demo')stop();modelReady=false;$('fov').disabled=$('quality').value==='accurate';$('qualityNote').textContent=$('quality').value==='fast'?'Fast mode uses an approximate camera field of view. Adjust the lens for a better scale.':'Auto lens predicts camera focal length on each frame; this is slower.';status('Model not loaded');$('start').textContent='Load Depth Pro 2';};
function stop(){generation++;paused=false;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}video.pause();video.srcObject=null;video.removeAttribute('src');if(fileURL){URL.revokeObjectURL(fileURL);fileURL=null;}if(recorder?.state==='recording')recorder.stop();source=null;sourceType='';previousDepth=null;previousRGB=null;lastTime=-1;lastCompleted=0;avgLatency=0;video.playbackRate=1;$('stop').disabled=true;$('pause').disabled=true;$('pause').textContent='Pause';$('sourceLabel').textContent='STOPPED';$('performance').textContent='— AI FPS';}
function activate(label,type){sourceType=type;frame=null;$('performance').textContent='— AI FPS';$('empty').hidden=true;$('sourceLabel').textContent=label;$('stop').disabled=false;$('pause').disabled=type==='image'||type==='demo';$('snapshot').disabled=true;$('record').disabled=true;}
function paint(){if(!source)return false;const sw=source.videoWidth||source.naturalWidth,sh=source.videoHeight||source.naturalHeight;if(!sw||!sh)return false;const scale=Math.max(w/sw,h/sh),dw=sw*scale,dh=sh*scale;ctx.drawImage(source,(w-dw)/2,(h-dh)/2,dw,dh);return true;}
function show(rgb,depth,focal){frame={rgb,depth,focal};render(canvas,frame,settings);$('snapshot').disabled=false;$('record').disabled=typeof MediaRecorder==='undefined'||!canvas.captureStream;}
// Blend stable pixels only: moving edges should not inherit stale depth.
function stabilize(depth,rgb){
  if(previousDepth&&previousRGB&&settings.smooth){
    const now=rgb.data,old=previousRGB.data;
    for(let i=0,j=0;i<depth.length;i++,j+=4){
      const d=depth[i],p=previousDepth[i];
      if(!Number.isFinite(d)||!Number.isFinite(p))continue;
      const change=Math.abs(now[j]-old[j])+Math.abs(now[j+1]-old[j+1])+Math.abs(now[j+2]-old[j+2]);
      const delta=Math.abs(d-p)/Math.max(.1,d,p);
      const blend=settings.smooth*Math.max(0,1-change/90)*Math.max(0,1-delta/.3);
      depth[i]=d+(p-d)*blend;
    }
  }
  previousDepth=depth;previousRGB=rgb;
}

async function loop(id){
  if(id!==generation||!source)return;
  if(paused||inFlight||source===video&&(video.readyState<2||video.currentTime===lastTime)){
    requestAnimationFrame(()=>loop(id));return;
  }
  if(!paint()){requestAnimationFrame(()=>loop(id));return;}
  if(sourceType==='video'&&video.currentTime<lastTime){previousDepth=null;previousRGB=null;}
  lastTime=video.currentTime;
  const rgb=ctx.getImageData(0,0,w,h),t=performance.now();
  const task=estimate(rgb.data,w,h,Number($('fov').value));inFlight=task;
  try{
    const prediction=await task;
    if(id!==generation)return;
    stabilize(prediction.depth,rgb);
    show(rgb,prediction.depth,prediction.focal);
    const now=performance.now(),latency=now-t;
    avgLatency=avgLatency?avgLatency*.75+latency*.25:latency;
    const fps=1000/(lastCompleted?now-lastCompleted:latency);lastCompleted=now;
    $('performance').textContent=fps.toFixed(1)+' AI FPS';
    if(sourceType==='video'&&$('slowVideo').checked){
      const rate=Math.max(.125,Math.min(1,1000/(12*avgLatency)));
      if(Math.abs(rate-video.playbackRate)>.03)video.playbackRate=rate;
    }
    message('Depth Pro 2 S · '+Math.round(avgLatency)+' ms/frame'+($('quality').value==='fast'?' · approximate lens':' · auto lens')+(sourceType==='video'&&video.playbackRate<1?' · '+Math.round(video.playbackRate*100)+'% playback speed':''));
  }catch(e){
    if(id!==generation)return;
    message('Inference failed: '+e.message);status('Inference error');stop();modelReady=false;return;
  }finally{if(inFlight===task)inFlight=null;}
  if(id===generation&&sourceType!=='image')requestAnimationFrame(()=>loop(id));
}
$('camera').onclick=async()=>{stop();const id=generation;try{if(!await ready()||id!==generation)return;const feed=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:672},height:{ideal:384},frameRate:{ideal:24,max:30}},audio:false});if(id!==generation){feed.getTracks().forEach(t=>t.stop());return;}stream=feed;video.srcObject=stream;await video.play();source=video;activate('LIVE CAMERA','camera');loop(id);}catch(e){message('Camera unavailable: '+e.message);}};
$('upload').onclick=()=>$('file').click();$('file').onchange=async()=>{const file=$('file').files[0];$('file').value='';if(!file)return;stop();const id=generation;if(!await ready()||id!==generation)return;fileURL=URL.createObjectURL(file);try{if(file.type.startsWith('image/')){const img=new Image();img.src=fileURL;await img.decode();if(id!==generation)return;source=img;activate('PHOTO','image');}else{video.src=fileURL;await video.play();if(id!==generation)return;source=video;activate('UPLOADED VIDEO','video');if($('slowVideo').checked)video.playbackRate=.25;}loop(id);}catch(e){message('Unable to open media: '+e.message);}};
$('stop').onclick=stop;$('pause').onclick=()=>{paused=!paused;if(paused)video.pause();else video.play().catch(()=>{});$('pause').textContent=paused?'Resume':'Pause';};
function demo(){stop();activate('SYNTHETIC DEMO','demo');const rgb=ctx.createImageData(w,h),depth=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,u=x/w,v=y/h;let d=9-4*v,c=[35+v*65,55+v*75,85+v*80];const dx=(u-.48)*1.6,dy=v-.43;if(dx*dx+dy*dy<.13*.13){d=1.5-Math.sqrt(.13*.13-dx*dx-dy*dy);c=[216,185,152];}else if(Math.abs(dx)<.21&&v>.54&&v<.92){d=1.7+Math.abs(dx);c=[55,100,135];}else if(u>.73&&u<.86&&v>.22&&v<.83){d=4;c=[115,76,58];}else if(u>.06&&u<.25&&v>.12&&v<.62){d=7;c=[130,150,160];}depth[i]=d;rgb.data.set([...c,255],i*4);}ctx.putImageData(rgb,0,0);show(rgb,depth,w*.8);$('performance').textContent='DEMO';message('Synthetic sample scene — not an AI inference result.');}$('demo').onclick=demo;$('tryDemo').onclick=demo;
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}$('snapshot').onclick=()=>canvas.toBlob(b=>{if(b)download(b,'depthcam.png');},'image/png');$('record').onclick=()=>{if(recorder?.state==='recording'){recorder.stop();return;}try{const capture=canvas.captureStream(30),type=['video/webm;codecs=vp9','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t)),chunks=[];recorder=new MediaRecorder(capture,type?{mimeType:type}:{});recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=()=>{download(new Blob(chunks,{type:recorder.mimeType}),'depthcam.'+(recorder.mimeType.includes('mp4')?'mp4':'webm'));capture.getTracks().forEach(t=>t.stop());$('record').textContent='Record effect';};recorder.start();$('record').textContent='Stop recording';}catch(e){message(e.message);}};
canvas.onmousemove=e=>{if(!frame)return;const r=canvas.getBoundingClientRect(),x=Math.floor((e.clientX-r.left)/r.width*w),y=Math.floor((e.clientY-r.top)/r.height*h),d=frame.depth[y*w+x];$('depthReadout').textContent=Number.isFinite(d)?d.toFixed(2)+' m':'∞ m';};window.addEventListener('pagehide',()=>stream?.getTracks().forEach(t=>t.stop()));
