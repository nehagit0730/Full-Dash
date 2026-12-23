import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import { SectionProps, imageOr, seedOf } from './sectionKit';

/**
 * Scrolling slider ("scrolling-slider").
 *
 * The section is several screens tall and its content stays pinned to the
 * viewport while the visitor scrolls through it. Scroll position drives the
 * slides: each one holds for a moment, then cross-fades into the next. The
 * arrows scroll the page to the previous / next slide, so scroll and arrows
 * always agree.
 *
 * Each slide: a blurred full-bleed copy of its image as the backdrop, the sharp
 * image as a portrait panel in the centre, and its text on alternating sides.
 */

export const DEFAULT_SCROLLING_SLIDES = [
  { title: 'Atelier Noir', description: 'Sculptural silhouettes, intricate finish and confident romance.', imageUrl: '', buttonText: 'Discover the collection', buttonLink: '/shop' },
  { title: 'Maison Lune', description: 'Modern glamour, clean confidence and transformative silhouettes.', imageUrl: '', buttonText: 'Discover the collection', buttonLink: '/shop' },
  { title: 'Oak & Linen', description: 'Quiet luxury in natural fabrics, cut to move with you.', imageUrl: '', buttonText: 'Discover the collection', buttonLink: '/shop' },
  { title: 'Solstice', description: 'Light-catching details for the moments you remember.', imageUrl: '', buttonText: 'Discover the collection', buttonLink: '/shop' }
];

/** How strongly slide `i` shows at fractional position `pos` (0–1). Holds, then cross-fades. */
function visibility(pos: number, i: number): number {
  const d = Math.abs(pos - i);
  return Math.max(0, Math.min(1, (1 - d) * 1.8 - 0.4));
}

const pad = (n: number) => String(n).padStart(2, '0');

export function ScrollingSliderSection({ sec, ctx }: SectionProps) {
  const s: any = sec.settings || {};
  const seed = seedOf(sec.id);
  const slides: any[] = Array.isArray(s.slides) && s.slides.length ? s.slides : DEFAULT_SCROLLING_SLIDES;
  const count = slides.length;
  // Screen-heights of scrolling per slide change.
  const step = Math.max(0.5, Math.min(2, Number(s.scrollPerSlide) || 1));
  const label = s.slideLabel ?? 'Designer';

  const rootRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(0);

  /** Window the section lives in: the page, or the builder's preview iframe. */
  const getWin = () => rootRef.current?.ownerDocument?.defaultView || window;

  useEffect(() => {
    const win = getWin();
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const travel = el.offsetHeight - win.innerHeight;
      const progress = travel > 0 ? Math.min(1, Math.max(0, -rect.top / travel)) : 0;
      setPos(progress * (count - 1));
    };
    const onScroll = () => { if (!frame) frame = win.requestAnimationFrame(measure); };
    measure();
    win.addEventListener('scroll', onScroll, { passive: true });
    win.addEventListener('resize', onScroll);
    return () => {
      win.removeEventListener('scroll', onScroll);
      win.removeEventListener('resize', onScroll);
      if (frame) win.cancelAnimationFrame(frame);
    };
  }, [count]);

  const active = Math.min(count - 1, Math.max(0, Math.round(pos)));

  const goTo = useCallback((index: number) => {
    const el = rootRef.current;
    if (!el) return;
    const win = getWin();
    const target = Math.min(count - 1, Math.max(0, index));
    const top = el.getBoundingClientRect().top + win.scrollY;
    const travel = el.offsetHeight - win.innerHeight;
    win.scrollTo({ top: top + (count > 1 ? (target / (count - 1)) * travel : 0), behavior: 'smooth' });
  }, [count]);

  const progressPct = count > 1 ? ((pos + 1) / count) * 100 : 100;

  return (
    <div
      ref={rootRef}
      className="relative w-full"
      style={{ height: `calc(100vh + ${(count - 1) * step * 100}vh)`, backgroundColor: s.backgroundColor && s.backgroundColor !== '#FFFFFF' ? s.backgroundColor : '#1f1a17' }}
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden">
        {/* Backdrops: blurred, full-bleed */}
        {slides.map((slide, i) => {
          const v = visibility(pos, i);
          if (v <= 0) return null;
          return (
            <img
              key={`bg-${i}`}
              src={imageOr(slide.imageUrl, seed + i * 3, 1200)}
              alt=""
              aria-hidden
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl"
              style={{ opacity: v }}
            />
          );
        })}
        <div className="absolute inset-0 bg-black/45" />

        {/* Sharp portrait panel in the centre */}
        <div className="absolute left-1/2 top-0 h-[68%] w-[78vw] -translate-x-1/2 overflow-hidden md:h-full md:w-[35vw]">
          {slides.map((slide, i) => {
            const v = visibility(pos, i);
            if (v <= 0) return null;
            return (
              <img
                key={`fg-${i}`}
                src={imageOr(slide.imageUrl, seed + i * 3, 1400)}
                alt={slide.title || ''}
                referrerPolicy="no-referrer"
                loading={i === 0 ? 'eager' : 'lazy'}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ opacity: v, transform: `scale(${1.04 - 0.04 * v})` }}
              />
            );
          })}
        </div>

        {/* Section header */}
        <div className="pointer-events-none absolute left-6 top-8 z-20 sm:left-10 md:left-16 md:top-14">
          {(s.badgeText ?? 'Designer collections') && (
            <span className="subheading block text-[11px] font-medium uppercase tracking-[0.25em] text-white/90">
              {s.badgeText ?? 'Designer collections'}
            </span>
          )}
          <h2 className="overlay-heading font-display mt-2 text-3xl leading-tight text-white md:text-5xl">
            {s.title || 'Discover our designers'}
          </h2>
          {s.buttonText && (
            <button
              type="button"
              onClick={() => ctx.go(s.buttonLink || '/shop')}
              className="pointer-events-auto mt-4 border-b border-white/80 pb-1 text-[10px] font-medium uppercase tracking-[0.2em] text-white transition-opacity hover:opacity-70"
            >
              {s.buttonText}
            </button>
          )}
        </div>

        {/* Slide text, alternating sides */}
        {slides.map((slide, i) => {
          const v = visibility(pos, i);
          if (v <= 0) return null;
          const right = i % 2 === 1;
          const words = String(slide.title || '').trim().split(/\s+/).filter(Boolean);
          return (
            <div
              key={`txt-${i}`}
              aria-hidden={i !== active}
              className={`absolute inset-x-6 bottom-24 z-20 sm:inset-x-10 md:inset-x-auto md:bottom-auto md:top-1/2 md:w-[26vw] ${
                right ? 'md:right-16 md:text-right' : 'md:left-16 md:text-left'
              } ${v < 0.5 ? 'pointer-events-none' : ''}`}
              style={{ opacity: v, transform: `translateY(${(1 - v) * 24}px)` }}
            >
              <div className="md:-translate-y-1/2">
                {label && (
                  <span className="block text-[11px] font-medium uppercase tracking-[0.25em] text-white/90">
                    {label} · {pad(i + 1)}
                  </span>
                )}
                <h3 className="overlay-heading font-display mt-3 text-[clamp(3rem,7.5vw,8.5rem)] leading-[0.88] text-white">
                  {words.map((w, wi) => <span key={wi} className="block">{w}</span>)}
                </h3>
                {slide.description && (
                  <p className={`overlay-text mt-5 max-w-sm text-[15px] leading-relaxed text-white/85 ${right ? 'md:ml-auto' : ''}`}>
                    {slide.description}
                  </p>
                )}
                {slide.buttonText && (
                  <button
                    type="button"
                    tabIndex={i === active ? 0 : -1}
                    onClick={() => ctx.go(slide.buttonLink || '/shop')}
                    className="mt-6 inline-flex items-center gap-3 border-b border-white/80 pb-2 text-[11px] font-medium uppercase tracking-[0.2em] text-white transition-opacity hover:opacity-70"
                  >
                    {slide.buttonText}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Progress line, counter and arrows */}
        <div className="absolute inset-x-6 bottom-6 z-30 sm:inset-x-10 md:inset-x-16">
          <div className="mb-5 flex items-center justify-end gap-5 text-white">
            <button
              type="button"
              aria-label="Previous slide"
              disabled={active === 0}
              onClick={() => goTo(active - 1)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/70 transition hover:bg-white hover:text-ink disabled:pointer-events-none disabled:opacity-30"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <span className="min-w-18 text-center text-[11px] font-medium tracking-[0.15em] tabular-nums">
              {pad(active + 1)} / {pad(count)}
            </span>
            <button
              type="button"
              aria-label="Next slide"
              disabled={active === count - 1}
              onClick={() => goTo(active + 1)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/70 transition hover:bg-white hover:text-ink disabled:pointer-events-none disabled:opacity-30"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          <div className="relative h-px w-full bg-white/25">
            <span className="absolute inset-y-0 left-0 bg-white" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
