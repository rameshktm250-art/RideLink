#!/usr/bin/env node
// Stand-in for a native companion app: listens on ws://127.0.0.1:8765 and prints every message RideLink sends.
// Usage: node tools/mock-companion.mjs [port]
import { WebSocketServer } from 'ws';

const port = Number(process.argv[2] ?? 8765);
const wss = new WebSocketServer({ host: '127.0.0.1', port });
console.log(`mock companion listening on ws://127.0.0.1:${port}`);
wss.on('connection', (ws) => {
  console.log('client connected');
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === 'nav') {
      const p = m.payload;
      console.log(`nav ${p.kind.padEnd(9)} ${p.maneuver.padEnd(18)} in ${String(p.distanceToTurnM).padStart(5)} m  road="${p.roadName}"  left ${p.remainingDistanceM} m  ${p.speedKmh} km/h`);
    } else console.log('msg', m);
  });
  ws.on('close', () => console.log('client closed'));
});
