import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HERO_VIDEOS, HERO_SLIDES, HERO_TEXT, HERO_SETTINGS } from '../data/hero';

// Home page hero.
//   1. Plays the videos in data/hero.js one after another (muted, no controls).
//   2. When the last one finishes, fades into a photo slider with the headline and Shop Now button.
// It goes straight to the slider when there are no videos, when a video can't start, when the
// visitor prefers reduced motion, or when they are on a data saver / very slow connection.

const isDesktopScreen = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;

function shouldSkipVideo() {
  if (typeof window === 'undefined' || HERO_VIDEOS.length === 0) return true;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  const c = navigator.connection;
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return true;
  if (HERO_SETTINGS.playVideoOncePerSession) {
    try { if (sessionStorage.getItem('vw_hero_seen')) return true; } catch { /* ignore */ }
  }
  return false;
}

export default function HeroVideoSlider() {
  const [phase, setPhase] = useState(() => (shouldSkipVideo() ? 'slider' : 'video'));
  const [vIndex, setVIndex] = useState(0);        // which video is playing
  const [started, setStarted] = useState(false);  // the first video is actually playing
  const [videosMounted, setVideosMounted] = useState(true);
  const [fits, setFits] = useState({});           // per video: 'cover' or 'blur' (tall video on a wide screen)
  const [current, setCurrent] = useState(0);      // current slide
  const videoEls = useRef([]);
  const timerRef = useRef(null);
  const touchX = useRef(null);

  const desktop = useMemo(isDesktopScreen, []);
  const videos = useMemo(
    () => HERO_VIDEOS.map(v => ({ ...v, url: (desktop ? v.desktopSrc : v.mobileSrc) || v.src })),
    [desktop]
  );
  const slides = HERO_SLIDES;

  // ── Video phase ────────────────────────────────────────────────────────────
  const endVideos = useCallback(() => {
    setPhase('slider');
    try { sessionStorage.setItem('vw_hero_seen', '1'); } catch { /* ignore */ }
    videoEls.current.forEach(v => v && v.pause());
  }, []);

  // Start whichever video is up next (also catches browsers that refuse to autoplay).
  useEffect(() => {
    if (phase !== 'video') return;
    const v = videoEls.current[vIndex];
    if (!v) return;
    v.currentTime = 0;
    const p = v.play();
    if (p && p.catch) p.catch(endVideos);
  }, [vIndex, phase, endVideos]);

  // If the first video hasn't started after a while (slow data), don't make people wait.
  useEffect(() => {
    if (phase !== 'video' || started) return;
    const t = setTimeout(endVideos, HERO_SETTINGS.videoStartTimeoutMs);
    return () => clearTimeout(t);
  }, [phase, started, endVideos]);

  // Once the slider is showing, drop the video elements to free memory.
  useEffect(() => {
    if (phase !== 'slider') return;
    const t = setTimeout(() => setVideosMounted(false), 1400);
    return () => clearTimeout(t);
  }, [phase]);

  const onVideoEnded = (i) => (i < videos.length - 1 ? setVIndex(i + 1) : endVideos());
  const onMeta = (i, el) => {
    const portrait = el.videoHeight > el.videoWidth;
    const wide = window.innerWidth / window.innerHeight > 1;
    setFits(f => ({ ...f, [i]: portrait && wide ? 'blur' : 'cover' }));
  };

  // ── Slider phase ───────────────────────────────────────────────────────────
  const startAutoplay = useCallback(() => {
    clearInterval(timerRef.current);
    if (slides.length <= 1) return;
    timerRef.current = setInterval(() => setCurrent(c => (c + 1) % slides.length), HERO_SETTINGS.autoplayMs);
  }, [slides.length]);

  useEffect(() => {
    if (phase !== 'slider') return;
    startAutoplay();
    return () => clearInterval(timerRef.current);
  }, [phase, startAutoplay]);

  const go = (dir) => {
    setCurrent(c => (c + dir + slides.length) % slides.length);
    startAutoplay();
  };
  const onTouchStart = (e) => { touchX.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touchX.current == null || phase !== 'slider' || slides.length <= 1) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
  };

  const sliderOn = phase === 'slider';

  return (
    <section className="hvs" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {/* Photos. These also sit behind the video, so there is never a black flash. */}
      {slides.map((s, i) => (
        <picture key={i} className={`hvs__slide${i === current ? ' is-on' : ''}`} aria-hidden={i !== current}>
          <source media="(min-width: 768px)" srcSet={s.image} />
          <img src={s.mobileImage || s.image} alt="" style={{ objectPosition: s.position || 'center top' }}
            loading={i === 0 ? 'eager' : 'lazy'} />
        </picture>
      ))}
      <div className="hvs__shade" />

      {/* Videos */}
      {videosMounted && (
        <div className={`hvs__videos${started && !sliderOn ? ' is-on' : ''}`} aria-hidden="true">
          {videos.map((v, i) => (
            <VideoLayer key={v.src} video={v} fit={fits[i] || 'cover'} active={i === vIndex}
              preload={i <= vIndex + 1 ? 'auto' : 'none'}
              setEl={el => { videoEls.current[i] = el; }}
              onMeta={el => onMeta(i, el)}
              onPlaying={() => setStarted(true)}
              onEnded={() => onVideoEnded(i)}
              onError={endVideos} />
          ))}
        </div>
      )}

      {/* Text and button, shown with the slider */}
      <div className={`hvs__text${sliderOn ? ' is-on' : ''}`}>
        {slides.map((s, i) => {
          const t = { ...HERO_TEXT, ...s };
          const active = i === current;
          return (
            <div key={i} className={`hvs__block${active ? ' is-on' : ''}`} aria-hidden={!active}>
              <p className="hvs__label">{t.label}</p>
              {active ? <h1 className="hvs__title">{t.title}</h1> : <p className="hvs__title">{t.title}</p>}
              <Link to={t.href} className="hvs__cta" tabIndex={active && sliderOn ? 0 : -1}>{t.cta}</Link>
            </div>
          );
        })}
      </div>

      {phase === 'video' && started && HERO_SETTINGS.showSkip && (
        <button type="button" className="hvs__skip" onClick={endVideos}>Skip</button>
      )}

      <style>{`
        .hvs { position: relative; width: 100%; height: 100vh; height: 100svh; min-height: 520px; overflow: hidden; background: #0b0b0b;
          font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #fff; }
        .hvs__slide { position: absolute; inset: 0; opacity: 0; transition: opacity 0.9s ease; }
        .hvs__slide.is-on { opacity: 1; }
        .hvs__slide img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .hvs__shade { position: absolute; inset: 0; pointer-events: none;
          background: linear-gradient(to bottom, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.32) 100%); }

        .hvs__videos { position: absolute; inset: 0; opacity: 0; transition: opacity 0.9s ease; background: #000; }
        .hvs__videos.is-on { opacity: 1; }
        .hvs__vlayer { position: absolute; inset: 0; opacity: 0; transition: opacity 0.6s ease; }
        .hvs__vlayer.is-active { opacity: 1; }
        .hvs__vid { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .hvs__vlayer--blur .hvs__vid { object-fit: contain; }
        .hvs__bd { position: absolute; left: -6%; top: -6%; width: 112%; height: 112%; object-fit: cover; filter: blur(36px) brightness(0.5); }

        .hvs__text { position: absolute; left: 0; right: 0; bottom: clamp(36px, 8%, 84px); z-index: 3; pointer-events: none;
          opacity: 0; transition: opacity 0.7s ease 0.3s; }
        .hvs__text.is-on { opacity: 1; }
        .hvs__block { position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; text-align: center;
          padding: 0 1rem; opacity: 0; transition: opacity 0.9s ease; }
        .hvs__block.is-on { opacity: 1; }
        .hvs__label { margin: 0 0 14px; font-size: 10px; font-weight: 500; letter-spacing: 0.22em; text-transform: uppercase; }
        .hvs__title { margin: 0; font-size: clamp(28px, 3.5vw, 56px); line-height: 1.05; font-weight: 500; letter-spacing: -0.045em; }
        .hvs__cta { pointer-events: auto; margin-top: 22px; display: inline-block; padding: 14px 34px; border: 1px solid rgba(255,255,255,0.75);
          color: #fff; text-decoration: none; font-size: 12px; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase;
          transition: background 0.25s, color 0.25s; }
        .hvs__cta:hover, .hvs__cta:focus-visible { background: #fff; color: #000; outline: none; }

        .hvs__skip { position: absolute; right: 22px; bottom: 22px; z-index: 4; background: none; border: none; padding: 6px 2px; cursor: pointer;
          color: rgba(255,255,255,0.75); font: inherit; font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase;
          border-bottom: 1px solid rgba(255,255,255,0.4); }
        .hvs__skip:hover { color: #fff; border-bottom-color: #fff; }

        @media (min-width: 768px) {
          .hvs__label { font-size: 11px; margin-bottom: 18px; }
          .hvs__cta { margin-top: 28px; padding: 15px 40px; font-size: 12px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .hvs__slide, .hvs__videos, .hvs__block, .hvs__text, .hvs__vlayer { transition: none; }
        }
      `}</style>
    </section>
  );
}

// One video. When a tall video is shown on a wide screen, it is centred at full height and a
// blurred copy of the same video fills the sides, instead of cropping the picture.
function VideoLayer({ video, fit, active, preload, setEl, onMeta, onPlaying, onEnded, onError }) {
  const mainRef = useRef(null);
  const bdRef = useRef(null);

  const sync = () => {
    const m = mainRef.current, b = bdRef.current;
    if (m && b && Math.abs(b.currentTime - m.currentTime) > 0.3) b.currentTime = m.currentTime;
  };

  return (
    <div className={`hvs__vlayer${active ? ' is-active' : ''}${fit === 'blur' ? ' hvs__vlayer--blur' : ''}`}>
      {fit === 'blur' && (
        <video ref={bdRef} className="hvs__bd" src={video.url} muted playsInline preload={preload} aria-hidden="true" />
      )}
      <video
        ref={el => { mainRef.current = el; setEl(el); }}
        className="hvs__vid" src={video.url} poster={video.poster}
        muted playsInline preload={preload}
        onLoadedMetadata={e => onMeta(e.currentTarget)}
        onPlay={() => bdRef.current && bdRef.current.play().catch(() => {})}
        onPause={() => bdRef.current && bdRef.current.pause()}
        onTimeUpdate={sync}
        onPlaying={onPlaying}
        onEnded={onEnded}
        onError={onError}
      />
    </div>
  );
}