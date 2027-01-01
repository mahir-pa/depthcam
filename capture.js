// Rendered canvas capture. Files remain in this tab until saved or shared.
export function createCapture(canvas) {
  const $ = id => document.getElementById(id);
  let recorder, stream, timer, started, captured, url;
  let ready = false, finishing = false;

  function buttons() {
    const recording = recorder?.state === 'recording';
    $('snapshot').disabled = !ready || recording || finishing;
    $('record').disabled = finishing || (!ready && !recording) || !window.MediaRecorder || !canvas.captureStream;
    $('record').textContent = recording ? '■ Stop recording' : finishing ? 'Saving…' : '● Record';
    $('record').classList.toggle('recording', recording);
    $('recordTime').hidden = !recording;
  }

  function elapsed() {
    const secs = Math.floor((performance.now() - started) / 1000);
    $('recordTime').textContent = 'REC ' + String(Math.floor(secs / 60)).padStart(2,'0') + ':' + String(secs % 60).padStart(2,'0');
  }

  function present(blob) {
    if (!blob?.size) { $('captureNotice').textContent = 'No frames were captured. Please try again.'; return; }
    const video = blob.type.startsWith('video/');
    const ext = video ? (blob.type.includes('mp4') ? 'mp4' : 'webm') : 'png';
    const date = new Date().toISOString().replace(/[:.]/g,'-');
    captured = new File([blob], 'depthcam-' + date + '.' + ext, {type: blob.type});
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(captured);
    $('capturePreview').hidden = false;
    $('capturePhoto').hidden = video;
    $('captureVideo').hidden = !video;
    if (video) {
      $('capturePhoto').removeAttribute('src');
      $('captureVideo').src = url;
    } else {
      $('captureVideo').pause();
      $('captureVideo').removeAttribute('src');
      $('capturePhoto').src = url;
    }
    $('captureFilename').textContent = captured.name;
    $('captureNotice').textContent = 'Capture ready. Save to your device or use Share.';
    $('saveCapture').href = url;
    $('saveCapture').download = captured.name;
    $('shareCapture').hidden = !navigator.canShare?.({files:[captured]});
  }

  $('snapshot').onclick = () => {
    if (!ready) return;
    canvas.toBlob(present,'image/png');
  };

  function stop() {
    if (recorder?.state === 'recording') {
      finishing = true;
      recorder.stop();
      buttons();
    }
  }

  $('record').onclick = () => {
    if (recorder?.state === 'recording') { stop(); return; }
    if (!ready || finishing) return;
    try {
      // Repaint a separate recording canvas so still frames keep their real duration.
      const recordingCanvas = document.createElement('canvas');
      recordingCanvas.width = canvas.width;
      recordingCanvas.height = canvas.height;
      const recordingContext = recordingCanvas.getContext('2d');
      recordingContext.drawImage(canvas,0,0);
      stream = recordingCanvas.captureStream(24);
      const track = stream.getVideoTracks()[0];
      const types = ['video/mp4;codecs=avc1.42001E','video/mp4','video/webm;codecs=vp8','video/webm'];
      const mimeType = types.find(type => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, {...(mimeType ? {mimeType} : {}),videoBitsPerSecond: 2500000});
      const active = recorder, chunks = [];
      active.ondataavailable = e => { if(e.data.size) chunks.push(e.data); };
      active.onerror = () => { $('captureNotice').textContent = 'Recording failed. Try a shorter recording or another browser.'; stop(); };
      active.onstop = () => {
        clearInterval(timer);
        const mime = active.mimeType || chunks[0]?.type || 'video/webm';
        stream.getTracks().forEach(t => t.stop());
        recorder = stream = null;
        finishing = false;
        present(new Blob(chunks,{type:mime}));
        buttons();
      };
      active.start(1000);
      started = performance.now();
      elapsed();
      track.requestFrame?.();
      // Request a frame even if the scene stays still, so the video has duration.
      timer = setInterval(() => {
        recordingContext.drawImage(canvas,0,0);
        track.requestFrame?.();
        elapsed();
      }, 1000/24);
      $('captureNotice').textContent = 'Recording the rendered image locally. Tap Stop recording when finished.';
      buttons();
    } catch (error) {
      clearInterval(timer);
      stream?.getTracks().forEach(t => t.stop());
      stream = recorder = null;
      finishing = false;
      buttons();
      $('captureNotice').textContent = 'Recording unavailable: ' + error.message;
    }
  };

  $('shareCapture').onclick = async () => {
    if (!captured || !navigator.canShare?.({files:[captured]})) return;
    try { await navigator.share({files:[captured],title:'Depthcam capture'}); }
    catch (e) { if(e.name!=='AbortError') $('captureNotice').textContent='Sharing unavailable. Use Save file instead.'; }
  };

  return {
    setReady(value) { ready = value; buttons(); },
    stop
  };
}
