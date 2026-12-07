/** Google-style riding zoom: close in town, eases out as you speed up so you see further ahead. */
export const navZoom = (kmh = 0) => (kmh <= 25 ? 17 : kmh >= 70 ? 15.8 : 17 - ((kmh - 25) / 45) * 1.2);
