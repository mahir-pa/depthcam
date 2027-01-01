// Depth Pro 2 S single-frame inference; matches the model author's runtime.
const CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/';
const MODELS = {
  fast: 'https://huggingface.co/christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_fp16.onnx',
  accurate: 'https://huggingface.co/christianengel/DepthPro2-focal-ONNX/resolve/main/onnx/384x672/auto_s_fp16.onnx'
};
const cache = new Map();
let quality;

let ort, session, engine;

async function download(mode, progress) {
  if (cache.has(mode)) return cache.get(mode);
  const response = await fetch(MODELS[mode]);
  if (!response.ok) throw Error('Model download failed: ' + response.status);
  const total = Number(response.headers.get('content-length')) || (mode === 'fast' ? 51000000 : 104000000);
  const reader = response.body.getReader(), chunks = [];
  let received = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    progress('Downloading Depth Pro 2 S · ' + Math.min(100, Math.round(received / total * 100)) + '%');
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  cache.set(mode, bytes);
  return bytes;
}

async function predict(activeSession, channels, w, h, fov = 65.6) {
  const tensor = new ort.Tensor('float32', channels, [1, 3, h, w]);
  const focal = w / (2 * Math.tan(fov * Math.PI / 360));
  const fixed = activeSession.inputNames.includes('f_px') ? new ort.Tensor('float32', Float32Array.of(focal), [1]) : null;
  let result;
  try {
    result = await activeSession.run(fixed ? {pixel_values: tensor, f_px: fixed} : {pixel_values: tensor});
    const depth = result.depth_meters;
    if (!depth || depth.data.length !== w * h) throw Error('Unexpected depth output dimensions');
    const values = new Float32Array(depth.data);
    if (!values.some(v => Number.isFinite(v) && v > 0)) throw Error('Model returned no valid depth values');
    return {depth: values, focal: result.f_px?.data[0] || focal};
  } finally {
    tensor.dispose();
    fixed?.dispose();
    if (result) for (const output of Object.values(result)) output.dispose();
  }
}

export async function loadModel(preference, progress, mode = 'fast') {
  if (session && quality === mode && (preference === 'auto' || preference === engine)) return engine;
  if (session) { await session.release(); session = null; }
  progress('Loading ONNX Runtime…');
  ort = await import(CDN + 'ort.webgpu.min.mjs');
  ort.env.wasm.wasmPaths = CDN;
  ort.env.wasm.numThreads = 1;
  const bytes = await download(mode, progress);
  const candidates = preference === 'auto'
    ? (navigator.gpu ? ['webgpu', 'wasm'] : ['wasm'])
    : [preference];
  const failures = [];
  for (const ep of candidates) {
    let candidate;
    try {
      progress('Initializing ' + ep.toUpperCase() + '…');
      candidate = await ort.InferenceSession.create(bytes, {executionProviders: [ep]});
      // Some GPU errors appear only during the first inference, not at model load.
      progress('Checking ' + ep.toUpperCase() + ' with a test frame…');
      const probe = new Float32Array(3 * 384 * 672).fill(0.5);
      await predict(candidate, probe, 672, 384);
      session = candidate;
      engine = ep;
      quality = mode;
      return ep;
    } catch (e) {
      failures.push(ep.toUpperCase() + ': ' + (e?.message || String(e)));
      if (candidate) { try { await candidate.release(); } catch {} }
      console.warn('Depth Pro 2 provider failed', ep, e);
    }
  }
  throw Error(failures.join(' | '));
}

export async function estimate(pixels, w, h, fov) {
  if (!session) throw Error('Model not initialized');
  const n = w*h, channels = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    channels[i] = pixels[i*4]/255;
    channels[i+n] = pixels[i*4+1]/255;
    channels[i+2*n] = pixels[i*4+2]/255;
  }
  return predict(session, channels, w, h, fov);
}
