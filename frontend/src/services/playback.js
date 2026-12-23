import { tsLoader } from './tsLoader.js';

// Liga o elemento <video> ao endereço, conforme o tipo que o servidor informou em /player/:id:
// - hls: playlist .m3u8, com a biblioteca hls.js (ou direto no Safari, que já entende HLS);
// - ts: MPEG-TS contínuo. O navegador não toca esse formato sozinho: mpegts.js o converte em fMP4 no próprio aparelho, sem recodificar;
// - file: arquivo que o navegador toca (MP4, WebM...).
// As bibliotecas só são baixadas quando o título precisa delas.
//
// Falhas chegam em `onFail(motivo)`: "unavailable" (fonte fora do ar ou conexão perdida: vale tentar de novo) ou
// "unsupported" (formato ou codec que este navegador não reproduz: tentar de novo não adianta).
export function attach(video, media, { onLevels, onTracks, onFail }) {
  let dead = false, stop = () => {};
  const fail = (reason) => { if (!dead) onFail(reason); };
  const url = new URL(media.src, window.location.href).href;
  const withCredentials = !/^https?:/.test(media.src); // endereço do próprio TelaPlay+: vai com a sessão
  const engine = { hls: null, destroy() { dead = true; stop(); engine.hls = null; video.removeAttribute('src'); video.load(); } };

  function native() {
    let confirmed = false;
    const onError = async () => {
      if (!video.getAttribute('src')) return;
      const code = video.error?.code;
      // O navegador dá o mesmo erro para "fora do ar" e "formato desconhecido". Uma consulta curta ao servidor separa os dois.
      const status = await fetch(url, { headers: { Range: 'bytes=0-1' }, credentials: withCredentials ? 'include' : 'omit' }).then((r) => { r.body?.cancel(); return r.status; }, () => 0);
      if (dead) return;
      if (status < 200 || status >= 300 || code === 2) fail('unavailable');
      // O servidor respondeu agora, mas pode ter voltado entre um pedido e outro: confirma antes de culpar o formato.
      else if (!confirmed) { confirmed = true; video.load(); } else fail('unsupported');
    };
    video.addEventListener('error', onError);
    stop = () => video.removeEventListener('error', onError);
    video.src = media.src;
  }

  async function hls() {
    const { default: Hls } = await import('hls.js');
    if (dead) return;
    if (!Hls.isSupported()) { if (video.canPlayType('application/vnd.apple.mpegurl')) native(); else fail('unsupported'); return; }
    const h = new Hls({ xhrSetup: (xhr) => { xhr.withCredentials = withCredentials; } });
    engine.hls = h;
    stop = () => h.destroy();
    h.on(Hls.Events.MANIFEST_PARSED, () => onLevels(h.levels.map((l, i) => ({ i, label: l.height ? `${l.height}p` : `${Math.round(l.bitrate / 1000)} kbps` }))));
    h.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => onTracks(h.audioTracks.map((a, i) => ({ i, label: a.name || a.lang || `Faixa ${i + 1}` })), h.audioTrack));
    let recovered = false;
    h.on(Hls.Events.ERROR, (_, e) => {
      if (!e.fatal) return;
      const codec = [Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR, Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR, Hls.ErrorDetails.BUFFER_INCOMPATIBLE_CODECS_ERROR].includes(e.details);
      if (e.type === Hls.ErrorTypes.MEDIA_ERROR && !codec && !recovered) { recovered = true; h.recoverMediaError(); return; }
      fail(codec || e.type === Hls.ErrorTypes.MEDIA_ERROR ? 'unsupported' : 'unavailable');
    });
    h.loadSource(media.src);
    h.attachMedia(video);
  }

  async function ts() {
    const { default: mpegts } = await import('mpegts.js');
    if (dead) return;
    if (!mpegts.getFeatureList().mseLivePlayback) { fail('unsupported'); return; }
    mpegts.LoggingControl.applyConfig({ enableAll: false });
    const p = mpegts.createPlayer(
      { type: 'mpegts', isLive: media.live, url, withCredentials, cors: true },
      { enableWorker: false, lazyLoad: !media.live, autoCleanupSourceBuffer: true, enableStashBuffer: !media.live, customLoader: tsLoader(mpegts) },
    );
    stop = () => { try { p.unload(); p.detachMediaElement(); } finally { p.destroy(); } };
    p.on(mpegts.Events.ERROR, (type) => fail(type === mpegts.ErrorTypes.MEDIA_ERROR ? 'unsupported' : 'unavailable'));
    if (media.live) p.on(mpegts.Events.LOADING_COMPLETE, () => fail('unavailable')); // um canal não termina: a conexão caiu
    p.attachMediaElement(video);
    p.load();
  }

  const start = { hls, ts, file: native }[media.stream] || native;
  // Sem conseguir baixar a biblioteca, é a conexão com o TelaPlay+ que falhou.
  Promise.resolve().then(start).catch(() => fail('unavailable'));
  return engine;
}

// Espera antes de cada nova tentativa, em segundos.
export const RETRY_DELAYS = [1, 2, 4, 8, 15];

export const FAILURES = {
  offline: ['Sem conexão com a internet', 'Verifique sua rede. A reprodução volta sozinha quando a conexão voltar.'],
  unavailable: ['Título fora do ar', 'O vídeo não respondeu agora. Tente de novo daqui a pouco.'],
  unsupported: ['Formato não suportado', 'Este navegador não reproduz o formato deste vídeo. Tente em outro navegador ou aparelho.'],
  blocked: ['Vídeo bloqueado pelo navegador', 'O endereço deste título usa http, e o navegador bloqueia esse tipo de vídeo em páginas https.'],
};
