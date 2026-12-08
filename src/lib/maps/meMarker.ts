/**
 * The rider's ME icon, shared by the free map and Google maps so both look and turn the same:
 * orange glowing point, white arrow pointing the way you face / ride, a soft heading beam, black ME tag.
 */
export interface MeMarker { el: HTMLDivElement; set(headingDeg: number | null, mapBearingDeg: number): void }

export function makeMeMarker(): MeMarker {
  const el = document.createElement('div');
  el.className = 'me-mk';
  el.innerHTML =
    '<div class="me-beam"></div><div class="me-glow"></div>' +
    '<div class="me-dot"><div class="me-arrow"><svg width="16" height="16" viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z" fill="#fff"/></svg></div></div>' +
    '<span class="me-tag">ME</span>';
  const beam = el.querySelector('.me-beam') as HTMLDivElement;
  const arrow = el.querySelector('.me-arrow') as HTMLDivElement;
  return {
    el,
    set(h, bearing) {
      // screen angle = compass heading minus how far the map itself is turned
      const a = ((h ?? bearing) - bearing + 360) % 360;
      arrow.style.transform = `rotate(${a}deg)`;
      beam.style.opacity = h == null ? '0' : '1';
      beam.style.transform = `rotate(${a}deg)`;
    },
  };
}
