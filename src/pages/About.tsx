import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, useActiveRider } from '../components/Riders';

/** About Gen3 Connect: three swipe pages telling the story (6D). Map credits live on the last page (7F). */
export default function About() {
  const go = useNavigate();
  const { rider } = useActiveRider();
  const [i, setI] = useState(0);
  const el = useRef<HTMLDivElement>(null);
  const to = (n: number) => el.current?.scrollTo({ left: n * el.current.clientWidth, behavior: 'smooth' });
  return (
    <div className="about">
      <button className="ibtn press about-x" onClick={() => go(-1)} aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></button>
      <div className="about-track" ref={el} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        <section>
          <div className="about-ic"><svg width="40" height="40" viewBox="0 0 24 24"><path d="M3 15a9 9 0 0118 0v2H3z" fill="#fff" /><path d="M12 8a5 5 0 015 5h-6z" fill="var(--accent)" /></svg></div>
          <h1>Built by a rider<br />for riders</h1>
          <p>Gen3 Connect was made in Galle by a KTM Duke 250 rider who wanted turn-by-turn directions on the bike's own TFT, without paying for an app or a gadget.</p>
        </section>
        <section>
          <div className="about-ic"><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 21V11a4 4 0 014-4h8M14 3l4 4-4 4" /></svg></div>
          <h1>Why it exists</h1>
          <p>Eyes on the road, not on a phone. Turn arrows on the dash, Sri Lankan roads, offline maps for places with no signal, and a home for KTM riders here: bikes, dealers and group rides.</p>
        </section>
        <section>
          <div className="about-me"><Avatar r={rider} size={84} /></div>
          <h1>About me</h1>
          <p>{rider?.name ? `${rider.name} · ` : ''}KTM Duke 250 rider from Galle, Sri Lanka. Ideas and bugs: tell me in the app's feedback or the riders group.</p>
          <div className="about-credits">
            <b>Credits</b>
            Map data © OpenStreetMap contributors (ODbL) · map tiles OpenFreeMap · routing Valhalla · Google Maps when you pick it. Bike prices and dealers from DPMC.
            KTM is a trademark of KTM AG. Gen3 Connect is an independent app, not made by or connected with KTM or DPMC.
          </div>
        </section>
      </div>
      <div className="about-dots">{[0, 1, 2].map((n) => <button key={n} className={n === i ? 'on' : ''} onClick={() => to(n)} aria-label={`Page ${n + 1}`} />)}</div>
    </div>
  );
}
