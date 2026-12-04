export function cameraError(error) {
  return ({
    NotAllowedError: '카메라 권한을 허용한 뒤 다시 시도해 주세요.',
    NotFoundError: '사용할 수 있는 카메라가 없습니다.',
    NotReadableError: '카메라를 열 수 없습니다. 카메라를 쓰는 다른 앱을 닫아 보세요.',
    AbortError: '카메라 연결이 중단됐습니다. 다시 켜 주세요.',
    OverconstrainedError: '이 카메라에서 요청한 영상 설정을 사용할 수 없습니다.',
    SecurityError: '이 브라우저에서 카메라 사용이 제한되어 있습니다.'
  })[error.name] || '카메라 연결에 실패했습니다. 사진 보관함을 사용할 수 있습니다.';
}

export function createCamera(video, mediaDevices, onEnded) {
  let epoch = 0;
  function stop() {
    epoch++;
    const stream = video.srcObject;
    video.srcObject = null;
    stream?.getTracks().forEach(track => track.stop());
  }
  async function start() {
    stop();
    const request = epoch;
    try {
      const stream = await mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }
      });
      if (request !== epoch) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }
      video.srcObject = stream;
      stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (request === epoch) {
          stop();
          onEnded();
        }
      }));
      await video.play();
      return request === epoch;
    } catch (error) {
      if (request !== epoch) return false;
      stop();
      throw error;
    }
  }
  return { start, stop };
}