import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import HelpPanel from '../components/HelpPanel.jsx';
import { Toasts } from '../components/Layout.jsx';
import { useApp } from '../context/AppContext.jsx';
import { formatTime } from '../data/catalog.js';
import useIsMobile from '../hooks/useIsMobile.js';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export default function Player() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const mobile = useIsMobile();
  const { content, allContent, progress, saveProgress, profile } = useApp();
  const item = content.find((c) => c.id === id);

  const wrap = useRef(null), video = useRef(null), bar = useRef(null), hideT = useRef(null), lastTap = useRef(0), wasPlaying = useRef(false);
  const [state, setState] = useState('loading'); // loading | playing | paused | ended | error
  const [errorKind, setErrorKind] = useState(null);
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

  const next = item && (content.filter((c) => c.id !== item.id && c.type === item.type && c.genres.some((g) => item.genres.includes(g)))[0]
    || content.find((c) => c.id !== item.id && c.type === item.type));

  // Progresso: salva a cada 5 s, ao pausar e ao sair.
  const persist = useCallback(() => {
    const v = video.current; if (!v || !item || !v.duration || v.currentTime < 1) return;
    saveProgress(item.id, v.currentTime, v.duration);
  }, [item?.id, saveProgress]);
  useEffect(() => { const iv = setInterval(() => !video.current?.paused && persist(), 5000); return () => { clearInterval(iv); persist(); }; }, [persist]);

  // Exibição dos controles
  const poke = useCallback(() => {
    setShow(true); clearTimeout(hideT.current);
    hideT.current = setTimeout(() => { if (!video.current?.paused && !menu && !help) setShow(false); }, 3000);
  }, [menu, help]);
  useEffect(() => { poke(); return () => clearTimeout(hideT.current); }, [poke, state]);

  const togglePlay = () => { const v = video.current; if (!v) return; if (v.paused || v.ended) v.play().catch(() => setState('paused')); else v.pause(); };
  const seekBy = (s) => { const v = video.current; if (!v) return; v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + s)); setSeekHint(s > 0 ? '+10s' : '−10s'); setTimeout(() => setSeekHint(null), 600); poke(); };
  const setVolume = (x) => { const v = video.current; x = Math.max(0, Math.min(1, x)); v.volume = x; v.muted = x === 0; setVol(x); setMuted(x === 0); localStorage.setItem('telaplay:volume', x); };
  const toggleMute = () => { const v = video.current; v.muted = !v.muted; setMuted(v.muted); };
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
  const retry = () => { setErrorKind(null); setState('loading'); const v = video.current; const pos = v.currentTime; v.load(); v.currentTime = pos; v.play().catch(() => {}); };

  useEffect(() => { const f = () => setFs(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);

  // Atalhos de teclado (TV/Desktop e controle remoto com teclas de seta/OK)
  useEffect(() => {
    const k = (e) => {
      if (help || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
      const map = {
        ' ': togglePlay, k: togglePlay, K: togglePlay, MediaPlayPause: togglePlay,
        ArrowRight: () => seekBy(10), ArrowLeft: () => seekBy(-10), MediaFastForward: () => seekBy(10), MediaRewind: () => seekBy(-10),
        ArrowUp: () => setVolume(video.current.volume + 0.1), ArrowDown: () => setVolume(video.current.volume - 0.1),
        m: toggleMute, M: toggleMute, f: toggleFs, F: toggleFs,
      };
      if (e.key === 'Escape' && !document.fullscreenElement) { if (menu) setMenu(false); else nav(-1); return; }
      if (map[e.key]) { e.preventDefault(); map[e.key](); poke(); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });

  // Contagem para o próximo título
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) { nav(`/assistir/${next.id}`, { replace: true }); return; }
    const tm = setTimeout(() => setCountdown((c) => c - 1), 1000); return () => clearTimeout(tm);
  }, [countdown]);

  // Reset ao trocar de título
  useEffect(() => { setState('loading'); setCountdown(null); setErrorKind(null); setT(0); setDur(0); }, [id]);

  if (!item) {
    const blocked = allContent.some((c) => c.id === id);
    return (
      <div className="player player--message">
        <div className="player-msg">
          <Icon name={blocked ? 'lock' : 'info'} size={40} />
          <h1>{blocked ? 'Conteúdo indisponível neste perfil' : 'Conteúdo indisponível'}</h1>
          <p>{blocked ? 'A classificação indicativa está acima do limite configurado.' : 'Este título não existe ou foi removido do catálogo.'}</p>
          <Link className="btn btn--primary" to="/">Voltar ao início</Link>
        </div>
      </div>
    );
  }

  const onLoaded = () => {
    const v = video.current; setDur(v.duration); v.volume = vol; v.playbackRate = speed;
    const p = progress[item.id];
    if (!params.get('inicio') && p && !p.finished && p.position > 5) v.currentTime = p.position;
    if (profile?.autoplay !== false) v.play().catch(() => setState('paused')); else setState('paused');
  };
  const onError = () => { setErrorKind(navigator.onLine ? 'media' : 'offline'); setState('error'); };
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
  const pct = dur ? (cur / dur) * 100 : 0;
  const bufPct = dur ? (buf / dur) * 100 : 0;
  const hasQuality = item.sources?.length > 1, hasAudio = item.audioTracks?.length > 1, hasSubs = item.subtitles.length > 0;

  return (
    <div ref={wrap} className={`player ${show || state !== 'playing' ? 'show-ui' : 'hide-ui'} ${mobile ? 'player--mobile' : ''}`} onMouseMove={poke}>
      <video ref={video} src={item.src} poster={item.image} playsInline preload="metadata"
        onLoadedMetadata={onLoaded} onPlaying={() => setState('playing')} onPause={() => { if (state !== 'ended') setState('paused'); persist(); }}
        onWaiting={() => setState('loading')} onCanPlay={() => state === 'loading' && video.current.paused && setState('paused')}
        onTimeUpdate={() => setT(video.current.currentTime)} onEnded={onEnded} onError={onError}
        onProgress={() => { const v = video.current; if (v.buffered.length) setBuf(v.buffered.end(v.buffered.length - 1)); }}
        onDurationChange={() => setDur(video.current.duration)} onVolumeChange={() => setMuted(video.current.muted)}>
        {item.subtitles.map((s) => <track key={s.lang} kind="subtitles" src={s.src} srcLang={s.lang} label={s.label} />)}
      </video>

      <div className="player__surface" onClick={onSurface} onDoubleClick={() => !mobile && toggleFs()} />

      {state === 'loading' && <div className="player__spinner" role="status" aria-label="Carregando"><span /></div>}
      {seekHint && <div className="player__seekhint">{seekHint}</div>}
      {state === 'paused' && !help && <button className="player__bigplay" aria-label="Reproduzir" onClick={togglePlay}><Icon name="play" size={40} /></button>}

      {state === 'error' && (
        <div className="player-msg player-msg--overlay" role="alert">
          <Icon name={errorKind === 'offline' ? 'live' : 'info'} size={40} />
          <h2>{errorKind === 'offline' ? 'Sem conexão com a internet' : 'Não foi possível reproduzir este vídeo'}</h2>
          <p>{errorKind === 'offline' ? 'Verifique sua rede e tente novamente.' : 'O arquivo pode estar temporariamente indisponível ou houve uma falha na conexão.'}</p>
          <div className="hero__actions"><button className="btn btn--primary" onClick={retry}><Icon name="restart" size={18} /> Tentar novamente</button>
            <button className="btn btn--ghost" onClick={openHelp}><Icon name="help" size={18} /> Ajuda</button></div>
        </div>
      )}

      {state === 'ended' && next && (
        <div className="next-up">
          <img src={next.image} alt="" />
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
        <div className="player__title"><strong>{item.title}</strong><span>{item.year} · {item.genres[0]}</span></div>
      </header>

      <div className="player__controls" onClick={(e) => e.stopPropagation()}>
        <div className="seek" ref={bar} role="slider" tabIndex={0} aria-label="Progresso" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(cur)}
          aria-valuetext={`${formatTime(cur)} de ${formatTime(dur)}`} onPointerDown={onBarDown} onKeyDown={onBarKey}>
          <div className="seek__buf" style={{ width: bufPct + '%' }} /><div className="seek__fill" style={{ width: pct + '%' }} /><div className="seek__thumb" style={{ left: pct + '%' }} />
          {scrub !== null && <span className="seek__tip" style={{ left: pct + '%' }}>{formatTime(scrub)}</span>}
        </div>
        <div className="player__row">
          <div className="player__group">
            <button className="ctl ctl--main" aria-label={state === 'playing' ? 'Pausar' : 'Reproduzir'} onClick={togglePlay}><Icon name={state === 'playing' ? 'pause' : 'play'} size={26} /></button>
            <button className="ctl" aria-label="Voltar 10 segundos" onClick={() => seekBy(-10)}><Icon name="back10" size={24} /></button>
            <button className="ctl" aria-label="Avançar 10 segundos" onClick={() => seekBy(10)}><Icon name="fwd10" size={24} /></button>
            {!mobile && (
              <div className="volume">
                <button className="ctl" aria-label={muted ? 'Ativar som' : 'Silenciar'} onClick={toggleMute}><Icon name={muted || vol === 0 ? 'mute' : 'volume'} size={22} /></button>
                <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : vol} onChange={(e) => setVolume(Number(e.target.value))} aria-label="Volume" style={{ '--v': (muted ? 0 : vol) * 100 + '%' }} />
              </div>
            )}
            <span className="player__time">{formatTime(cur)} / {formatTime(dur)}</span>
          </div>
          <div className="player__group">
            <button className="ctl ctl--secondary" aria-label="Ajuda com a reprodução" data-tip="Ajuda" onClick={openHelp}><Icon name="help" size={20} /></button>
            <button className="ctl ctl--secondary ctl--restart" aria-label="Recomeçar do início" data-tip="Recomeçar" onClick={restart}><Icon name="restart" size={20} /></button>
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
                  <p className="menu__note">{hasQuality ? '' : `${item.quality.join(' / ')} — versão única deste título`}</p>
                  <p className="menu__label">Áudio</p>
                  <p className="menu__note">{hasAudio ? '' : `${item.audio.join(', ')} — faixa única`}</p>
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
                  <button className="menu__item" onClick={() => { setMenu(false); restart(); }}><Icon name="restart" size={16} /> Recomeçar do início</button>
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
