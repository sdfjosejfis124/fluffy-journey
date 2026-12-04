import { COLS, TYPES, adjacent, recommendations, newBoard, playMove, rectify, recognize } from './engine.mjs';
import { cameraError, createCamera } from './camera.mjs';
import { setupLive } from './live.mjs';

const $ = id => document.getElementById(id);
const say = text => { $('status').textContent = text; };
const video = $('video');
const source = $('source');
const live = setupLive($, gem, id => TYPES.find(type => type.id === id)?.name || '미인식');
const original = document.createElement('canvas');
const corners = ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'];
const photo = { board: null, uncertainty: [], move: 0 };
const game = { board: null, score: 0, move: -1 };
let mode = 'photo', selected = -1, editing = -1, points = [], imageRequest = 0;
const camera = createCamera(video, navigator.mediaDevices, () => {
  stopCamera();
  say('카메라 연결이 끊겼습니다. 다시 켜 주세요.');
});

function stopCamera() {
  camera.stop();
  $('capture').disabled = true;
  $('camera').hidden = true;
  $('start').disabled = false;
}

$('start').onclick = async () => {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    say('카메라는 HTTPS 또는 PC의 localhost에서 사용할 수 있습니다. 사진 보관함도 이용할 수 있어요.');
    return;
  }
  imageRequest++;
  $('start').disabled = true;
  $('camera').hidden = false;
  say('카메라 권한을 확인하는 중입니다.');
  try {
    if (await camera.start()) {
      $('capture').disabled = !video.videoWidth;
      say('게임판 전체가 보이면 사진을 촬영하세요.');
    }
  } catch (error) {
    stopCamera();
    say(cameraError(error));
  }
};
$('stop').onclick = () => { stopCamera(); say('카메라를 종료했습니다.'); };
video.addEventListener('loadeddata', () => {
  if (video.srcObject && video.videoWidth) $('capture').disabled = false;
});
window.addEventListener('pagehide', stopCamera);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !$('camera').hidden) stopCamera();
});

function loadImage(image, width, height) {
  const scale = Math.min(1, 1600 / Math.max(width, height));
  original.width = source.width = Math.round(width * scale);
  original.height = source.height = Math.round(height * scale);
  original.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0, original.width, original.height);
  points = [];
  photo.board = null;
  $('corners').hidden = false;
  drawSource();
  render();
  say('가장자리의 격자선이 만나는 점을 선택하세요.');
}
$('capture').onclick = () => {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return;
  loadImage(video, video.videoWidth, video.videoHeight);
  stopCamera();
};
$('file').onchange = async event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  stopCamera();
  const request = ++imageRequest;
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    if (request === imageRequest && mode === 'photo') loadImage(image, image.naturalWidth, image.naturalHeight);
  } catch {
    if (request === imageRequest) say('사진을 열 수 없습니다. JPG 또는 PNG 사진을 선택해 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
};

function drawSource() {
  const ctx = source.getContext('2d');
  ctx.drawImage(original, 0, 0);
  const unit = source.width / 380;
  if (points.length) {
    ctx.strokeStyle = '#ffe887';
    ctx.lineWidth = 2 * unit;
    ctx.beginPath();
    points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    if (points.length === 4) ctx.closePath();
    ctx.stroke();
  }
  ctx.font = 'bold ' + 12 * unit + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  points.forEach((point, i) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 9 * unit, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffe887';
    ctx.fill();
    ctx.fillStyle = '#181225';
    ctx.fillText(i + 1, point.x, point.y);
  });
  $('cornerHelp').textContent = points.length < 4
    ? (points.length + 1) + '/4 · ' + corners[points.length] + ' 모서리를 누르세요.'
    : '네 모서리를 지정했습니다. 블록 분석을 누르세요.';
  $('analyze').disabled = points.length !== 4;
  $('undo').disabled = !points.length;
  $('reset').disabled = !points.length;
}
source.onclick = event => {
  if (points.length === 4) return;
  const bounds = source.getBoundingClientRect();
  points.push({ x: (event.clientX - bounds.left) * source.width / bounds.width,
    y: (event.clientY - bounds.top) * source.height / bounds.height });
  drawSource();
};
$('undo').onclick = () => { points.pop(); drawSource(); };
$('reset').onclick = () => { points = []; drawSource(); };
$('analyze').onclick = () => {
  try {
    const raw = original.getContext('2d').getImageData(0, 0, original.width, original.height);
    const image = rectify(raw, points);
    const fixed = $('rectified');
    fixed.width = image.width;
    fixed.height = image.height;
    fixed.getContext('2d').putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
    const cells = recognize(image);
    photo.board = cells.map(cell => cell.id);
    photo.uncertainty = cells.map(cell => cell.uncertain);
    photo.move = 0;
    const uncertain = photo.uncertainty.filter(Boolean).length;
    say(uncertain ? uncertain + '칸을 확인해 주세요. 노란 점으로 표시했습니다.' : '72칸을 분석했습니다.');
    render();
    $('boardTitle').scrollIntoView({ block: 'start' });
  } catch (error) {
    say(error.message);
  }
};

function setMode(next) {
  if (mode === next) return;
  stopCamera();
  imageRequest++;
  if (mode === 'live') live.stop();
  mode = next;
  selected = -1;
  if (mode === 'game' && !game.board) game.board = newBoard();
  say('');
  render();
}

$('photoMode').onclick = () => setMode('photo');
$('gameMode').onclick = () => setMode('game');
$('liveMode').onclick = () => setMode('live');
$('newGame').onclick = () => {
  Object.assign(game, { board: newBoard(), score: 0, move: -1 });
  selected = -1;
  say('새 게임을 시작했습니다.');
  render();
};

function gem(id) {
  const span = document.createElement('span');
  span.className = 'gem' + (id ? ' ' + id : '');
  span.setAttribute('aria-hidden', 'true');
  if (!id) span.textContent = '?';
  return span;
}
for (const type of TYPES) {
  const button = document.createElement('button');
  button.value = type.id;
  button.append(gem(type.id), type.name);
  $('choices').append(button);
}
$('edit').addEventListener('close', () => {
  const value = $('edit').returnValue;
  if (editing >= 0 && TYPES.some(type => type.id === value)) {
    photo.board[editing] = value;
    photo.uncertainty[editing] = false;
    photo.move = 0;
    say('블록을 수정하고 추천 이동을 다시 계산했습니다.');
    const position = editing;
    render();
    $('board').children[position]?.focus();
  }
  editing = -1;
});
const locationText = index => Math.floor(index / COLS + 1) + '행 ' + (index % COLS + 1) + '열';

function choose(index) {
  if (mode === 'photo') {
    editing = index;
    $('editTitle').textContent = locationText(index) + ' 블록 수정';
    $('edit').returnValue = '';
    $('edit').showModal();
    return;
  }
  if (selected === index) {
    selected = -1;
  } else if (selected < 0 || !adjacent(selected, index)) {
    selected = index;
  } else {
    const result = playMove(game.board, selected, index);
    selected = -1;
    if (result) {
      game.board = result.board;
      game.score += result.score;
      game.move = -1;
      say('+' + result.score + '점' + (result.reshuffled ? ' · 새 보드를 준비했습니다.' : ''));
    } else say('이 교환으로는 3개 이상 연결되지 않습니다.');
  }
  render();
  $('board').children[index]?.focus({ preventScroll: true });
}

function render() {
  const isPhoto = mode === 'photo';
  const isLive = mode === 'live';
  const state = isPhoto ? photo : game;
  $('photoMode').setAttribute('aria-pressed', isPhoto);
  $('gameMode').setAttribute('aria-pressed', mode === 'game');
  $('liveMode').setAttribute('aria-pressed', isLive);
  $('photoPanel').hidden = !isPhoto;
  $('gamePanel').hidden = mode !== 'game';
  $('livePanel').hidden = !isLive;
  $('result').hidden = isLive || !state.board;
  $('score').textContent = game.score + '점';
  if (isLive || !state.board) return;
  $('corrected').hidden = !isPhoto;
  $('boardTitle').textContent = isPhoto ? '인식 결과' : '게임판';
  $('boardHelp').textContent = isPhoto ? '블록을 누르면 종류를 수정할 수 있습니다.' : '추천 이동을 누르면 바꿀 두 칸이 표시됩니다.';
  const options = recommendations(state.board);
  const move = options[state.move];
  $('board').replaceChildren();
  state.board.forEach((id, i) => {
    const button = document.createElement('button');
    button.className = 'tile';
    button.append(gem(id));
    button.setAttribute('aria-label', locationText(i) + ', ' + (TYPES.find(type => type.id === id)?.name || '미인식') +
      (isPhoto && photo.uncertainty[i] ? ', 확인 필요' : ''));
    if (isPhoto && photo.uncertainty[i]) button.dataset.uncertain = 'true';
    if (!isPhoto && selected === i) button.classList.add('selected');
    if (move?.cells.includes(i)) button.classList.add('hit');
    if (move && (i === move.a || i === move.b)) {
      button.classList.add('endpoint');
      if (i === move.a) button.dataset.arrow = move.b === i + 1 ? '→' : '↓';
    }
    button.onclick = () => choose(i);
    $('board').append(button);
  });
  $('moveCount').textContent = options.length
    ? '가능한 교환 ' + options.length + '개 · 즉시 매칭되는 블록 수 순'
    : '3개 이상 매칭되는 교환이 없습니다.';
  $('moves').replaceChildren();
  options.slice(0, 3).forEach((option, i) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    const count = document.createElement('strong');
    count.textContent = option.cells.length + '개';
    button.append(locationText(option.a) + ' ↔ ' + locationText(option.b), count);
    button.setAttribute('aria-pressed', i === state.move);
    button.onclick = () => {
      state.move = i;
      render();
      $('moves').children[i].firstElementChild.focus();
    };
    li.append(button);
    $('moves').append(li);
  });
}
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('오프라인 준비 실패', error));
}