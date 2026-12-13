import { cameraCornerRadius, fitCameraFrame } from './shared/camera-framing.ts';

/**
 * Screen recording in the Island or main-window renderer.
 *
 * The shell (electron/main.cjs) picks the screen and says start; this page
 * records it with the browser's own MediaRecorder and hands encoded chunks
 * back to be saved under Videos\Sakhi Recordings. No model, no upload: the
 * video goes from the screen to a file on this computer and nowhere else.
 */
export function installScreenRecorder(): () => void {
  const api = (window as any).sakhi;
  if (!api?.onRecordStart) return () => {};
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let videoStream: MediaStream | null = null;
  let micStream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  let micSource: MediaStreamAudioSourceNode | null = null;
  let micEnabled = false;
  let writes = Promise.resolve();
  let pendingBytes = 0;
  let noiseSuppression = true;
  let drawTimer: number | undefined;
  let startCompositor: (() => void) | null = null;
  let screenVideo: HTMLVideoElement | null = null;
  let camera: (CameraFrame & { image: HTMLImageElement; received: number }) | null = null;
  let frameIndex = 0;
  let decodingFrame = false;
  let starting = false;
  let stopRequested = false;
  let recorderError = '';

  type CameraFrame = { jpeg: string; x: number; y: number; width: number; height: number; shape: string };
  const offCamera = api.cam?.onRecordFrame?.((frame: CameraFrame | null) => {
    if (!screenVideo || recorder?.state === 'paused') return;
    if (!frame) { frameIndex++; camera = null; return; }
    if (decodingFrame) return;
    const image = new Image();
    const index = ++frameIndex;
    decodingFrame = true;
    image.onload = () => {
      decodingFrame = false;
      if (index === frameIndex && screenVideo) camera = { ...frame, image, received: performance.now() };
    };
    image.onerror = () => { decodingFrame = false; };
    image.src = frame.jpeg;
  });

  function stopCompositor() {
    window.clearInterval(drawTimer);
    drawTimer = undefined;
  }

  function clearComposite() {
    stopCompositor();
    startCompositor = null;
    if (screenVideo) { screenVideo.pause(); screenVideo.srcObject = null; }
    screenVideo = null;
    camera = null;
    frameIndex++;
  }

  const openMicrophone = () => navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression, autoGainControl: true },
    video: false,
  });

  const setMicEnabled = async (on: boolean): Promise<boolean> => {
    micEnabled = Boolean(on);
    if (!micEnabled) {
      micStream?.getTracks().forEach(t => t.stop());
      micSource?.disconnect();
      micStream = null;
      micSource = null;
      return false;
    }
    if (!audioCtx || !audioDest || !recorder || recorder.state !== 'recording') {
      return micEnabled;
    }
    try {
      if (!micStream || !micStream.getAudioTracks().some(t => t.readyState === 'live')) {
        const currentRecorder = recorder;
        const mic = await openMicrophone();
        if (recorder !== currentRecorder || recorder.state !== 'recording' || !micEnabled) {
          mic.getTracks().forEach(track => track.stop());
          return false;
        }
        micStream = mic;
        micSource = audioCtx.createMediaStreamSource(micStream);
        micSource.connect(audioDest);
      }
      micStream.getAudioTracks().forEach(t => { t.enabled = true; });
      if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {});
      return true;
    } catch {
      micEnabled = false;
      return false;
    }
  };
  (window as any).__sakhiRecSetMic = setMicEnabled;

  const releaseMedia = async () => {
    clearComposite();
    videoStream?.getTracks().forEach((t) => t.stop());
    micStream?.getTracks().forEach((t) => t.stop());
    stream?.getTracks().forEach((t) => t.stop());
    try { micSource?.disconnect(); } catch {}
    try { await audioCtx?.close(); } catch {}
    videoStream = null;
    micStream = null;
    stream = null;
    audioCtx = null;
    audioDest = null;
    micSource = null;
    micEnabled = false;
  };

  const finish = async () => {
    try {
      await releaseMedia();
      await writes;
      if (recorderError) throw new Error(recorderError);
      const result = await api.saveRecording();
      if (!result?.ok) throw new Error(result?.error || 'The recording could not be saved.');
    } catch (error) {
      api.recordingFailed((error as Error).message || 'The recording could not be saved.');
    } finally {
      recorder = null;
    }
  };

  function queueChunk(blob: Blob) {
    if (!blob.size || recorderError) return;
    if (pendingBytes + blob.size > 32 * 1024 * 1024) {
      recorderError = 'Storage could not keep up with the recording.';
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      return;
    }
    pendingBytes += blob.size;
    writes = writes.then(async () => {
      if (!recorderError) await api.appendRecording(new Uint8Array(await blob.arrayBuffer()));
    }).catch(() => {
      recorderError = 'The recording could not be written to disk.';
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    }).finally(() => { pendingBytes -= blob.size; });
  }

  const offStart = api.onRecordStart(async ({ sourceId, mic, noiseSuppression: filter = true }:
    { sourceId: string; mic: boolean; noiseSuppression?: boolean }) => {
    if (starting || recorder) return;
    starting = true;
    stopRequested = false;
    recorderError = '';
    noiseSuppression = filter;
    writes = Promise.resolve();
    pendingBytes = 0;
    micEnabled = mic;
    try {
      videoStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { mandatory: {
          chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId, maxFrameRate: 30, maxWidth: 3840, maxHeight: 3840,
        } } as unknown as MediaTrackConstraints,
      });
      audioCtx = new AudioContext();
      await audioCtx.resume();
      audioDest = audioCtx.createMediaStreamDestination();
      // Keep an audio clock running when the microphone is switched off.
      const silence = audioCtx.createConstantSource();
      silence.offset.value = 0;
      silence.connect(audioDest);
      silence.start();
      const desktop = screenVideo = document.createElement('video');
      desktop.muted = true;
      desktop.srcObject = videoStream;
      await desktop.play();
      const canvas = document.createElement('canvas');
      canvas.width = desktop.videoWidth;
      canvas.height = desktop.videoHeight;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx || !canvas.width || !canvas.height) throw new Error('The recording source did not provide a video frame.');
      // Limit the work submitted to the desktop encoder at higher resolutions.
      // A queued frame cannot be encoded after the recorder has stopped.
      const pixelCount = canvas.width * canvas.height;
      const frameRate = pixelCount >= 8_000_000 ? 8 : pixelCount > 2_100_000 ? 15 : 30;
      const composed = canvas.captureStream(frameRate);
      const composedTrack = composed.getVideoTracks()[0];
      stream = new MediaStream([composedTrack, ...audioDest.stream.getAudioTracks()]);
      const shadow = document.createElement('canvas');
      const shadowCtx = shadow.getContext('2d');
      let shadowKey = '';
      let shadowPadding = 0;
      const draw = () => {
        if (desktop.readyState < 2) return;
        const w = canvas.width;
        const h = canvas.height;
        ctx.drawImage(desktop, 0, 0, w, h);
        const frame = camera;
        if (!frame || performance.now() - frame.received > 1500) return;
        const frameWidth = frame.width * w;
        const frameHeight = frame.height * h;
        const aspectRatio = frame.shape === 'circle' ? 1 : frame.image.naturalWidth / frame.image.naturalHeight;
        const { width, height } = fitCameraFrame(frameWidth, frameHeight, aspectRatio);
        const x = Math.max(0, Math.min(w - width, frame.x * w + (frameWidth - width) / 2));
        const y = Math.max(0, Math.min(h - height, frame.y * h + (frameHeight - height) / 2));
        const outline = new Path2D();
        if (frame.shape === 'circle') outline.ellipse(0, 0, width / 2, height / 2, 0, 0, 2 * Math.PI);
        else outline.roundRect(-width / 2, -height / 2, width, height, cameraCornerRadius(width, height));
        if (shadowCtx) {
          const key = `${frame.shape}-${width}-${height}`;
          if (key !== shadowKey) {
            shadowKey = key;
            shadowPadding = Math.ceil(Math.min(width, height) * 0.25);
            shadow.width = width + shadowPadding * 2;
            shadow.height = height + shadowPadding * 2;
            shadowCtx.translate(shadow.width / 2, shadow.height / 2);
            shadowCtx.shadowColor = 'rgba(0, 0, 0, 0.75)';
            shadowCtx.shadowBlur = shadowPadding / 2;
            shadowCtx.fill(outline);
          }
          ctx.drawImage(shadow, x - shadowPadding, y - shadowPadding);
        }
        ctx.save();
        ctx.translate(x + width / 2, y + height / 2);
        ctx.clip(outline);
        ctx.drawImage(frame.image, -width / 2, -height / 2, width, height);
        ctx.restore();
      };
      startCompositor = () => {
        if (drawTimer !== undefined) return;
        draw();
        drawTimer = window.setInterval(draw, 1000 / frameRate);
      };
      // Always include an audio track via MediaStreamAudioDestinationNode so mic can toggle live mid-recording
      if (micEnabled) {
        try {
          micStream = await openMicrophone();
          micSource = audioCtx.createMediaStreamSource(micStream);
          micSource.connect(audioDest);
        } catch {
          micEnabled = false;
        }
      }
      const type = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
      const videoBitsPerSecond = Math.max(8_000_000, Math.min(32_000_000, Math.round(pixelCount * 3.5)));
      recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond, audioBitsPerSecond: 128_000 });
      recorder.ondataavailable = (e) => queueChunk(e.data);
      recorder.onstop = () => { void finish(); };
      recorder.onerror = () => { recorderError = 'Screen recording encountered an error.'; };
      /* The capture ending on its own (display change, lock) saves what there is. */
      videoStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (recorder && recorder.state !== 'inactive') recorder.stop();
      });
      recorder.start(1000);
      startCompositor();
      api.recordingStarted(micEnabled, { width: canvas.width, height: canvas.height, frameRate });
      if (stopRequested) recorder.stop();
    } catch (e) {
      await releaseMedia();
      recorder = null;
      api.recordingFailed((e as Error).message || 'The screen could not be recorded.');
    } finally {
      starting = false;
    }
  });
  const offStop = api.onRecordStop(() => {
    if (recorder) {
      if (recorder.state !== 'inactive') recorder.stop();
      return;
    }
    if (starting) stopRequested = true;
    else api.recordingFailed('No recording was running.');
  });
  const offPause = api.onRecordSetPaused?.((paused: boolean) => {
    if (!recorder || recorder.state === 'inactive') return;
    if (paused && recorder.state === 'recording') {
      recorder.pause();
      stopCompositor();
      micStream?.getAudioTracks().forEach(track => { track.enabled = false; });
    } else if (!paused && recorder.state === 'paused') {
      recorder.resume();
      micStream?.getAudioTracks().forEach(track => { track.enabled = micEnabled; });
      startCompositor?.();
    }
    api.recordingPaused(recorder.state === 'paused');
  });
  return () => { offStart?.(); offStop?.(); offCamera?.(); offPause?.(); clearComposite(); };
}
