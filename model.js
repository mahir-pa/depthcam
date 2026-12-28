const CDN='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const MODEL='https://huggingface.co/christianengel/DepthPro2-focal-ONNX/resolve/main/onnx/384x672/auto_s_fp16.onnx';
let ort,session,engine;
export async function loadModel(preference,progress){
 if(session&&(preference==='auto'||preference===engine))return engine;
 if(session){await session.release();session=null;}progress('Loading ONNX Runtime…');
 ort=await import(CDN+'ort.webgpu.min.mjs');ort.env.wasm.wasmPaths=CDN;ort.env.wasm.numThreads=1;
 const response=await fetch(MODEL);if(!response.ok)throw Error('Model download failed: '+response.status);
 const total=Number(response.headers.get('content-length'))||104000000, reader=response.body.getReader();let chunks=[],received=0;
 while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);received+=value.length;progress(`Downloading Depth Pro 2 S · ${Math.min(100,Math.round(received/total*100))}%`);}
 const bytes=new Uint8Array(received);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}chunks=[];
 let last;for(const ep of preference==='auto'?(navigator.gpu?['webgpu','wasm']:['wasm']):[preference]){try{progress(`Initializing ${ep.toUpperCase()}…`);session=await ort.InferenceSession.create(bytes,{executionProviders:[ep],graphOptimizationLevel:'all'});engine=ep;return ep;}catch(e){last=e;}}throw last;
}
export async function estimate(pixels,w,h){const n=w*h,channels=new Float32Array(n*3);for(let i=0;i<n;i++){channels[i]=pixels[i*4]/255;channels[i+n]=pixels[i*4+1]/255;channels[i+2*n]=pixels[i*4+2]/255;}const tensor=new ort.Tensor('float32',channels,[1,3,h,w]);const result=await session.run({pixel_values:tensor});const depth=result.depth_meters||result[session.outputNames[0]],focal=result.f_px;if(!depth||depth.data.length!==n)throw Error('Unexpected depth output');return{depth:new Float32Array(depth.data),focal:focal?.data[0]||w};}
