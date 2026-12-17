import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ABOUT, ABOUT_PHOTO } from '../lib/aboutText';
import { GlowField } from '../components/GlowField';

/** About Gen3 Connect: three swipe pages telling the story (6D). Map credits live on the last page (7F). */
export default function About() {
  const go = useNavigate();
  const [i, setI] = useState(0);
  const el = useRef<HTMLDivElement>(null);
  const to = (n: number) => el.current?.scrollTo({ left: n * el.current.clientWidth, behavior: 'smooth' });
  return (
    <div className="about">
      <GlowField count={6} />
      <button className="ibtn press about-x" onClick={() => go(-1)} aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></button>
      <div className="about-track" ref={el} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {ABOUT.map((t) => (
          <section key={t.key}>
            {t.key === 'me' ? <img className="about-photo" src={ABOUT_PHOTO} alt="RoMi" /> : (
              <div className="about-ic">{t.key === 'made'
                ? <svg width="40" height="40" viewBox="0 0 24 24"><path d="M3 15a9 9 0 0118 0v2H3z" fill="#fff" /><path d="M12 8a5 5 0 015 5h-6z" fill="var(--accent)" /></svg>
                : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 21V11a4 4 0 014-4h8M14 3l4 4-4 4" /></svg>}</div>
            )}
            <h1>{t.title}</h1>
            <p>{t.en}</p>
            <div className="about-si"><b>{t.si_title}</b>{t.si}</div>
            {t.key === 'me' && (
              <div className="about-credits">
                <b>Credits</b>
                Map data © OpenStreetMap contributors (ODbL) · map tiles OpenFreeMap · routing Valhalla · Google Maps when you pick it. Bike prices and dealers from DPMC.
                KTM is a trademark of KTM AG. Gen3 Connect is an independent fan project, not made by or connected with KTM or DPMC.
              </div>
            )}
          </section>
        ))}
      </div>
      <div className="about-dots">{[0, 1, 2].map((n) => <button key={n} className={n === i ? 'on' : ''} onClick={() => to(n)} aria-label={`Page ${n + 1}`} />)}</div>
    </div>
  );
}
