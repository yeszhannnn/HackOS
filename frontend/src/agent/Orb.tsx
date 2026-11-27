import { cn } from '@/lib/utils'

/** Animated gradient "orb" avatar for Qala AI (pure CSS, no WebGL). Spins faster and pulses while thinking. */
export default function Orb({ size = 40, thinking = false, className }: { size?: number; thinking?: boolean; className?: string }) {
  return (
    <span
      className={cn('qala-orb relative inline-block shrink-0 rounded-full', thinking && 'is-thinking', className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {thinking && <span className="qala-orb-ring absolute inset-0 rounded-full" />}
      <span className="qala-orb-core absolute inset-0 overflow-hidden rounded-full">
        <span className="qala-orb-blob qala-orb-a" />
        <span className="qala-orb-blob qala-orb-b" />
        <span className="qala-orb-blob qala-orb-c" />
      </span>
      <span className="qala-orb-gloss absolute inset-0 rounded-full" />
      <style>{ORB_CSS}</style>
    </span>
  )
}

const ORB_CSS = `
.qala-orb { filter: drop-shadow(0 0 10px rgb(155 140 255 / .35)); }
.qala-orb-core { background: radial-gradient(circle at 30% 30%, #12212a, #060d12 70%); }
.qala-orb-blob { position:absolute; width:90%; height:90%; border-radius:50%; filter: blur(6px); mix-blend-mode: screen; opacity:.9;
  animation: qala-orb-spin 7s linear infinite; transform-origin: 50% 50%; }
.qala-orb-a { left:-20%; top:-10%; background: radial-gradient(circle, #5cf2c2 0%, transparent 65%); }
.qala-orb-b { right:-25%; top:5%; background: radial-gradient(circle, #3cc8f0 0%, transparent 65%); animation-duration: 9s; animation-direction: reverse; }
.qala-orb-c { left:5%; bottom:-30%; background: radial-gradient(circle, #9b8cff 0%, transparent 65%); animation-duration: 11s; }
.qala-orb.is-thinking .qala-orb-blob { animation-duration: 1.8s; }
.qala-orb.is-thinking .qala-orb-b { animation-duration: 2.4s; }
.qala-orb.is-thinking .qala-orb-c { animation-duration: 3s; }
.qala-orb.is-thinking { animation: qala-orb-breathe 1.6s ease-in-out infinite; }
.qala-orb-gloss { background: radial-gradient(circle at 32% 26%, rgb(255 255 255 / .55), transparent 28%);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / .14), inset 0 -6px 12px rgb(0 0 0 / .35); }
.qala-orb-ring { box-shadow: 0 0 0 2px rgb(155 140 255 / .55); animation: pulse-ring 2.2s cubic-bezier(.16,1,.3,1) infinite; }
@keyframes qala-orb-spin { from { transform: rotate(0deg) translateX(8%) rotate(0deg); } to { transform: rotate(360deg) translateX(8%) rotate(-360deg); } }
@keyframes qala-orb-breathe { 0%,100% { transform: scale(1); } 50% { transform: scale(1.06); } }
`
