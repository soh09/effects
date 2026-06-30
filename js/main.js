import { Renderer }  from './renderer.js';
import { Pipeline }  from './pipeline.js';
import { UI }        from './ui.js';

const canvas     = document.getElementById('glcanvas');
const startScreen = document.getElementById('start-screen');
const startBtn    = document.getElementById('start-btn');
const errorMsg    = document.getElementById('error-msg');
const fpsDisplay  = document.getElementById('fps-counter');

let renderer, pipeline, ui, webcamTex, video;
let running   = false;
let frameCount = 0;
let fpsAccum   = 0;
let lastTs     = 0;

startBtn.addEventListener('click', startCamera);
document.getElementById('cam-off-btn').addEventListener('click', stopCamera);

async function startCamera() {
  startBtn.disabled = true;
  startBtn.textContent = 'CONNECTING…';
  errorMsg.textContent = '';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width:  { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user',
      },
      audio: false,
    });

    video             = document.createElement('video');
    video.srcObject   = stream;
    video.playsInline = true;
    video.muted       = true;
    await video.play();

    // Size the canvas to match the real camera resolution
    canvas.width  = video.videoWidth  || 1280;
    canvas.height = video.videoHeight || 720;

    renderer  = new Renderer(canvas);
    pipeline  = new Pipeline(renderer);
    pipeline.resize(canvas.width, canvas.height);
    ui        = new UI();
    webcamTex = renderer.createVideoTexture();

    startScreen.style.display = 'none';
    running = true;
    requestAnimationFrame(loop);

  } catch (err) {
    errorMsg.textContent = `Camera error: ${err.message}`;
    startBtn.disabled    = false;
    startBtn.textContent = 'TRY AGAIN';
  }
}

function stopCamera() {
  running = false;
  if (video) {
    video.srcObject.getTracks().forEach(t => t.stop());
    video.srcObject = null;
  }
  fpsDisplay.textContent = '-- FPS';
  startScreen.style.display = 'flex';
  startBtn.disabled    = false;
  startBtn.textContent = 'ACTIVATE CAMERA';
  errorMsg.textContent = '';
}

function loop(ts) {
  if (!running) return;
  requestAnimationFrame(loop);

  const time = ts / 1000.0;
  const dt   = time - lastTs;
  lastTs     = time;

  // FPS counter — update once per second
  frameCount++;
  fpsAccum += dt;
  if (fpsAccum >= 1.0) {
    fpsDisplay.textContent = `${frameCount} FPS`;
    frameCount = 0;
    fpsAccum   = 0;
  }

  // Upload current webcam frame to GPU (only when data is available)
  if (video.readyState >= 2) {
    renderer.uploadVideoFrame(webcamTex, video);
  }

  const uniforms = ui.getUniforms(time);
  pipeline.render(webcamTex, uniforms, time);
}
