import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import HelpPanel from '../components/HelpPanel.jsx';
import { Toasts } from '../components/Layout.jsx';
import { useApp } from '../context/AppContext.jsx';
import { catalog } from '../services/api.js';
import { attach, FAILURES, RETRY_DELAYS } from '../services/playback.js';
import { useApi } from '../hooks/useApi.js';
import { episodeLabel, formatTime, metaLine } from '../data/catalog.js';
import useIsMobile from '../hooks/useIsMobile.js';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export default function Player() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const mobile = useIsMobile();
  const { progress, saveProgress, profile } = useApp();
  // Dados do título e o que é preciso para tocá-lo. O segundo vem depois porque o servidor pode ter de consultar a fonte.
  const found = useApi((s) => catalog.get(id, s), [id, profile.id]);
  const play = useApi((s) => catalog.player(id, s), [id, profile.id]);
  const next = useApi((s) => catalog.next(id, s).catch(() => null), [id, profile.id]).data;
  const item = found.data;
  const media = play.data?.id === id ? play.data : null;
  const live = item?.type === 'canal';

  const wrap = useRef(null), video = useRef(null), bar = useRef(null), hideT = useRef(null), lastTap = useRef(0), wasPlaying = useRef(false), engine = useRef(null), tries = useRef(0), fail = useRef(null), resumeAt = useRef(null);
  const [state, setState] = useState('loading'); // loading | playing | paused | ended | error
  const [errorKind, setErrorKind] = useState(null); // chave de FAILURES
  const [reconnecting, setReconnecting] = useState(0); // número da tentativa em curso; 0 = nenhuma
  const [t, setT] = useState(0), [dur, setDur] = useState(0), [buf, setBuf] = useState(0);
  const [vol, setVol] = useState(() => Number(localStorage.getItem('telaplay:volume') ?? 1));
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fs, setFs] = useState(false);
  const [show, setShow] = useState(true);
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const [seekHint, setSeekHint] = useState(null);
  const [countdown, setCountdown] = useState(null);
  const [scrub, setScrub] = useState(null);
  const [sub, setSub] = useState('off');
  const pipOk = typeof document !== 'undefined' && document.pictureInPictureEnabled;

  const [levels, setLevels] = useState([]), [level, setLevel] = useState(-1);
  const [tracks, setTracks] = useState([]), [track, setTrack] = useState(-1);
  const [attempt, setAttempt] = useState(0);

  // Progresso: salva a cada 5 s, ao pausar e ao sair.
  const persist = useCallback(() => {
    const v = video.current; if (!v || !item || live || !Number.isFinite(v.duration) || !v.duration || v.currentTime < 1) return;
    saveProgress(item, v.currentTime, v.duration);
  }, [item, live, saveProgress]);
  // Efeito de layout: ao sair, precisa ler o vídeo antes que ele seja desmontado ou troque de endereço.
  useLayoutEffect(() => { const iv = setInterval(() => !video.current?.paused && persist(), 5000); return () => { clearInterval(iv); persist(); }; }, [persist]);

  // Liga o vídeo ao endereço (ver services/playback.js). Se a fonte cai, tenta de novo algumas vezes, com espera crescente, e volta de onde parou.
  useEffect(() => {
    const v = video.current; if (!v || !media) return undefined;
    let timer;
    setLevels([]); setLevel(-1); setTracks([]); setTrack(-1);
    const onFail = (reason) => {
      if (v.currentTime > 0 && !live) resumeAt.current = v.currentTime;
      const mixed = /^http:/.test(media.src) && window.location.protocol === 'https:';
      if (reason === 'unavailable' && navigator.onLine && !mixed && tries.current < RETRY_DELAYS.length) {
        setState('loading'); setReconnecting(tries.current + 1);
        timer = setTimeout(() => setAttempt((n) => n + 1), RETRY_DELAYS[tries.current++] * 1000);
        return;
      }
      setReconnecting(0); setErrorKind(!navigator.onLine ? 'offline' : mixed ? 'blocked' : reason); setState('error');
    };
    fail.current = onFail;
    engine.current = attach(v, media, { onLevels: setLevels, onTracks: (list, current) => { setTracks(list); setTrack(current); }, onFail });
    return () => { clearTimeout(timer); engine.current.destroy(); engine.current = null; };
  }, [media?.src, attempt, live]);
  // Canal que para de chegar sem dar erro: depois de 25 s esperando, conta como queda.
  useEffect(() => {
    if (!live || !media || state !== 'loading') return undefined;
    const tm = setTimeout(() => fail.current?.('unavailable'), 25000);
    return () => clearTimeout(tm);
  }, [state, live, media?.src, attempt]);
  // Depois de 30 s tocando sem falhas, a contagem de tentativas recomeça.
  useEffect(() => {
    if (state !== 'playing') return undefined;
    setReconnecting(0);
    const tm = setTimeout(() => { tries.current = 0; }, 30000);
    return () => clearTimeout(tm);
  }, [state]);

  // Exibição dos controles
  const poke = useCallback(() => {
    setShow(true); clearTimeout(hideT.current);
    hideT.current = setTimeout(() => { if (!video.current?.paused && !menu && !help) setShow(false); }, 3000);
  }, [menu, help]);
  useEffect(() => { poke(); return () => clearTimeout(hideT.current); }, [poke, state]);

  const togglePlay = () => { const v = video.current; if (!v) return; if (v.paused || v.ended) v.play().catch(() => setState('paused')); else v.pause(); };
  const seekBy = (s) => { const v = video.current; if (!v || live) return; v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + s)); setSeekHint(s > 0 ? '+10s' : '−10s'); setTimeout(() => setSeekHint(null), 600); poke(); };
  const setVolume = (x) => { const v = video.current; if (!v) return; x = Math.max(0, Math.min(1, x)); v.volume = x; v.muted = x === 0; setVol(x); setMuted(x === 0); localStorage.setItem('telaplay:volume', x); };
  const toggleMute = () => { const v = video.current; if (!v) return; v.muted = !v.muted; setMuted(v.muted); };
  const toggleFs = async () => {
    try {
      if (!document.fullscreenElement) {
        await (wrap.current.requestFullscreen?.() || wrap.current.webkitRequestFullscreen?.());
        if (mobile) await screen.orientation?.lock?.('landscape').catch(() => {});
      } else { await document.exitFullscreen(); screen.orientation?.unlock?.(); }
    } catch { /* fullscreen indisponível */ }
  };
  const togglePip = async () => { try { document.pictureInPictureElement ? await document.exitPictureInPicture() : await video.current.requestPictureInPicture(); } catch { /* sem suporte */ } };
  const restart = () => { video.current.currentTime = 0; video.current.play().catch(() => {}); };
  const openHelp = () => { wasPlaying.current = !video.current.paused; video.current.pause(); setMenu(false); setHelp(true); setShow(true); };
  const closeHelp = () => { setHelp(false); if (wasPlaying.current) video.current.play().catch(() => {}); };
  const retry = () => { tries.current = 0; setErrorKind(null); setState('loading'); setAttempt((n) => n + 1); };
  useEffect(() => { if (errorKind !== 'offline') return undefined; window.addEventListener('online', retry); return () => window.removeEventListener('online', retry); }, [errorKind]);

  useEffect(() => { const f = () => setFs(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);

  // Atalhos de teclado (TV/Desktop e controle remoto com teclas de seta/OK)
  useEffect(() => {
    const k = (e) => {
      if (help || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
      const map = {
        ' ': togglePlay, k: togglePlay, K: togglePlay, MediaPlayPause: togglePlay,
        ArrowRight: () => seekBy(10), ArrowLeft: () => seekBy(-10), MediaFastForward: () => seekBy(10), MediaRewind: () => seekBy(-10),
        ArrowUp: () => setVolume((video.current?.volume ?? 1) + 0.1), ArrowDown: () => setVolume((video.current?.volume ?? 1) - 0.1),
        m: toggleMute, M: toggleMute, f: toggleFs, F: toggleFs,
      };
      if (e.key === 'Escape' && !document.fullscreenElement) { if (menu) setMenu(false); else nav(-1); return; }
      if (map[e.key]) { e.preventDefault(); map[e.key](); poke(); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });

  // Contagem para o próximo título
  useEffect(() => {
    if (countdown === null || !next) return;
    if (countdown <= 0) { nav(`/assistir/${next.id}`, { replace: true }); return; }
    const tm = setTimeout(() => setCountdown((c) => c - 1), 1000); return () => clearTimeout(tm);
  }, [countdown]);

  // Reset ao trocar de título
  useEffect(() => { setState('loading'); setCountdown(null); setErrorKind(null); setT(0); setDur(0); setBuf(0); setSub('off'); setReconnecting(0); tries.current = 0; resumeAt.current = null; }, [id]);

  if (item?.kind === 'series') return <Navigate to={`/titulo/${id}`} replace />; // uma série abre na lista de episódios
  const failed = found.error || play.error;
  if (!failed && (!item || !media)) return <div className="player player--message"><div className="player__spinner" role="status" aria-label="Carregando"><span /></div></div>;
  if (failed) {
    const blocked = failed.code === 'CLASSIFICACAO_BLOQUEADA';
    const offline = !blocked && failed.status !== 404;
    return (
      <div className="player player--message">
        <div className="player-msg">
          <Icon name={blocked ? 'lock' : 'info'} size={40} />
          <h1>{blocked ? 'Conteúdo indisponível neste perfil' : failed.code === 'TITULO_INDISPONIVEL' ? 'Título fora do ar' : offline ? 'Não foi possível carregar' : 'Conteúdo indisponível'}</h1>
          <p>{blocked ? 'A classificação indicativa está acima do limite configurado ou não foi informada.' : offline ? failed.userMessage : 'Este título não existe ou foi removido do catálogo.'}</p>
          {offline && <button className="btn btn--ghost" onClick={() => { found.reload(); play.reload(); }}><Icon name="restart" size={18} /> Tentar novamente</button>}
          <Link className="btn btn--primary" to="/">Voltar ao início</Link>
        </div>
      </div>
    );
  }

  const onLoaded = () => {
    const v = video.current; setDur(v.duration); v.volume = vol; v.playbackRate = speed;
    const p = progress[item.id];
    if (resumeAt.current) { v.currentTime = resumeAt.current; resumeAt.current = null; }
    else if (!live && !params.get('inicio') && p && !p.finished && p.position > 5) v.currentTime = p.position;
    if (profile?.autoplay !== false) v.play().catch(() => setState('paused')); else setState('paused');
  };
  const onEnded = () => { persist(); setState('ended'); setShow(true); if (next && profile?.autoplay !== false) setCountdown(8); };

  const seekFromEvent = (clientX) => {
    const r = bar.current.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (dur || 0);
  };
  const onBarDown = (e) => {
    e.preventDefault();
    const move = (ev) => setScrub(seekFromEvent(ev.touches ? ev.touches[0].clientX : ev.clientX));
    const up = (ev) => {
      const x = ev.changedTouches ? ev.changedTouches[0].clientX : ev.clientX;
      video.current.currentTime = seekFromEvent(x); setScrub(null);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    };
    move(e); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const onBarKey = (e) => { if (e.key === 'ArrowRight') { e.stopPropagation(); seekBy(10); } if (e.key === 'ArrowLeft') { e.stopPropagation(); seekBy(-10); } };

  // Toque no mobile: 1 toque mostra/oculta; 2 toques nas laterais avançam/voltam 10 s.
  const onSurface = (e) => {
    if (!mobile) { togglePlay(); return; }
    const now = Date.now(); const r = wrap.current.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width;
    if (now - lastTap.current < 300) { if (x < 0.35) seekBy(-10); else if (x > 0.65) seekBy(10); lastTap.current = 0; return; }
    lastTap.current = now; setTimeout(() => { if (lastTap.current === now) (show ? setShow(false) : poke()); }, 300);
  };

  const shown = t;
  const cur = scrub ?? shown;
  const seekable = !live && Number.isFinite(dur);
  const pct = dur && seekable ? (cur / dur) * 100 : 0;
  const bufPct = dur && seekable ? Math.min(100, (buf / dur) * 100) : 0;
  const hasQuality = levels.length > 1, hasAudio = tracks.length > 1, hasSubs = item.subtitles.length > 0;

  return (
    <div ref={wrap} className={`player ${show || state !== 'playing' ? 'show-ui' : 'hide-ui'} ${mobile ? 'player--mobile' : ''}`} onMouseMove={poke}>
      <video ref={video} poster={live ? undefined : item.image || undefined} playsInline preload="metadata"
        onLoadedMetadata={onLoaded} onPlaying={() => setState('playing')} onPause={() => { if (state !== 'ended') setState('paused'); persist(); }}
        onWaiting={() => setState('loading')} onCanPlay={() => state === 'loading' && video.current.paused && setState('paused')}
        onTimeUpdate={() => setT(video.current.currentTime)} onEnded={onEnded}
        onProgress={() => { const v = video.current; if (v.buffered.length) setBuf(v.buffered.end(v.buffered.length - 1)); }}
        onDurationChange={() => setDur(video.current.duration)} onVolumeChange={() => setMuted(video.current.muted)}>
        {item.subtitles.map((s) => <track key={s.lang} kind="subtitles" src={s.src} srcLang={s.lang} label={s.label} />)}
      </video>

      <div className="player__surface" onClick={onSurface} onDoubleClick={() => !mobile && toggleFs()} />

      {state === 'loading' && <div className="player__spinner" role="status" aria-label={reconnecting ? 'Reconectando' : 'Carregando'}><span />{reconnecting > 0 && <p>Reconectando… tentativa {reconnecting} de {RETRY_DELAYS.length}</p>}</div>}
      {seekHint && <div className="player__seekhint">{seekHint}</div>}
      {state === 'paused' && !help && <button className="player__bigplay" aria-label="Reproduzir" onClick={togglePlay}><Icon name="play" size={40} /></button>}

      {state === 'error' && errorKind && (
        <div className="player-msg player-msg--overlay" role="alert">
          <Icon name={errorKind === 'offline' ? 'live' : 'info'} size={40} />
          <h2>{FAILURES[errorKind][0]}</h2>
          <p>{FAILURES[errorKind][1]}{errorKind === 'unsupported' && media.container ? ` (Arquivo ${media.container.toUpperCase()}.)` : ''}</p>
          <div className="hero__actions"><button className="btn btn--primary" onClick={retry}><Icon name="restart" size={18} /> Tentar novamente</button>
            <button className="btn btn--ghost" onClick={openHelp}><Icon name="help" size={18} /> Ajuda</button></div>
        </div>
      )}

      {state === 'ended' && next && (
        <div className="next-up">
          {next.image && <img src={next.image} alt="" />}
          <div><span className="muted small">A seguir</span><strong>{next.title}</strong>
            <div className="hero__actions">
              <button className="btn btn--primary btn--sm" onClick={() => nav(`/assistir/${next.id}`, { replace: true })}><Icon name="play" size={16} /> {countdown !== null ? `Assistir em ${countdown}s` : 'Assistir'}</button>
              {countdown !== null && <button className="btn btn--ghost btn--sm" onClick={() => setCountdown(null)}>Cancelar</button>}
              <button className="btn btn--ghost btn--sm" onClick={restart}><Icon name="restart" size={16} /> Rever</button>
            </div></div>
        </div>
      )}

      <header className="player__top">
        <button className="icon-btn icon-btn--plain" aria-label="Voltar" onClick={() => nav(-1)}><Icon name="arrowLeft" /></button>
        <div className="player__title"><strong>{item.title}</strong><span>{metaLine(item.kind === 'episode' && episodeLabel(item), item.year, item.genres[0])}</span></div>
      </header>

      <div className="player__controls" onClick={(e) => e.stopPropagation()}>
        {seekable && <div className="seek" ref={bar} role="slider" tabIndex={0} aria-label="Progresso" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(cur)}
          aria-valuetext={`${formatTime(cur)} de ${formatTime(dur)}`} onPointerDown={onBarDown} onKeyDown={onBarKey}>
          <div className="seek__buf" style={{ width: bufPct + '%' }} /><div className="seek__fill" style={{ width: pct + '%' }} /><div className="seek__thumb" style={{ left: pct + '%' }} />
          {scrub !== null && <span className="seek__tip" style={{ left: pct + '%' }}>{formatTime(scrub)}</span>}
        </div>}
        <div className="player__row">
          <div className="player__group">
            <button className="ctl ctl--main" aria-label={state === 'playing' ? 'Pausar' : 'Reproduzir'} onClick={togglePlay}><Icon name={state === 'playing' ? 'pause' : 'play'} size={26} /></button>
            {seekable && <button className="ctl" aria-label="Voltar 10 segundos" onClick={() => seekBy(-10)}><Icon name="back10" size={24} /></button>}
            {seekable && <button className="ctl" aria-label="Avançar 10 segundos" onClick={() => seekBy(10)}><Icon name="fwd10" size={24} /></button>}
            {!mobile && (
              <div className="volume">
                <button className="ctl" aria-label={muted ? 'Ativar som' : 'Silenciar'} onClick={toggleMute}><Icon name={muted || vol === 0 ? 'mute' : 'volume'} size={22} /></button>
                <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : vol} onChange={(e) => setVolume(Number(e.target.value))} aria-label="Volume" style={{ '--v': (muted ? 0 : vol) * 100 + '%' }} />
              </div>
            )}
            {seekable ? <span className="player__time">{formatTime(cur)} / {formatTime(dur)}</span> : live ? <span className="badge badge--live"><span className="pulse" /> Ao vivo</span> : <span className="player__time">{formatTime(cur)}</span>}
          </div>
          <div className="player__group">
            <button className="ctl ctl--secondary" aria-label="Ajuda com a reprodução" data-tip="Ajuda" onClick={openHelp}><Icon name="help" size={20} /></button>
            {seekable && <button className="ctl ctl--secondary ctl--restart" aria-label="Recomeçar do início" data-tip="Recomeçar" onClick={restart}><Icon name="restart" size={20} /></button>}
            {pipOk && <button className="ctl ctl--secondary" aria-label="Picture-in-Picture" data-tip="Picture-in-Picture" onClick={togglePip}><Icon name="pip" size={20} /></button>}
            <div className="pop">
              <button className="ctl ctl--secondary" aria-label="Configurações de reprodução" aria-expanded={menu} data-tip="Configurações" onClick={() => setMenu(!menu)}><Icon name="settings" size={20} /></button>
              {menu && (
                <div className="menu menu--player" role="menu">
                  <p className="menu__label">Velocidade</p>
                  <div className="speed-grid">{SPEEDS.map((s) => (
                    <button key={s} className={speed === s ? 'is-on' : ''} aria-pressed={speed === s} onClick={() => { video.current.playbackRate = s; setSpeed(s); }}>{s === 1 ? 'Normal' : s + 'x'}</button>
                  ))}</div>
                  <p className="menu__label">Qualidade</p>
                  {hasQuality ? (
                    <div className="speed-grid">{[{ i: -1, label: 'Automática' }, ...levels].map((l) => (
                      <button key={l.i} className={level === l.i ? 'is-on' : ''} aria-pressed={level === l.i} onClick={() => { engine.current.hls.currentLevel = l.i; setLevel(l.i); }}>{l.label}</button>
                    ))}</div>
                  ) : <p className="menu__note">{item.quality.length ? `${item.quality.join(' / ')} — versão única deste título` : 'Versão única deste título'}</p>}
                  <p className="menu__label">Áudio</p>
                  {hasAudio ? (
                    <div className="speed-grid">{tracks.map((a) => (
                      <button key={a.i} className={track === a.i ? 'is-on' : ''} aria-pressed={track === a.i} onClick={() => { engine.current.hls.audioTrack = a.i; setTrack(a.i); }}>{a.label}</button>
                    ))}</div>
                  ) : <p className="menu__note">{item.audio.length ? `${item.audio.join(', ')} — faixa única` : 'Faixa única'}</p>}
                  <p className="menu__label">Legendas</p>
                  {hasSubs ? (
                    <div className="speed-grid">
                      {[{ lang: 'off', label: 'Desligadas' }, ...item.subtitles].map((st) => (
                        <button key={st.lang} className={sub === st.lang ? 'is-on' : ''} aria-pressed={sub === st.lang} onClick={() => {
                          [...video.current.textTracks].forEach((tr) => { tr.mode = tr.language === st.lang ? 'showing' : 'disabled'; }); setSub(st.lang);
                        }}>{st.label}</button>
                      ))}
                    </div>
                  ) : <p className="menu__note">Este título não tem legendas disponíveis</p>}
                  {seekable && <button className="menu__item" onClick={() => { setMenu(false); restart(); }}><Icon name="restart" size={16} /> Recomeçar do início</button>}
                </div>
              )}
            </div>
            <button className="ctl ctl--secondary" aria-label={fs ? 'Sair da tela cheia' : 'Tela cheia'} data-tip="Tela cheia" onClick={toggleFs}><Icon name={fs ? 'exitFullscreen' : 'fullscreen'} size={22} /></button>
          </div>
        </div>
      </div>

      {help && <HelpPanel embedded onClose={closeHelp} />}
      <Toasts />
    </div>
  );
}
