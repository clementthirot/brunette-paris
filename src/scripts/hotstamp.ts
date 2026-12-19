import { gsap, reducedMotion } from './motion';

/**
 * Animation signature : marquage à chaud / dorure.
 * 3 temps : légère dépression (ombre interne) → révélation dorée sable → reflet qui balaie de gauche à droite.
 *  - version longue (logo du hero d'accueil) : 1,6 s au total ;
 *  - version courte (H1 des pages d'offre)   : 0,8 s au total.
 * Avec prefers-reduced-motion : état final doré affiché directement, sans reflet.
 *
 * Utilisée seulement dans le studio cadeaux (aperçu du marquage au clic).
 * Au chargement des pages, voir `revealStamp` : simple apparition, sans reflet.
 */
export function playHotStamp(el: HTMLElement, total = 1.6, delay = 0.2) {
  const deboss = el.querySelector<HTMLElement>('[data-stamp-deboss]');
  const gold = el.querySelector<HTMLElement>('[data-stamp-gold]');
  const sheen = el.querySelector<HTMLElement>('[data-stamp-sheen]');
  if (!deboss || !gold || !sheen) return;

  if (reducedMotion()) {
    gsap.set([deboss, gold], { opacity: 1, scale: 1, filter: 'none' });
    gsap.set(sheen, { opacity: 0 });
    return;
  }
  const k = total / 1.6; // 0,5 → 0,6 → 0,5 s pour la version longue
  const tl = gsap.timeline({ delay });
  tl.fromTo(deboss, { opacity: 0, scale: 1.035 }, { opacity: 1, scale: 1, duration: 0.5 * k, ease: 'power2.out' })
    .fromTo(gold, { opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.6 * k, ease: 'power1.inOut' })
    .fromTo(
      sheen,
      { opacity: 1, backgroundPosition: '100% 0' },
      { backgroundPosition: '0% 0', duration: 0.5 * k, ease: 'power1.inOut' }
    )
    .set(sheen, { opacity: 0 });
  return tl;
}

/**
 * Titres dorés et logo du hero au chargement : apparition sobre en fondu,
 * sans flou ni reflet (rendu pro et neutre).
 */
export function revealStamp(el: HTMLElement, duration = 0.6, delay = 0.2) {
  const layers = el.querySelectorAll<HTMLElement>('[data-stamp-deboss], [data-stamp-gold]');
  if (!layers.length) return;
  if (reducedMotion()) {
    gsap.set(layers, { opacity: 1 });
    return;
  }
  return gsap.to(layers, { opacity: 1, duration, delay, ease: 'power1.out' });
}

export function initHotStamps() {
  document.querySelectorAll<HTMLElement>('[data-stamp]:not([data-stamp-ready])').forEach((el) => {
    el.dataset.stampReady = '';
    const duration = parseFloat(el.dataset.stampDuration || '0.6');
    revealStamp(el, duration, parseFloat(el.dataset.stampDelay || '0.2'));
  });
}
