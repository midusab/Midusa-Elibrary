import { motion } from 'framer-motion';

export type MascotMood = 'fire' | 'happy' | 'idle' | 'sad';

interface DuoMascotProps {
  mood: MascotMood;
  hovered?: boolean;
  size?: number;
}

/**
 * Duolingo-inspired animated cartoon owl whose expression, posture, wings,
 * and effects react dynamically to each KPI card's streak / growth state:
 *  - fire  : Hot streak / strong positive growth (flames, starry eyes, cheering bounce)
 *  - happy : Positive momentum (cheerful smile, gentle bounce, wing wave)
 *  - idle  : Flat / waiting for activity (curious blink, soft head tilt)
 *  - sad   : Negative growth / streak slipping (worried brows, tear drop, drooping)
 */
export default function DuoMascot({ mood, hovered = false, size = 46 }: DuoMascotProps) {
  const isFire = mood === 'fire';
  const isHappy = mood === 'happy';
  const isSad = mood === 'sad';
  const isIdle = mood === 'idle';

  // Body color shifts subtly by streak state (classic Duolingo green on active/fire, muted on idle/sad)
  const bodyColor = isFire
    ? '#58CC02'
    : isHappy
    ? '#58CC02'
    : isIdle
    ? '#7AC70C'
    : '#6B9E5B';

  const bellyColor = isFire
    ? '#89E219'
    : isHappy
    ? '#89E219'
    : isIdle
    ? '#A5DE4D'
    : '#94BD84';

  const wingColor = isFire
    ? '#46A302'
    : isHappy
    ? '#46A302'
    : isIdle
    ? '#61A609'
    : '#538044';

  const bodyAnimate = hovered
    ? { y: [0, -6, 0], rotate: isSad ? [0, -4, 4, 0] : [0, -6, 6, 0], scale: [1, 1.1, 1.04] }
    : isFire
    ? { y: [0, -4, 0], scale: [1, 1.04, 1], rotate: [0, -2, 2, 0] }
    : isHappy
    ? { y: [0, -2.5, 0], rotate: [0, 1.5, 0, -1.5, 0] }
    : isSad
    ? { y: [0, 1.5, 0], rotate: [-2, -4, -2] }
    : { y: [0, -1.2, 0], rotate: [0, 2.5, 0, -2.5, 0] };

  const bodyTransition = hovered
    ? { duration: 0.45, ease: 'easeInOut' as const }
    : isFire
    ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' as const }
    : isHappy
    ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' as const }
    : isSad
    ? { duration: 2.8, repeat: Infinity, ease: 'easeInOut' as const }
    : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' as const };

  return (
    <motion.div
      animate={bodyAnimate}
      transition={bodyTransition}
      style={{ width: size, height: size }}
      className="relative flex items-center justify-center select-none pointer-events-none"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible drop-shadow-[0_2px_4px_rgba(15,23,42,0.12)]"
      >
        {/* Streak Fire Aura behind the owl when on a hot streak */}
        {isFire && (
          <motion.g
            animate={{ scale: [0.95, 1.08, 0.96], opacity: [0.85, 1, 0.85] }}
            transition={{ duration: 0.8, repeat: Infinity, ease: 'easeInOut' }}
            style={{ originX: '32px', originY: '36px' }}
          >
            <path
              d="M32 3C36 10 43 13 45 21C49 18 52 24 51 31C55 37 51 51 32 54C13 51 9 37 13 31C12 24 15 18 19 21C21 13 28 10 32 3Z"
              fill="#FF9600"
              opacity="0.32"
            />
            <path
              d="M32 8C35 14 40 16 42 23C45 21 47 26 46 32C49 38 46 49 32 51C18 49 15 38 18 32C17 26 19 21 22 23C24 16 29 14 32 8Z"
              fill="#FFC800"
              opacity="0.4"
            />
          </motion.g>
        )}

        {/* Left Wing */}
        <motion.path
          d="M14 32C7 34 6 43 13 46C15 47 17 44 17 40C17 36 16 32 14 32Z"
          fill={wingColor}
          animate={
            hovered || isFire
              ? { rotate: [0, -28, 8, -22, 0] }
              : isHappy
              ? { rotate: [0, -8, 0] }
              : isSad
              ? { rotate: [6, 10, 6] }
              : { rotate: [0, -3, 0] }
          }
          transition={{
            duration: hovered || isFire ? 0.55 : 2.2,
            repeat: hovered ? 0 : Infinity,
            ease: 'easeInOut',
          }}
          style={{ originX: '16px', originY: '36px' }}
        />

        {/* Right Wing */}
        <motion.path
          d="M50 32C57 34 58 43 51 46C49 47 47 44 47 40C47 36 48 32 50 32Z"
          fill={wingColor}
          animate={
            hovered || isFire
              ? { rotate: [0, 28, -8, 22, 0] }
              : isHappy
              ? { rotate: [0, 8, 0] }
              : isSad
              ? { rotate: [-6, -10, -6] }
              : { rotate: [0, 3, 0] }
          }
          transition={{
            duration: hovered || isFire ? 0.55 : 2.2,
            repeat: hovered ? 0 : Infinity,
            ease: 'easeInOut',
          }}
          style={{ originX: '48px', originY: '36px' }}
        />

        {/* Feet */}
        <ellipse cx="24" cy="54" rx="4.5" ry="2.6" fill="#FF9600" />
        <ellipse cx="40" cy="54" rx="4.5" ry="2.6" fill="#FF9600" />

        {/* Ear Tufts */}
        <path d="M18 22L15 11L25 16Z" fill={bodyColor} />
        <path d="M46 22L49 11L39 16Z" fill={bodyColor} />

        {/* Main Rounded Owl Body */}
        <rect x="13" y="14" width="38" height="40" rx="19" fill={bodyColor} />

        {/* Lighter Belly Patch */}
        <ellipse cx="32" cy="43" rx="12" ry="9" fill={bellyColor} />
        {/* Cute feather scallops on belly */}
        <path
          d="M25 42C26.5 44 28.5 44 30 42M34 42C35.5 44 37.5 44 39 42"
          stroke={bodyColor}
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.55"
        />

        {/* Eye Mask */}
        <circle cx="24" cy="28" r="8.2" fill={bellyColor} />
        <circle cx="40" cy="28" r="8.2" fill={bellyColor} />

        {/* Eyes */}
        {isHappy && !hovered ? (
          /* Cheerful smiling eyes with periodic blink */
          <motion.g
            animate={{ scaleY: [1, 1, 0.15, 1, 1] }}
            transition={{ duration: 4, repeat: Infinity, times: [0, 0.88, 0.92, 0.96, 1] }}
            style={{ originY: '28px' }}
          >
            <circle cx="24" cy="28" r="6.3" fill="#FFFFFF" />
            <circle cx="40" cy="28" r="6.3" fill="#FFFFFF" />
            <circle cx="24.8" cy="27.5" r="3.4" fill="#1F2937" />
            <circle cx="40.8" cy="27.5" r="3.4" fill="#1F2937" />
            <circle cx="26.1" cy="26.1" r="1.2" fill="#FFFFFF" />
            <circle cx="42.1" cy="26.1" r="1.2" fill="#FFFFFF" />
          </motion.g>
        ) : isFire || (isHappy && hovered) ? (
          /* Ecstatic wide bright eyes with sparkle */
          <g>
            <circle cx="24" cy="28" r="6.6" fill="#FFFFFF" />
            <circle cx="40" cy="28" r="6.6" fill="#FFFFFF" />
            <circle cx="24.5" cy="27.5" r="3.8" fill="#1F2937" />
            <circle cx="40.5" cy="27.5" r="3.8" fill="#1F2937" />
            <circle cx="26" cy="25.8" r="1.6" fill="#FFFFFF" />
            <circle cx="42" cy="25.8" r="1.6" fill="#FFFFFF" />
            <circle cx="22.8" cy="29.3" r="0.9" fill="#FFC800" />
            <circle cx="38.8" cy="29.3" r="0.9" fill="#FFC800" />
          </g>
        ) : isSad ? (
          /* Worried pleading eyes + tilted brows */
          <g>
            <circle cx="24" cy="28.5" r="6.2" fill="#FFFFFF" />
            <circle cx="40" cy="28.5" r="6.2" fill="#FFFFFF" />
            <circle cx="24.5" cy="29.5" r="3.3" fill="#1F2937" />
            <circle cx="39.5" cy="29.5" r="3.3" fill="#1F2937" />
            <circle cx="25.7" cy="28.2" r="1.3" fill="#FFFFFF" />
            <circle cx="40.7" cy="28.2" r="1.3" fill="#FFFFFF" />
            {/* Worried eyebrows */}
            <path d="M18 22.5L26 20" stroke="#365314" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M46 22.5L38 20" stroke="#365314" strokeWidth="2.1" strokeLinecap="round" />
          </g>
        ) : (
          /* Idle curious eyes with natural blink */
          <motion.g
            animate={{ scaleY: [1, 1, 0.1, 1, 1] }}
            transition={{ duration: 3.6, repeat: Infinity, times: [0, 0.86, 0.91, 0.96, 1] }}
            style={{ originY: '28px' }}
          >
            <circle cx="24" cy="28" r="6.2" fill="#FFFFFF" />
            <circle cx="40" cy="28" r="6.2" fill="#FFFFFF" />
            <circle cx="25" cy="28" r="3.1" fill="#1F2937" />
            <circle cx="41" cy="28" r="3.1" fill="#1F2937" />
            <circle cx="26.2" cy="26.8" r="1.1" fill="#FFFFFF" />
            <circle cx="42.2" cy="26.8" r="1.1" fill="#FFFFFF" />
          </motion.g>
        )}

        {/* Beak */}
        {isFire || hovered ? (
          /* Open cheering beak */
          <g>
            <path d="M28.5 33.5C30.5 31.8 33.5 31.8 35.5 33.5L32 38.8L28.5 33.5Z" fill="#FFC800" />
            <path d="M30 34.4L32 37.5L34 34.4Z" fill="#FF6B6B" />
          </g>
        ) : isSad ? (
          /* Small downturned worried beak */
          <path d="M29 35.5C31 33.8 33 33.8 35 35.5L32 38.2L29 35.5Z" fill="#EAB308" />
        ) : (
          /* Standard happy beak */
          <path d="M28.5 33.5C30.8 32 33.2 32 35.5 33.5L32 38L28.5 33.5Z" fill="#FFC800" />
        )}

        {/* Rosy cheeks on happy / fire */}
        {(isFire || isHappy) && (
          <g opacity="0.45">
            <ellipse cx="18.5" cy="34.5" rx="2.3" ry="1.3" fill="#FF6B6B" />
            <ellipse cx="45.5" cy="34.5" rx="2.3" ry="1.3" fill="#FF6B6B" />
          </g>
        )}

        {/* Animated Tear / Sweat Drop when streak is slipping */}
        {isSad && (
          <motion.path
            d="M47 26C47 26 49.5 29.3 49.5 31C49.5 32.4 48.4 33.5 47 33.5C45.6 33.5 44.5 32.4 44.5 31C44.5 29.3 47 26 47 26Z"
            fill="#38BDF8"
            animate={{ y: [0, 4, 0], opacity: [0.95, 0.3, 0.95] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeIn' }}
          />
        )}

        {/* Tiny floating sparkles on hot streak */}
        {isFire && (
          <motion.g
            animate={{ y: [0, -3, 0], opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path d="M11 14L12.2 16.8L15 18L12.2 19.2L11 22L9.8 19.2L7 18L9.8 16.8Z" fill="#FFC800" />
            <path d="M54 12L54.9 14.1L57 15L54.9 15.9L54 18L53.1 15.9L51 15L53.1 14.1Z" fill="#FF9600" />
          </motion.g>
        )}
      </svg>
    </motion.div>
  );
}
