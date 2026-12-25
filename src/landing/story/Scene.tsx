/**
 * "The call", drawn as one SVG: Mummy's kitchen in daylight and his hostel
 * room at night, joined by an old curly phone cord. The Bahana Meter is a
 * steel thali between them. Everything is a pure function of the story time,
 * so any moment can be shown, paused or skipped to.
 */

export const DURATION = 18;
export const beats = [0, 3, 5.5, 9, 12] as const;
export const lines = [
  { who: "mummy", from: 5.8, to: 7.4, hi: "खाना खाया?", en: "Did you eat?" },
  { who: "son", from: 7.4, to: 9.1, hi: "हाँ हाँ, खा लिया…", en: "Yes yes, I ate…" },
  { who: "mummy", from: 9.2, to: 12.1, hi: "झूठ! Plate दिखाओ, अभी।", en: "Liar. Show me your plate, now." },
  { who: "mummy", from: 13.2, to: 16.8, hi: "शाबाश! अब पानी भी।", en: "That's my boy. Now water too." },
] as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const seg = (t: number, a: number, b: number) => ease(clamp01((t - a) / (b - a)));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
type P = [number, number];
const lerpP = (a: P, b: P, k: number): P => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
const deg = (r: number) => (r * 180) / Math.PI;

export function poseAt(t: number) {
  const speaking = (who: "mummy" | "son") => lines.some((l) => l.who === who && t >= l.from && t < l.to);
  return {
    t,
    calling: seg(t, 3, 3.8),
    picked: seg(t, 4.6, 5.2),
    scold: seg(t, 9.1, 9.5) * (1 - seg(t, 12, 12.6)),
    eats: seg(t, 12.2, 13.2),
    happy: seg(t, 13.2, 13.8),
    cord: seg(t, 3.1, 4.4),
    excuse: t < 7.6 ? 0 : t < 12.6 ? seg(t, 7.6, 8.6) * 0.88 : mix(0.88, 0.06, seg(t, 12.6, 14.6)),
    mummyTalks: speaking("mummy"),
    sonTalks: speaking("son"),
    blink: (t % 3.7) < 0.12 || ((t + 1.3) % 5.1) < 0.12,
  };
}
export type Pose = ReturnType<typeof poseAt>;

/** Two-bone arm: where the elbow goes for a hand target. `bend` picks the side the elbow sticks out. */
function elbowFor(s: P, h: P, upper: number, fore: number, bend: 1 | -1): P {
  const dx = h[0] - s[0];
  const dy = h[1] - s[1];
  const d = Math.min(upper + fore - 0.01, Math.max(Math.abs(upper - fore) + 0.01, Math.hypot(dx, dy)));
  const a = Math.atan2(dy, dx);
  const cos = (upper * upper + d * d - fore * fore) / (2 * upper * d);
  const off = Math.acos(Math.min(1, Math.max(-1, cos))) * bend;
  return [s[0] + Math.cos(a + off) * upper, s[1] + Math.sin(a + off) * upper];
}

const SKIN_M = "#C68A5C";
const SKIN_S = "#B57A4E";
const LINE = "#5B3420";

type HandPose = "fist" | "point" | "hold" | "open" | "spoon" | "type";

/** A hand at the wrist, pointing along `angle` (radians), with real fingers. */
function Hand({ at, angle, pose, skin, flip = false, phase = 0 }: { at: P; angle: number; pose: HandPose; skin: string; flip?: boolean; phase?: number }) {
  const s = flip ? -1 : 1;
  const finger = (y: number, len: number, curl: number, w = 3.6) => (
    <line x1={6} y1={y * s} x2={6 + len * Math.cos(curl)} y2={(y + len * Math.sin(curl)) * s} stroke={skin} strokeWidth={w} strokeLinecap="round" />
  );
  return (
    <g transform={`translate(${at[0]} ${at[1]}) rotate(${deg(angle)})`}>
      {pose === "hold" && <rect x={4} y={-12} width={9} height={22} rx={2.5} fill="#1B1714" transform={`rotate(${-90 * s} 8 -1)`} />}
      {pose === "spoon" && (
        <g>
          <line x1={8} y1={0} x2={26} y2={-3 * s} stroke="#C9CDD2" strokeWidth={2.4} strokeLinecap="round" />
          <ellipse cx={29} cy={-3.6 * s} rx={4.4} ry={2.8} fill="#DADDE1" stroke="#9AA0A6" strokeWidth={0.8} />
          <ellipse cx={29.5} cy={-4.6 * s} rx={2.8} ry={1.4} fill="#F4E9D0" />
        </g>
      )}
      {/* Palm */}
      <ellipse cx={5} cy={0} rx={7.2} ry={6.2} fill={skin} stroke={LINE} strokeWidth={0.9} />
      {pose === "open" && (
        <g>
          {finger(-4.5, 9, -0.25)}
          {finger(-1.5, 10.5, -0.08)}
          {finger(1.5, 10, 0.08)}
          {finger(4.3, 8, 0.25, 3.2)}
          {finger(-6, 7, -1.1, 3.6)}
        </g>
      )}
      {pose === "type" && (
        <g>
          {[-4.5, -1.5, 1.5, 4.3].map((y, i) => (
            <line key={y} x1={7} y1={y} x2={13 + Math.sin(phase * 22 + i * 1.7) * 1.8} y2={y + 3} stroke={skin} strokeWidth={3.3} strokeLinecap="round" />
          ))}
        </g>
      )}
      {(pose === "fist" || pose === "point" || pose === "hold" || pose === "spoon") && (
        <g>
          {/* Curled fingers as knuckles */}
          {[-4.2, -1.4, 1.4, 4.2].map((y, i) => (i === 0 && pose === "point" ? null : <circle key={y} cx={11} cy={y * s} r={2.3} fill={skin} stroke={LINE} strokeWidth={0.7} />))}
          {pose === "point" && <line x1={10} y1={-4.2 * s} x2={23} y2={-5.5 * s} stroke={skin} strokeWidth={3.6} strokeLinecap="round" />}
          {/* Thumb */}
          <line x1={3} y1={-5.5 * s} x2={9} y2={-7.8 * s} stroke={skin} strokeWidth={3.4} strokeLinecap="round" />
        </g>
      )}
    </g>
  );
}

/** Upper arm (in a sleeve) and forearm, then the hand. Bangles optional. */
function Arm({ shoulder, hand, upper, fore, bend, sleeve, sleeveLen, skin, pose, bangles = false, flip = false, phase = 0, width = 11 }: {
  shoulder: P; hand: P; upper: number; fore: number; bend: 1 | -1; sleeve: string; sleeveLen: number; skin: string; pose: HandPose; bangles?: boolean; flip?: boolean; phase?: number; width?: number;
}) {
  const e = elbowFor(shoulder, hand, upper, fore, bend);
  const fa = Math.atan2(hand[1] - e[1], hand[0] - e[0]);
  const sleeveEnd = lerpP(shoulder, e, sleeveLen);
  const wrist: P = [hand[0] - Math.cos(fa) * 2, hand[1] - Math.sin(fa) * 2];
  return (
    <g>
      <path d={`M${shoulder[0]} ${shoulder[1]} L${e[0]} ${e[1]} L${wrist[0]} ${wrist[1]}`} fill="none" stroke={LINE} strokeWidth={width + 2} strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M${shoulder[0]} ${shoulder[1]} L${e[0]} ${e[1]} L${wrist[0]} ${wrist[1]}`} fill="none" stroke={skin} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      {sleeveLen > 0 && <path d={`M${shoulder[0]} ${shoulder[1]} L${sleeveEnd[0]} ${sleeveEnd[1]}`} stroke={sleeve} strokeWidth={width + 5} strokeLinecap="round" />}
      {bangles &&
        [6, 9, 12].map((d, i) => {
          const p: P = [hand[0] - Math.cos(fa) * d, hand[1] - Math.sin(fa) * d];
          return <ellipse key={d} cx={p[0]} cy={p[1]} rx={1.6} ry={6.6} fill="none" stroke={i === 1 ? "#C0392B" : "#E0A526"} strokeWidth={1.6} transform={`rotate(${deg(fa)} ${p[0]} ${p[1]})`} />;
        })}
      <Hand at={hand} angle={fa} pose={pose} skin={skin} flip={flip} phase={phase} />
    </g>
  );
}

/* ---------- Mummy ---------- */

function Mummy({ p }: { p: Pose }) {
  const bob = Math.sin(p.t * 2.2) * 1.2 + p.happy * Math.sin(p.t * 6) * 1.5;
  const shake = Math.sin(p.t * 9) * 2.6 * p.scold;
  const x = 196;
  const hy = 196 + bob;
  const lShoulder: P = [x - 22, 246 + bob];
  const rShoulder: P = [x + 22, 246 + bob];
  // Her right arm (screen left): hip → wagging finger while scolding → hand on her heart when he eats.
  const wag = Math.sin(p.t * 12) * 9 * p.scold;
  const lHand = lerpP(lerpP([x - 26, 300 + bob], [x - 70 + wag, 196 + bob], p.scold), [x - 2, 272 + bob], p.happy);
  // Her left arm (screen right): on her hip, then the phone at her ear.
  const rHand = lerpP([x + 26, 300 + bob], [x + 27, hy + 4], p.calling);
  const browTilt = p.scold * 10 - p.happy * 4;
  const mouthOpen = p.mummyTalks ? 2 + Math.abs(Math.sin(p.t * 17)) * 4 : 0;
  return (
    <g>
      {/* Shadow */}
      <ellipse cx={x} cy={466} rx={64} ry={7} fill="url(#dots-ink)" opacity={0.5} />
      {/* Chappals */}
      <ellipse cx={x - 14} cy={461} rx={11} ry={4} fill="#7A3B1F" />
      <ellipse cx={x + 14} cy={461} rx={11} ry={4} fill="#7A3B1F" />
      {/* Saree skirt with pleats and a border */}
      <path d={`M${x - 30} ${296 + bob} C${x - 40} 360 ${x - 54} 420 ${x - 58} 458 L${x + 58} 458 C${x + 52} 420 ${x + 40} 360 ${x + 30} ${296 + bob} Z`} fill="#FF6600" stroke={LINE} strokeWidth={1.2} />
      {[-30, -16, -2, 12, 26].map((dx) => (
        <path key={dx} d={`M${x + dx * 0.55} ${340} Q${x + dx} 400 ${x + dx * 1.35} 456`} stroke="#D85400" strokeWidth={1.4} fill="none" />
      ))}
      <path d={`M${x - 58} 448 L${x + 58} 448 L${x + 58} 458 L${x - 58} 458 Z`} fill="#8B1E3F" />
      {Array.from({ length: 12 }, (_, i) => (
        <circle key={i} cx={x - 53 + i * 9.6} cy={453} r={1.4} fill="#F5B400" />
      ))}
      {/* Blouse */}
      <path d={`M${x - 24} ${244 + bob} Q${x} ${238 + bob} ${x + 24} ${244 + bob} L${x + 28} ${300 + bob} L${x - 28} ${300 + bob} Z`} fill="#8B1E3F" stroke={LINE} strokeWidth={1.2} />
      {/* Midriff */}
      <rect x={x - 26} y={292 + bob} width={52} height={8} fill={SKIN_M} />
      {/* Pallu over her left shoulder, across the body */}
      <path d={`M${x + 22} ${242 + bob} C${x + 6} ${270 + bob} ${x - 18} ${300 + bob} ${x - 34} ${336 + bob} L${x - 20} ${346 + bob} C${x - 2} ${312 + bob} ${x + 18} ${286 + bob} ${x + 32} ${262 + bob} Z`} fill="#FF8A2E" stroke={LINE} strokeWidth={1.1} />
      <path d={`M${x + 28} ${250 + bob} C${x + 12} ${280 + bob} ${x - 8} ${308 + bob} ${x - 26} ${342 + bob}`} stroke="#8B1E3F" strokeWidth={4} fill="none" />
      {/* Neck and mangalsutra */}
      <rect x={x - 6} y={hy + 20} width={12} height={22} fill={SKIN_S} />
      <path d={`M${x - 10} ${hy + 34} Q${x} ${hy + 50} ${x + 10} ${hy + 34}`} stroke="#2A1A14" strokeWidth={1.2} fill="none" />
      <circle cx={x} cy={hy + 46} r={2} fill="#E0A526" />
      {/* Arms */}
      <Arm shoulder={lShoulder} hand={lHand} upper={44} fore={42} bend={p.scold > 0.3 || p.happy > 0.5 ? -1 : 1} sleeve="#8B1E3F" sleeveLen={0.35} skin={SKIN_M} pose={p.scold > 0.4 ? "point" : p.happy > 0.4 ? "open" : "fist"} bangles flip />
      {/* Head */}
      <g transform={`translate(${shake} 0)`}>
        {/* Bun behind */}
        <circle cx={x - 20} cy={hy - 14} r={13} fill="#2A1A14" />
        <circle cx={x - 22} cy={hy - 16} r={3} fill="#F2F2F2" opacity={0.9} />
        <ellipse cx={x} cy={hy} rx={24} ry={27} fill={SKIN_M} stroke={LINE} strokeWidth={1.2} />
        {/* Hair with a middle parting */}
        <path d={`M${x - 25} ${hy - 2} C${x - 26} ${hy - 30} ${x - 8} ${hy - 32} ${x} ${hy - 27} C${x + 8} ${hy - 32} ${x + 26} ${hy - 30} ${x + 25} ${hy - 2} C${x + 18} ${hy - 20} ${x + 6} ${hy - 22} ${x} ${hy - 22} C${x - 6} ${hy - 22} ${x - 18} ${hy - 20} ${x - 25} ${hy - 2} Z`} fill="#2A1A14" />
        <line x1={x} y1={hy - 27} x2={x} y2={hy - 21} stroke="#D9381E" strokeWidth={1.6} />
        {/* Ears and jhumkas */}
        <ellipse cx={x - 24} cy={hy + 2} rx={3.4} ry={5} fill={SKIN_S} />
        <ellipse cx={x + 24} cy={hy + 2} rx={3.4} ry={5} fill={SKIN_S} />
        <path d={`M${x - 27.5} ${hy + 9} l3.5 7 l-7 0 Z`} fill="#E0A526" />
        <path d={`M${x + 20.5} ${hy + 9} l3.5 7 l-7 0 Z`} fill="#E0A526" />
        {/* Brows */}
        <line x1={x - 13} y1={hy - 9 - browTilt * 0.1} x2={x - 4} y2={hy - 9 + browTilt * 0.35} stroke="#2A1A14" strokeWidth={2} strokeLinecap="round" />
        <line x1={x + 4} y1={hy - 9 + browTilt * 0.35} x2={x + 13} y2={hy - 9 - browTilt * 0.1} stroke="#2A1A14" strokeWidth={2} strokeLinecap="round" />
        {/* Eyes */}
        {p.blink ? (
          <>
            <line x1={x - 12} y1={hy - 2} x2={x - 5} y2={hy - 2} stroke="#2A1A14" strokeWidth={1.6} strokeLinecap="round" />
            <line x1={x + 5} y1={hy - 2} x2={x + 12} y2={hy - 2} stroke="#2A1A14" strokeWidth={1.6} strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx={x - 8.5} cy={hy - 2} rx={3.6} ry={3} fill="#FFF" />
            <ellipse cx={x + 8.5} cy={hy - 2} rx={3.6} ry={3} fill="#FFF" />
            <circle cx={x - 8 + p.calling * 1.5} cy={hy - 2} r={2} fill="#2A1A14" />
            <circle cx={x + 9 + p.calling * 1.5} cy={hy - 2} r={2} fill="#2A1A14" />
          </>
        )}
        {/* Bindi, nose, nose pin */}
        <circle cx={x} cy={hy - 12} r={2.2} fill="#D9381E" />
        <path d={`M${x} ${hy - 1} Q${x + 3} ${hy + 6} ${x - 1} ${hy + 7}`} stroke={LINE} strokeWidth={1.1} fill="none" />
        <circle cx={x + 3} cy={hy + 6} r={1} fill="#E0A526" />
        {/* Mouth: talking, cross, or smiling */}
        {mouthOpen > 0 ? (
          <ellipse cx={x} cy={hy + 14} rx={4.5} ry={mouthOpen / 2 + 0.6} fill="#7A2626" />
        ) : (
          <path d={`M${x - 6} ${hy + 14 + p.scold * 2} Q${x} ${hy + 14 + (p.happy * 5 - p.scold * 3)} ${x + 6} ${hy + 14 + p.scold * 2}`} stroke="#7A2626" strokeWidth={1.8} fill="none" strokeLinecap="round" />
        )}
        {p.happy > 0.3 && (
          <>
            <circle cx={x - 15} cy={hy + 8} r={3.4} fill="#E86A5A" opacity={0.35} />
            <circle cx={x + 15} cy={hy + 8} r={3.4} fill="#E86A5A" opacity={0.35} />
          </>
        )}
      </g>
      {/* Phone arm in front of her face */}
      <Arm shoulder={rShoulder} hand={rHand} upper={44} fore={42} bend={-1} sleeve="#8B1E3F" sleeveLen={0.35} skin={SKIN_M} pose={p.calling > 0.5 ? "hold" : "fist"} bangles />
    </g>
  );
}

/* ---------- Kitchen ---------- */

function Kitchen({ p }: { p: Pose }) {
  const minute = ((47 + p.t / 6) / 60) * Math.PI * 2 - Math.PI / 2;
  const hour = ((1 + 47 / 60) / 12) * Math.PI * 2 - Math.PI / 2;
  return (
    <g>
      <rect x={0} y={0} width={392} height={520} fill="#FFF1DE" />
      {/* Tiles behind the counter */}
      <rect x={0} y={250} width={150} height={92} fill="url(#tiles)" />
      {/* Window with a marigold toran */}
      <rect x={26} y={58} width={120} height={112} rx={4} fill="#FFFFFF" stroke={LINE} strokeWidth={1.4} />
      <rect x={32} y={64} width={108} height={100} fill="#CFE8F5" />
      <circle cx={118} cy={92} r={12} fill="#FFE08A" />
      <path d="M32 150 Q60 134 86 146 T140 140 L140 164 L32 164 Z" fill="#9CCB8A" />
      <line x1={86} y1={64} x2={86} y2={164} stroke={LINE} strokeWidth={1.2} />
      <line x1={32} y1={114} x2={140} y2={114} stroke={LINE} strokeWidth={1.2} />
      {Array.from({ length: 11 }, (_, i) => (
        <g key={i}>
          <circle cx={30 + i * 11.2} cy={60 + Math.sin((i / 10) * Math.PI) * 9} r={4.2} fill={i % 2 ? "#FF8A00" : "#F5B400"} />
          {i % 3 === 1 && <path d={`M${30 + i * 11.2} ${64 + Math.sin((i / 10) * Math.PI) * 9} l0 12`} stroke="#3F7D3A" strokeWidth={2} />}
        </g>
      ))}
      {/* Shelf with steel dabbas */}
      <rect x={20} y={204} width={130} height={5} rx={2} fill="#A8743F" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={26 + i * 30} y={178 - (i % 2) * 6} width={22} height={26 + (i % 2) * 6} rx={3} fill="url(#steel)" stroke="#8A9097" strokeWidth={0.8} />
          <rect x={25 + i * 30} y={176 - (i % 2) * 6} width={24} height={4} rx={1.5} fill="#B9BEC4" />
        </g>
      ))}
      {/* Wall clock at 1:47 */}
      <circle cx={300} cy={84} r={24} fill="#FFFFFF" stroke={LINE} strokeWidth={2} />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return <line key={i} x1={300 + Math.cos(a) * 19} y1={84 + Math.sin(a) * 19} x2={300 + Math.cos(a) * 21.5} y2={84 + Math.sin(a) * 21.5} stroke={LINE} strokeWidth={1.2} />;
      })}
      <line x1={300} y1={84} x2={300 + Math.cos(hour) * 11} y2={84 + Math.sin(hour) * 11} stroke="#2A1A14" strokeWidth={2.6} strokeLinecap="round" />
      <line x1={300} y1={84} x2={300 + Math.cos(minute) * 17} y2={84 + Math.sin(minute) * 17} stroke="#2A1A14" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={300} cy={84} r={2} fill="#D9381E" />
      {/* Calendar */}
      <rect x={316} y={150} width={46} height={56} rx={2} fill="#FFFFFF" stroke={LINE} strokeWidth={1.1} />
      <rect x={316} y={150} width={46} height={14} fill="#D9381E" />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={321 + (i % 4) * 10} y={170 + Math.floor(i / 4) * 11} width={6} height={6} fill={i === 8 ? "#FF6600" : "#E8DCCB"} />
      ))}
      {/* Counter, stove and pressure cooker */}
      <rect x={0} y={336} width={154} height={10} fill="#6E4A2E" />
      <rect x={0} y={346} width={150} height={124} fill="#A8743F" />
      <rect x={10} y={360} width={60} height={90} rx={3} fill="#956434" stroke="#7A5129" />
      <rect x={80} y={360} width={60} height={90} rx={3} fill="#956434" stroke="#7A5129" />
      <circle cx={62} cy={404} r={3} fill="#E0A526" />
      <circle cx={88} cy={404} r={3} fill="#E0A526" />
      <rect x={30} y={330} width={84} height={7} rx={2} fill="#2F2F2F" />
      <path d="M44 330 L44 298 Q44 290 52 290 L94 290 Q102 290 102 298 L102 330 Z" fill="url(#steel)" stroke="#7D838A" strokeWidth={1} />
      <rect x={40} y={284} width={66} height={8} rx={3} fill="#C7CCD1" stroke="#7D838A" strokeWidth={0.8} />
      <rect x={102} y={287} width={30} height={5} rx={2.5} fill="#1E1E1E" />
      <rect x={69} y={270} width={8} height={15} rx={2} fill="#1E1E1E" />
      {[0, 1, 2].map((k) => {
        const ph = (p.t * 0.5 + k / 3) % 1;
        return (
          <path
            key={k}
            d={`M73 ${266 - ph * 60} q -7 -8 0 -16 q 7 -8 0 -16`}
            stroke="#BFB5A8"
            strokeWidth={2.4}
            fill="none"
            strokeLinecap="round"
            opacity={Math.sin(ph * Math.PI) * 0.8}
            transform={`translate(${Math.sin(p.t * 2 + k) * 3} 0)`}
          />
        );
      })}
      {/* Floor */}
      <rect x={0} y={462} width={392} height={58} fill="#E9CFAE" />
      <rect x={0} y={462} width={392} height={58} fill="url(#dots-ink)" opacity={0.12} />
      {/* The scolding: the kitchen glows a little hotter */}
      <rect x={0} y={0} width={392} height={520} fill="#FF6600" opacity={p.scold * 0.08} />
      <Mummy p={p} />
    </g>
  );
}

/* ---------- Son ---------- */

const SKIN_B = "#B87A4B";

function Son({ p, thaliX }: { p: Pose; thaliX: number }) {
  const slump = p.scold * 8;
  const lean = p.eats * 8;
  const x = 528;
  const hy = 262 + slump - lean * 0.4;
  const hx = x + 22 + lean;
  const farShoulder: P = [x + 34 + lean * 0.6, 302 + slump * 0.6];
  const nearShoulder: P = [x + 18 + lean * 0.6, 304 + slump * 0.6];
  const typing = p.eats < 0.3 && p.picked < 0.4;
  // Near hand: keyboard → phone at ear → (phone on speaker) spoon between thali and mouth.
  const spoonCycle = ease((Math.sin((p.t - 13.4) * 3.4) + 1) / 2) * seg(p.t, 13.3, 13.7);
  const mouth: P = [hx + 14, hy + 14];
  const nearHand =
    p.eats > 0.5 ? lerpP([thaliX - 10, 352], mouth, spoonCycle) : lerpP([640 + Math.sin(p.t * 19) * 2, 352], [692, 353], p.picked);
  const farHand: P = p.eats > 0.5 ? [thaliX + 22, 356] : [656 + Math.sin(p.t * 17 + 1) * 2, 350];
  const chewing = p.eats > 0.5 && spoonCycle < 0.3 && p.t > 13.6;
  const mouthOpen = p.sonTalks ? 1.5 + Math.abs(Math.sin(p.t * 15)) * 3.5 : chewing ? 1 + Math.abs(Math.sin(p.t * 9)) * 2 : 0;
  return (
    <g>
      {/* Chair */}
      <rect x={x - 26} y={290} width={9} height={110} rx={3} fill="#3A3F55" />
      <rect x={x - 26} y={384} width={66} height={9} rx={3} fill="#3A3F55" />
      <line x1={x - 18} y1={393} x2={x - 22} y2={462} stroke="#3A3F55" strokeWidth={5} />
      <line x1={x + 34} y1={393} x2={x + 38} y2={462} stroke="#3A3F55" strokeWidth={5} />
      {/* Far arm (behind body) */}
      <Arm shoulder={farShoulder} hand={farHand} upper={46} fore={44} bend={1} sleeve="#2F6F73" sleeveLen={1} skin={SKIN_B} pose={typing ? "type" : "open"} phase={p.t} width={13} />
      {/* Legs: jeans and sneakers */}
      <path d={`M${x - 6} 374 L${x + 62} 380 L${x + 66} 452`} stroke="#33415C" strokeWidth={20} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <path d={`M${x + 56} 452 q 12 -6 26 2 q 2 6 -2 8 l -26 0 Z`} fill="#F2F2F2" stroke="#33415C" strokeWidth={1.2} />
      {/* Hoodie */}
      <path d={`M${x + 4 + lean * 0.6} ${292 + slump * 0.6} Q${x + 26 + lean} ${284 + slump * 0.6} ${x + 46 + lean * 0.6} ${294 + slump * 0.6} L${x + 44} 382 L${x - 8} 382 Z`} fill="#2F6F73" stroke="#1D4648" strokeWidth={1.2} />
      <path d={`M${x + 4 + lean * 0.6} ${294 + slump * 0.6} Q${x - 4} ${312 + slump} ${x + 6} ${326 + slump}`} stroke="#245558" strokeWidth={6} fill="none" strokeLinecap="round" />
      <line x1={x + 26 + lean * 0.7} y1={300 + slump * 0.6} x2={x + 25 + lean * 0.7} y2={322 + slump * 0.6} stroke="#F2F2F2" strokeWidth={1.4} />
      <line x1={x + 32 + lean * 0.7} y1={300 + slump * 0.6} x2={x + 33 + lean * 0.7} y2={320 + slump * 0.6} stroke="#F2F2F2" strokeWidth={1.4} />
      <rect x={x + 8} y={350} width={30} height={16} rx={4} fill="#245558" />
      {/* Head */}
      <g>
        <rect x={hx - 7} y={hy + 18} width={14} height={18} fill={SKIN_B} />
        <ellipse cx={hx} cy={hy} rx={23} ry={25} fill={SKIN_B} stroke={LINE} strokeWidth={1.2} />
        <ellipse cx={hx - 20} cy={hy + 2} rx={4} ry={6} fill="#A86E43" />
        {/* Messy hair */}
        <path
          d={`M${hx - 24} ${hy + 2} C${hx - 30} ${hy - 26} ${hx - 8} ${hy - 36} ${hx + 8} ${hy - 30} l6 -6 l1 8 l8 -4 l-2 8 C${hx + 26} ${hy - 14} ${hx + 22} ${hy - 10} ${hx + 18} ${hy - 12} C${hx + 6} ${hy - 22} ${hx - 10} ${hy - 14} ${hx - 16} ${hy - 4} Z`}
          fill="#1E1612"
        />
        {/* Glasses */}
        <circle cx={hx + 6} cy={hy - 1} r={6.5} fill="#FFFFFF" fillOpacity={0.25} stroke="#1E1612" strokeWidth={1.6} />
        <circle cx={hx + 20} cy={hy - 1} r={5.5} fill="#FFFFFF" fillOpacity={0.25} stroke="#1E1612" strokeWidth={1.6} />
        <line x1={hx + 12.5} y1={hy - 1} x2={hx + 14.5} y2={hy - 1} stroke="#1E1612" strokeWidth={1.4} />
        <line x1={hx - 0.5} y1={hy - 2} x2={hx - 16} y2={hy} stroke="#1E1612" strokeWidth={1.4} />
        {/* Eyes (looking at the screen, then down when scolded) */}
        {p.blink ? (
          <>
            <line x1={hx + 4} y1={hy} x2={hx + 9} y2={hy} stroke="#1E1612" strokeWidth={1.4} />
            <line x1={hx + 18} y1={hy} x2={hx + 22} y2={hy} stroke="#1E1612" strokeWidth={1.4} />
          </>
        ) : (
          <>
            <circle cx={hx + 7.5} cy={hy - 0.5 + p.scold * 2} r={1.9} fill="#1E1612" />
            <circle cx={hx + 21} cy={hy - 0.5 + p.scold * 2} r={1.7} fill="#1E1612" />
          </>
        )}
        {/* Worried brows when scolded */}
        <line x1={hx + 2} y1={hy - 10 + p.scold * 2} x2={hx + 10} y2={hy - 11 - p.scold * 2} stroke="#1E1612" strokeWidth={1.8} strokeLinecap="round" />
        <line x1={hx + 17} y1={hy - 11 - p.scold * 2} x2={hx + 24} y2={hy - 10 + p.scold * 2} stroke="#1E1612" strokeWidth={1.8} strokeLinecap="round" />
        <path d={`M${hx + 22} ${hy + 2} q 4 4 0 7`} stroke={LINE} strokeWidth={1.1} fill="none" />
        {mouthOpen > 0 ? (
          <ellipse cx={hx + 15} cy={hy + 14} rx={3.8} ry={mouthOpen / 2 + 0.5} fill="#6E2626" />
        ) : (
          <path d={`M${hx + 10} ${hy + 14} Q${hx + 15} ${hy + 14 + (p.happy * 4 - p.scold * 3)} ${hx + 20} ${hy + 14}`} stroke="#6E2626" strokeWidth={1.6} fill="none" strokeLinecap="round" />
        )}
        {/* A sweat drop while she scolds */}
        {p.scold > 0.5 && <path d={`M${hx - 12} ${hy - 16} q -4 7 0 9 q 4 -2 0 -9`} fill="#8FD3F4" />}
      </g>
      {/* Near arm (in front) */}
      <Arm shoulder={nearShoulder} hand={nearHand} upper={46} fore={44} bend={1} sleeve="#2F6F73" sleeveLen={1} skin={SKIN_B} pose={p.eats > 0.5 ? "spoon" : p.picked > 0.5 ? "open" : "type"} phase={p.t + 0.5} width={13} />
    </g>
  );
}

/* ---------- Room ---------- */

function Room({ p }: { p: Pose }) {
  const laptopX = mix(600, 700, p.eats);
  const lid = mix(1, 0.06, seg(p.eats, 0, 0.6));
  const thaliX = mix(722, 640, p.eats);
  const eaten = seg(p.t, 13.4, 17.4);
  const food = 1 - eaten * 0.92;
  return (
    <g>
      <rect x={408} y={0} width={392} height={520} fill="#232842" />
      <rect x={408} y={0} width={392} height={520} fill="url(#dots-paper)" opacity={0.06} />
      {/* Window, moon, stars */}
      <rect x={622} y={52} width={128} height={110} rx={4} fill="#1A1E33" stroke="#4A5072" strokeWidth={2} />
      <circle cx={712} cy={88} r={14} fill="#FFF4D6" />
      {[[640, 74], [662, 128], [736, 140], [650, 104], [690, 60]].map(([sx, sy], i) => (
        <circle key={i} cx={sx} cy={sy} r={1.4 + Math.sin(p.t * 2 + i) * 0.5} fill="#FFF4D6" />
      ))}
      <line x1={686} y1={54} x2={686} y2={160} stroke="#4A5072" strokeWidth={2} />
      {/* Poster and fairy lights */}
      <rect x={440} y={74} width={62} height={84} rx={2} fill="#FF6600" />
      <circle cx={471} cy={104} r={16} fill="#FFD9BD" />
      <rect x={452} y={130} width={38} height={6} fill="#17120E" />
      <rect x={458} y={140} width={26} height={4} fill="#17120E" />
      <path d="M412 30 Q520 54 618 28" stroke="#4A5072" strokeWidth={1} fill="none" />
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={420 + i * 24} cy={34 + Math.sin((i / 8) * Math.PI) * 12} r={2.6} fill={["#F5B400", "#FF6600", "#FFD9BD"][i % 3]} opacity={0.55 + Math.sin(p.t * 3 + i) * 0.35} />
      ))}
      {/* Bed corner */}
      <rect x={748} y={372} width={52} height={90} fill="#3B3F5C" />
      <rect x={748} y={362} width={52} height={14} rx={4} fill="#D9DCEB" />
      {/* Floor */}
      <rect x={408} y={462} width={392} height={58} fill="#1A1E33" />
      {/* Laptop glow on him */}
      {lid > 0.2 && <ellipse cx={laptopX + 20} cy={300} rx={130 * lid} ry={90 * lid} fill="url(#screen-glow)" />}
      {/* Desk */}
      <rect x={576} y={362} width={176} height={10} rx={2} fill="#B07B4A" />
      <rect x={584} y={372} width={8} height={90} fill="#8A5E37" />
      <rect x={736} y={372} width={8} height={90} fill="#8A5E37" />
      {/* Books and a mug */}
      <rect x={730} y={340} width={18} height={22} rx={2} fill="#F2F2F2" stroke="#9AA0A6" />
      <path d="M748 346 q8 0 8 7 q0 6 -8 6" stroke="#9AA0A6" strokeWidth={2} fill="none" />
      {/* Laptop: open and glowing, then shut and pushed away */}
      <rect x={laptopX} y={355} width={70} height={7} rx={2} fill="#9AA0A6" />
      <rect x={laptopX + 4} y={356} width={44} height={2} fill="#6E747B" />
      {/* The lid, seen from behind; it folds flat when he shuts it. */}
      <g transform={`translate(${laptopX + 64} 356) skewX(${-12 * lid})`}>
        <rect x={-58} y={-46 * lid - 2} width={60} height={46 * lid + 3} rx={3} fill="#B9BEC4" stroke="#7E848B" strokeWidth={1} />
        {lid > 0.4 && <circle cx={-28} cy={-23 * lid} r={4} fill="#FF6600" opacity={0.8} />}
      </g>
      {/* The steel thali */}
      <ellipse cx={thaliX} cy={360} rx={38} ry={8} fill="#6E747B" />
      <ellipse cx={thaliX} cy={358} rx={37} ry={7.5} fill="url(#steel)" stroke="#8A9097" strokeWidth={0.8} />
      <ellipse cx={thaliX - 18} cy={355} rx={9 * food + 1} ry={4 * food + 0.5} fill="#F4F1E8" />
      <ellipse cx={thaliX + 4} cy={354} rx={7} ry={3.2} fill="#B9BEC4" />
      <ellipse cx={thaliX + 4} cy={353.5} rx={5.5 * food + 0.5} ry={2.2 * food + 0.3} fill="#E0A526" />
      <ellipse cx={thaliX + 22} cy={356} rx={8 * food + 1} ry={3 * food + 0.6} fill="#D9A55B" />
      {/* Steam once it's warm in his hands again */}
      {p.eats > 0.6 &&
        [0, 1].map((k) => {
          const ph = (p.t * 0.6 + k / 2) % 1;
          return <path key={k} d={`M${thaliX - 6 + k * 14} ${346 - ph * 30} q -5 -6 0 -12 q 5 -6 0 -12`} stroke="#FFD9BD" strokeWidth={1.8} fill="none" opacity={Math.sin(ph * Math.PI) * 0.7} />;
        })}
      <Son p={p} thaliX={thaliX} />
      {/* His phone when it's on the desk */}
      {p.eats <= 0.5 && (
        <g>
          <rect x={696} y={354} width={18} height={6} rx={1.5} fill="#111" stroke={p.calling > 0.3 ? "#FF6600" : "#333"} strokeWidth={1.2} />
          {p.picked > 0.5 && <text x={705} y={348} fontSize={7} fill="#FFD9BD" textAnchor="middle" fontFamily="inherit">speaker</text>}
        </g>
      )}
      {p.eats > 0.5 && <rect x={thaliX + 46} y={354} width={18} height={6} rx={1.5} fill="#111" stroke="#FF6600" strokeWidth={1.2} />}
    </g>
  );
}

/* ---------- Between them: the cord, the call and the meter ---------- */

function sonPhonePoint(p: Pose): P {
  const thaliX = mix(722, 640, p.eats);
  if (p.eats > 0.5) return [thaliX + 55, 356];
  return [705, 356];
}

function Cord({ p }: { p: Pose }) {
  if (p.cord <= 0) return null;
  const bob = Math.sin(p.t * 2.2) * 1.2 + p.happy * Math.sin(p.t * 6) * 1.5;
  const a: P = [216, 192 + bob];
  const b = sonPhonePoint(p);
  const c: P = [400, 40];
  const at = (k: number): P => lerpP(lerpP(a, c, k), lerpP(c, b, k), k);
  const pts: string[] = [];
  const n = Math.round(160 * p.cord);
  for (let i = 0; i <= n; i++) {
    const k = (i / 160) * 1;
    const q = at(k);
    const q2 = at(Math.min(1, k + 0.004));
    const nx = -(q2[1] - q[1]);
    const ny = q2[0] - q[0];
    const len = Math.hypot(nx, ny) || 1;
    // The coil of an old phone cord.
    const coil = Math.sin(k * 160) * 4.5;
    pts.push(`${(q[0] + (nx / len) * coil).toFixed(1)},${(q[1] + (ny / len) * coil).toFixed(1)}`);
  }
  const talking = p.mummyTalks || p.sonTalks;
  return (
    <g>
      <polyline points={pts.join(" ")} fill="none" stroke="#17120E" strokeWidth={3.4} strokeLinejoin="round" opacity={0.35} />
      <polyline points={pts.join(" ")} fill="none" stroke="#FF6600" strokeWidth={2} strokeLinejoin="round" />
      {p.cord >= 1 &&
        talking &&
        [0, 1, 2].map((i) => {
          let k = (p.t * 0.55 + i / 3) % 1;
          if (p.sonTalks) k = 1 - k;
          const q = at(k);
          return (
            <g key={i}>
              <circle cx={q[0]} cy={q[1]} r={9} fill="#FF6600" opacity={0.18} />
              <circle cx={q[0]} cy={q[1]} r={4} fill="#FFF4E6" stroke="#FF6600" strokeWidth={1.5} />
            </g>
          );
        })}
    </g>
  );
}

function CallPill({ p }: { p: Pose }) {
  if (p.picked <= 0.2) {
    if (p.calling <= 0.2) return null;
    return (
      <g transform="translate(400 22)" opacity={p.calling}>
        <rect x={-74} y={-14} width={148} height={28} rx={14} fill="#17120E" />
        <circle cx={-56} cy={0} r={7} fill="#30A46C" />
        <path d="M-59 -2 q3 5 6 6 l2 -2" stroke="#FFF" strokeWidth={1.6} fill="none" strokeLinecap="round" />
        <text x={-42} y={4} fontSize={11} fill="#FFF" fontFamily="inherit">
          Mummy (AI) calling…
        </text>
      </g>
    );
  }
  const secs = Math.max(0, Math.floor(p.t - 5));
  return (
    <g transform="translate(400 22)">
      <rect x={-64} y={-14} width={128} height={28} rx={14} fill="#17120E" />
      <circle cx={-48} cy={0} r={4} fill="#30A46C" />
      <text x={-38} y={4} fontSize={11} fill="#FFF" fontFamily="inherit">
        0:{String(secs).padStart(2, "0")}
      </text>
      {Array.from({ length: 6 }, (_, i) => {
        const h = p.mummyTalks || p.sonTalks ? 3 + Math.abs(Math.sin(p.t * 9 + i * 1.3)) * 9 : 2;
        return <rect key={i} x={10 + i * 7} y={-h / 2} width={3.4} height={h} rx={1.7} fill={p.sonTalks ? "#8FD3F4" : "#FF8A2E"} />;
      })}
    </g>
  );
}

/** The Bahana Meter as a steel thali: the needle swings from sach to bahana. */
function ThaliMeter({ p }: { p: Pose }) {
  const a = Math.PI + p.excuse * Math.PI;
  const label = p.t < 7.6 ? "Bahana Meter" : p.t < 12.6 ? `Bahana ${Math.round(p.excuse * 100)}% · photo bhej` : p.excuse > 0.2 ? `Bahana ${Math.round(p.excuse * 100)}%` : "Sach · khaana kha liya";
  const tone = p.excuse > 0.5 ? "#E5484D" : p.excuse > 0.2 ? "#F5B400" : "#30A46C";
  return (
    <g transform="translate(400 436)">
      <ellipse cx={0} cy={6} rx={78} ry={12} fill="#000" opacity={0.18} />
      <ellipse cx={0} cy={0} rx={74} ry={44} fill="url(#steel)" stroke="#7D838A" strokeWidth={1.2} />
      <ellipse cx={0} cy={0} rx={62} ry={35} fill="none" stroke="#FFFFFF" strokeWidth={1.4} opacity={0.6} />
      {/* Scale */}
      <path d="M-44 6 A44 30 0 0 1 -14 -23" stroke="#30A46C" strokeWidth={5} fill="none" strokeLinecap="round" />
      <path d="M-12 -24 A44 30 0 0 1 22 -20" stroke="#F5B400" strokeWidth={5} fill="none" strokeLinecap="round" />
      <path d="M25 -18 A44 30 0 0 1 44 6" stroke="#E5484D" strokeWidth={5} fill="none" strokeLinecap="round" />
      <line x1={0} y1={6} x2={Math.cos(a) * 40} y2={6 + Math.sin(a) * 27} stroke="#17120E" strokeWidth={2.6} strokeLinecap="round" />
      <circle cx={0} cy={6} r={4.5} fill={tone} stroke="#17120E" strokeWidth={1.2} />
      <text x={-52} y={22} fontSize={8} fill="#30A46C" fontWeight={600} fontFamily="inherit">
        SACH
      </text>
      <text x={26} y={22} fontSize={8} fill="#E5484D" fontWeight={600} fontFamily="inherit">
        BAHANA
      </text>
      <rect x={-70} y={34} width={140} height={20} rx={10} fill="#17120E" />
      <text x={0} y={48} fontSize={10.5} fill="#FFF" textAnchor="middle" fontFamily="inherit">
        {label}
      </text>
    </g>
  );
}

export function Scene({ t }: { t: number }) {
  const p = poseAt(t);
  return (
    <svg viewBox="0 0 800 520" className="block h-auto w-full" role="img" aria-label="Mummy in her kitchen calls her son in his hostel room. He says he ate, she scolds him, and he eats.">
      <defs>
        <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F4F6F8" />
          <stop offset="0.45" stopColor="#C9CED4" />
          <stop offset="0.7" stopColor="#EEF1F4" />
          <stop offset="1" stopColor="#A9AFB6" />
        </linearGradient>
        <radialGradient id="screen-glow">
          <stop offset="0" stopColor="#9FD0FF" stopOpacity={0.45} />
          <stop offset="1" stopColor="#9FD0FF" stopOpacity={0} />
        </radialGradient>
        <pattern id="dots-ink" width={6} height={6} patternUnits="userSpaceOnUse">
          <circle cx={3} cy={3} r={1.4} fill="#17120E" />
        </pattern>
        <pattern id="dots-paper" width={7} height={7} patternUnits="userSpaceOnUse">
          <circle cx={3.5} cy={3.5} r={1.2} fill="#FFF1DE" />
        </pattern>
        <pattern id="tiles" width={18} height={18} patternUnits="userSpaceOnUse">
          <rect width={18} height={18} fill="#F6E3C8" />
          <rect x={0.5} y={0.5} width={17} height={17} fill="none" stroke="#E6CDA8" />
          <circle cx={9} cy={9} r={2} fill="#FF8A2E" opacity={0.5} />
        </pattern>
        <filter id="grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} stitchTiles="stitch" />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.09 0" />
        </filter>
      </defs>
      <Kitchen p={p} />
      <Room p={p} />
      <rect x={392} y={0} width={16} height={520} fill="#FFF9F2" />
      <Cord p={p} />
      {p.happy > 0 &&
        [0, 1, 2, 3].map((i) => {
          const ph = ((p.t - 13.2) * 0.35 + i / 4) % 1;
          if (p.t < 13.2 + i * 0.5) return null;
          const hx = 262 + i * 22 + Math.sin(ph * 6 + i) * 8;
          const hy = 300 - ph * 130;
          const r = 6 + (i % 2) * 2;
          return (
            <path
              key={i}
              d={`M${hx} ${hy + r * 0.9} C${hx - r * 1.6} ${hy - r * 0.2} ${hx - r * 0.6} ${hy - r * 1.4} ${hx} ${hy - r * 0.4} C${hx + r * 0.6} ${hy - r * 1.4} ${hx + r * 1.6} ${hy - r * 0.2} ${hx} ${hy + r * 0.9} Z`}
              fill="#FF6600"
              opacity={Math.sin(ph * Math.PI) * p.happy}
            />
          );
        })}
      <CallPill p={p} />
      <ThaliMeter p={p} />
      <rect x={0} y={0} width={800} height={520} filter="url(#grain)" pointerEvents="none" />
    </svg>
  );
}
