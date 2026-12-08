/** Riding zoom: close to you in town, eases out as you speed up so you see further ahead. */
export const navZoom = (kmh = 0) => (kmh <= 25 ? 17.6 : kmh >= 70 ? 16.3 : 17.6 - ((kmh - 25) / 45) * 1.3);
