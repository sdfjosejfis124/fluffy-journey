import { createCamera, cameraError } from './camera.mjs';
import { recognize, rectify, perspective } from './engine.mjs';

export const REFERENCE = Object.freeze([
  'RBGYHPRB', 'PYHGPRGY', 'GBPRYHBP', 'HYRBGPGH', 'PBHGYRBY',
  'GYRPHBPG', 'RHPBYGRH', 'BGYHRPBY', 'PRBGPYHG'
].join('').split(''));

export function frameMetrics(cells, reference = null) {
  return {
    confidence: cells.reduce((sum, cell) => sum + cell.confidence, 0) / cells.length,
    correct: reference ? cells.filter((cell, i) => cell.id === reference[i]).length : null,
    total: cells.length
  };
}

export function createFrameGate(interval = 250) {
  let lastAt = -Infinity, lastFrame = -Infinity;
  return (now, frame) => {
    if (now - lastAt < interval || frame === lastFrame) return false;
    lastAt = now;
    lastFrame = frame;
    return true;
  };
}

export function setupLive(element, createGem, typeName) {
  const video = element('liveVideo');
  const overlay = element('liveOverlay');
  const notice = message => { element('liveStatus').textContent = message; };
  const start = element('liveStart');
  const stopButton = element('liveStop');
  const preview = element('livePreview');
  const reset = element('liveReset');
  const reference = element('liveReference');
  const frame = document.createElement('canvas');
  const ctx = frame.getContext('2d', { willReadFrequently: true });
  const cornerNames = ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'];
  const tiles = REFERENCE.map(id => {
    const tile = document.createElement('span');
    tile.className = 'tile live-tile';
    const known = tile.cloneNode();
    known.append(createGem(id));
    known.setAttribute('aria-label', typeName(id));
    element('referenceBoard').append(known);
    tile.append(createGem(null));
    element('liveBoard').append(tile);
    return tile;
  });
  let points = [], handle = null, active = false, gate = createFrameGate();
  let previousAt = null, measuredFps = null, lastUpdate = null, width = 0, height = 0;
  let latest = null;
  const camera = createCamera(video, navigator.mediaDevices, () => stop('카메라 연결이 끊겼습니다. 다시 켜 주세요.'));

  function drawCorners() {
    const pen = overlay.getContext('2d');
    pen.clearRect(0, 0, overlay.width, overlay.height);
    pen.strokeStyle = '#ffe887';
    pen.fillStyle = '#ffe887';
    pen.lineWidth = 2;
    pen.beginPath();
    points.forEach(({x, y}, i) => {
      if (i === 0) pen.moveTo(x * overlay.width, y * overlay.height);
      else pen.lineTo(x * overlay.width, y * overlay.height);
    });
    if (points.length === 4) pen.closePath();
    pen.stroke();
    points.forEach(({x, y}) => {
      pen.beginPath();
      pen.arc(x * overlay.width, y * overlay.height, 5, 0, Math.PI * 2);
      pen.fill();
    });
  }

  function showAccuracy() {
    element('liveAccuracy').textContent = reference.checked && latest
      ? latest.correct + '/' + latest.total + ' · ' + Math.round(latest.correct / latest.total * 100) + '%'
      : reference.checked ? '측정 대기' : '정답 보드 필요';
  }

  function clearResults() {
    latest = null;
    lastUpdate = null;
    previousAt = null;
    measuredFps = null;
    gate = createFrameGate();
    element('liveSpeed').textContent = '—';
    element('liveConfidence').textContent = '—';
    element('liveBoard').hidden = true;
    showAccuracy();
  }

  function promptCorner() {
    reset.disabled = points.length === 0;
    notice(points.length < 4
      ? (points.length + 1) + '/4 · 영상에서 ' + cornerNames[points.length] + ' 모서리를 누르세요.'
      : '분석 중입니다. 보드가 움직이면 모서리를 다시 지정하세요.');
  }

  function stop(message = '') {
    active = false;
    if (handle !== null) cancelAnimationFrame(handle);
    handle = null;
    camera.stop();
    points = [];
    width = height = 0;
    preview.hidden = true;
    start.disabled = false;
    stopButton.disabled = true;
    reset.disabled = true;
    clearResults();
    notice(message);
  }

  function tick(now) {
    if (!active) return;
    handle = requestAnimationFrame(tick);
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      if (lastUpdate !== null && now - lastUpdate > 1800) {
        clearResults();
        notice('영상 신호를 기다리고 있습니다.');
      }
      return;
    }
    if (width !== video.videoWidth || height !== video.videoHeight) {
      width = video.videoWidth;
      height = video.videoHeight;
      const scale = Math.min(1, 640 / Math.max(width, height));
      frame.width = overlay.width = Math.round(width * scale);
      frame.height = overlay.height = Math.round(height * scale);
      points = [];
      clearResults();
      drawCorners();
      promptCorner();
    }
    if (points.length !== 4) return;
    if (!gate(now, video.currentTime)) {
      if (lastUpdate !== null && now - lastUpdate > 1800) {
        clearResults();
        notice('영상 갱신이 지연되고 있습니다. 계속되면 카메라를 다시 켜 주세요.');
        gate(now, video.currentTime);
      }
      return;
    }
    const began = performance.now();
    let cells;
    try {
      ctx.drawImage(video, 0, 0, frame.width, frame.height);
      const pixels = ctx.getImageData(0, 0, frame.width, frame.height);
      const corners = points.map(({x, y}) => ({x: x * frame.width, y: y * frame.height}));
      cells = recognize(rectify(pixels, corners, 28));
    } catch {
      stop('영상 프레임을 읽을 수 없습니다. 카메라를 다시 켜 주세요.');
      return;
    }
    const milliseconds = performance.now() - began;
    if (previousAt !== null) {
      const fps = 1000 / (now - previousAt);
      measuredFps = measuredFps === null ? fps : measuredFps * 0.75 + fps * 0.25;
    } else {
      promptCorner();
    }
    lastUpdate = previousAt = now;
    latest = frameMetrics(cells, REFERENCE);
    element('liveSpeed').textContent = milliseconds.toFixed(1) + ' ms · ' +
      (measuredFps === null ? 'FPS 측정 중' : measuredFps.toFixed(1) + ' FPS');
    element('liveConfidence').textContent = Math.round(latest.confidence * 100) + '%';
    showAccuracy();
    cells.forEach(({id, uncertain}, i) => {
      const tile = tiles[i];
      if (tile.dataset.kind !== (id || '')) {
        tile.replaceChildren(createGem(id));
        tile.dataset.kind = id || '';
        tile.setAttribute('aria-label', typeName(id));
      }
      tile.dataset.uncertain = String(uncertain);
    });
    element('liveBoard').hidden = false;
  }

  start.onclick = async () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      notice('실시간 카메라는 HTTPS 또는 PC의 localhost에서 사용할 수 있습니다.');
      return;
    }
    preview.hidden = false;
    start.disabled = true;
    stopButton.disabled = false;
    active = true;
    notice('카메라 권한을 확인하고 첫 영상을 기다리는 중입니다.');
    const opening = camera.start();
    handle = requestAnimationFrame(tick);
    try {
      await opening;
    } catch (error) {
      stop(cameraError(error));
    }
  };
  stopButton.onclick = () => stop('실시간 카메라를 종료했습니다.');
  reset.onclick = () => {
    points = [];
    clearResults();
    drawCorners();
    promptCorner();
  };
  reference.onchange = showAccuracy;
  overlay.onclick = event => {
    if (!width || points.length === 4) return;
    const bounds = overlay.getBoundingClientRect();
    const point = {
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height
    };
    points.push(point);
    if (points.length === 4) {
      try {
        perspective(points.map(({x, y}) => ({x: x * frame.width, y: y * frame.height})));
      } catch (error) {
        points.pop();
        notice(error.message + ' 왼쪽 아래를 다시 누르거나 모서리를 초기화하세요.');
        return;
      }
    }
    drawCorners();
    promptCorner();
  };
  window.addEventListener('pagehide', () => stop());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active) stop('화면이 백그라운드로 이동해 카메라를 종료했습니다.');
  });
  return { stop };
}