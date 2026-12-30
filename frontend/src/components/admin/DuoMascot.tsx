import { useId } from 'react';
import { motion } from 'framer-motion';

export type MascotMood = 'fire' | 'happy' | 'idle' | 'sad';

interface DuoMascotProps {
  mood: MascotMood;
  hovered?: boolean;
  size?: number;
}

/**
 * Dimensional, Duolingo-inspired animated owl mascot with volumetric gradients,
 * layered plumage, glossy eyes, grounded shadow physics, and mood-driven expressions:
 *  - fire  : Hot streak / strong growth (volumetric flames, starry eyes, cheering beak, wing flap)
 *  - happy : Positive momentum (warm smiling eyes, soft blush, gentle squash-and-stretch bounce)
 *  - idle  : Quiet / waiting (curious glancing eyes, natural blink, soft breathing)
 *  - sad   : Slipping / negative growth (pleading watery eyes, downturned beak, rolling tear, droop)
 */
export default function DuoMascot({ mood, hovered = false, size = 48 }: DuoMascotProps) {
  const uid = useId().replace(/:/g, '');
  const isFire = mood === 'fire';
  const isHappy = mood === 'happy';
  const isSad = mood === 'sad';
  const isIdle = mood === 'idle';

  // Rich volumetric palette per mood
  const palette = isFire
    ? {
        bodyLight: '#7AE80A',
        bodyMid: '#58CC02',
        bodyDark: '#3A9100',
        bellyLight: '#B4F553',
        bellyDark: '#7AD914',
        maskLight: '#9AEF2E',
        maskDark: '#74CE0B',
        wingLight: '#52BE02',
        wingDark: '#358500',
        featherMark: '#43A300',
        brow: '#2F6F00',
      }
    : isHappy
    ? {
        bodyLight: '#76E20E',
        bodyMid: '#58CC02',
        bodyDark: '#3D9600',
        bellyLight: '#AEF050',
        bellyDark: '#7CD617',
        maskLight: '#95EA2A',
        maskDark: '#73CA0C',
        wingLight: '#4FB902',
        wingDark: '#368400',
        featherMark: '#45A300',
        brow: '#2F6F00',
      }
    : isIdle
    ? {
        bodyLight: '#8AD926',
        bodyMid: '#6BBF08',
        bodyDark: '#4D8F03',
        bellyLight: '#BCE872',
        bellyDark: '#8ECC34',
        maskLight: '#A8E252',
        maskDark: '#85C426',
        wingLight: '#63B208',
        wingDark: '#478204',
        featherMark: '#559B05',
        brow: '#3B6E04',
      }
    : {
        bodyLight: '#82B370',
        bodyMid: '#669955',
        bodyDark: '#49733C',
        bellyLight: '#B2D4A3',
        bellyDark: '#87B077',
        maskLight: '#9DC48D',
        maskDark: '#7CA66C',
        wingLight: '#5D8E4D',
        wingDark: '#416935',
        featherMark: '#4F7C40',
        brow: '#35562B',
      };

  // Organic squash-and-stretch body motion
  const bodyAnimate = hovered
    ? {
        y: [0, -6, 0.5, -2.5, 0],
        scaleX: [1, 0.94, 1.07, 0.98, 1],
        scaleY: [1, 1.08, 0.94, 1.03, 1],
        rotate: isSad ? [0, -3, 3, 0] : [0, -5, 5, -2, 0],
      }
    : isFire
    ? {
        y: [0, -4, 0],
        scaleX: [1, 0.96, 1.03, 1],
        scaleY: [1, 1.05, 0.97, 1],
        rotate: [0, -2, 2, 0],
      }
    : isHappy
    ? {
        y: [0, -2.2, 0],
        scaleX: [1, 0.985, 1.015, 1],
        scaleY: [1, 1.02, 0.985, 1],
        rotate: [0, 1.5, 0, -1.5, 0],
      }
    : isSad
    ? {
        y: [0, 1.4, 0],
        scaleY: [1, 0.975, 1],
        scaleX: [1, 1.02, 1],
        rotate: [-1.5, -3.2, -1.5],
      }
    : {
        y: [0, -1, 0],
        scaleY: [1, 1.015, 1],
        scaleX: [1, 0.99, 1],
        rotate: [0, 2, 0, -2, 0],
      };

  const bodyTransition = hovered
    ? { duration: 0.52, ease: 'easeInOut' as const }
    : isFire
    ? { duration: 1.05, repeat: Infinity, ease: 'easeInOut' as const }
    : isHappy
    ? { duration: 2.3, repeat: Infinity, ease: 'easeInOut' as const }
    : isSad
    ? { duration: 3.1, repeat: Infinity, ease: 'easeInOut' as const }
    : { duration: 3.4, repeat: Infinity, ease: 'easeInOut' as const };

  // Ground shadow reacts inversely to jump height for physical weight
  const shadowAnimate = hovered
    ? { scaleX: [1, 0.78, 1.06, 0.92, 1], opacity: [0.22, 0.12, 0.25, 0.18, 0.22] }
    : isFire
    ? { scaleX: [1, 0.84, 1], opacity: [0.22, 0.14, 0.22] }
    : isHappy
    ? { scaleX: [1, 0.92, 1], opacity: [0.2, 0.15, 0.2] }
    : isSad
    ? { scaleX: [1, 1.04, 1], opacity: [0.22, 0.26, 0.22] }
    : { scaleX: [1, 0.96, 1], opacity: [0.2, 0.17, 0.2] };

  return (
    <div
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
        className="overflow-visible"
      >
        <defs>
          {/* Volumetric owl body shading */}
          <radialGradient id={`${uid}-body`} cx="38%" cy="28%" r="72%" fx="35%" fy="24%">
            <stop offset="0%" stopColor={palette.bodyLight} />
            <stop offset="58%" stopColor={palette.bodyMid} />
            <stop offset="100%" stopColor={palette.bodyDark} />
          </radialGradient>

          {/* Soft belly shading */}
          <radialGradient id={`${uid}-belly`} cx="50%" cy="30%" r="70%">
            <stop offset="0%" stopColor={palette.bellyLight} />
            <stop offset="100%" stopColor={palette.bellyDark} />
          </radialGradient>

          {/* Orbital eye mask shading */}
          <linearGradient id={`${uid}-mask`} x1="32" y1="19" x2="32" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.maskLight} />
            <stop offset="100%" stopColor={palette.maskDark} />
          </linearGradient>

          {/* Wing gradients */}
          <linearGradient id={`${uid}-wingL`} x1="16" y1="31" x2="8" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.wingLight} />
            <stop offset="100%" stopColor={palette.wingDark} />
          </linearGradient>
          <linearGradient id={`${uid}-wingR`} x1="48" y1="31" x2="56" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.wingLight} />
            <stop offset="100%" stopColor={palette.wingDark} />
          </linearGradient>

          {/* Spherical eyeball shading */}
          <radialGradient id={`${uid}-sclera`} cx="45%" cy="38%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="78%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor="#DCE4EE" />
          </radialGradient>

          {/* Deep iris/pupil shading */}
          <radialGradient id={`${uid}-iris`} cx="40%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="55%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </radialGradient>

          {/* Sculpted 3D beak */}
          <linearGradient id={`${uid}-beakTop`} x1="32" y1="31" x2="32" y2="39" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isSad ? '#FACC15' : '#FFE047'} />
            <stop offset="55%" stopColor={isSad ? '#EAB308' : '#FFC400'} />
            <stop offset="100%" stopColor={isSad ? '#CA8A04' : '#F59E0B'} />
          </linearGradient>
          <linearGradient id={`${uid}-beakBottom`} x1="32" y1="35" x2="32" y2="41" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>

          {/* 3D feet */}
          <linearGradient id={`${uid}-foot`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFB020" />
            <stop offset="100%" stopColor="#E07300" />
          </linearGradient>

          {/* Soft blush radial */}
          <radialGradient id={`${uid}-blush`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FF6B81" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#FF6B81" stopOpacity="0" />
          </radialGradient>

          {/* Volumetric fire gradients */}
          <linearGradient id={`${uid}-fireOuter`} x1="32" y1="2" x2="32" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF4D00" stopOpacity="0.65" />
            <stop offset="55%" stopColor="#FF9600" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#FFC800" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id={`${uid}-fireInner`} x1="32" y1="8" x2="32" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE66D" stopOpacity="0.72" />
            <stop offset="65%" stopColor="#FFB703" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#FF9600" stopOpacity="0.05" />
          </linearGradient>

          {/* Translucent teardrop */}
          <linearGradient id={`${uid}-tear`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#BAE6FD" />
            <stop offset="60%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
        </defs>

        {/* Grounded contact shadow */}
        <motion.ellipse
          cx="32"
          cy="58.5"
          rx="15"
          ry="3.1"
          fill="#0F172A"
          animate={shadowAnimate}
          transition={bodyTransition}
          style={{ transformOrigin: '32px 58.5px', transformBox: 'view-box' }}
        />

        {/* Animated character group */}
        <motion.g
          animate={bodyAnimate}
          transition={bodyTransition}
          style={{ transformOrigin: '32px 54px', transformBox: 'view-box' }}
        >
          {/* Volumetric streak flame aura behind Duo */}
          {isFire && (
            <motion.g
              animate={{ scale: [0.95, 1.07, 0.97], opacity: [0.88, 1, 0.88] }}
              transition={{ duration: 0.75, repeat: Infinity, ease: 'easeInOut' }}
              style={{ transformOrigin: '32px 44px', transformBox: 'view-box' }}
            >
              <path
                d="M32 2.5C36.8 9.8 43.2 12.6 45.8 20.8C49.5 17.8 53.5 23.5 52 31C56.2 37.5 51.5 52.5 32 55C12.5 52.5 7.8 37.5 12 31C10.5 23.5 14.5 17.8 18.2 20.8C20.8 12.6 27.2 9.8 32 2.5Z"
                fill={`url(#${uid}-fireOuter)`}
              />
              <path
                d="M32 8.5C35.5 14.2 40.4 16.5 42.4 23C45.4 20.8 48.2 25.5 47 31.8C50.2 37.8 46.5 49.5 32 51.5C17.5 49.5 13.8 37.8 17 31.8C15.8 25.5 18.6 20.8 21.6 23C23.6 16.5 28.5 14.2 32 8.5Z"
                fill={`url(#${uid}-fireInner)`}
              />
            </motion.g>
          )}

          {/* Left Wing (pivots cleanly from shoulder joint) */}
          <motion.g
            animate={
              hovered || isFire
                ? { rotate: [0, -28, 6, -20, 0] }
                : isHappy
                ? { rotate: [0, -9, 0] }
                : isSad
                ? { rotate: [7, 11, 7] }
                : { rotate: [0, -3, 0] }
            }
            transition={{
              duration: hovered || isFire ? 0.52 : 2.3,
              repeat: hovered ? 0 : Infinity,
              ease: 'easeInOut',
            }}
            style={{ transformOrigin: '15.5px 34px', transformBox: 'view-box' }}
          >
            <path
              d="M15.5 31.5C8.5 33.2 6.8 42 11.8 46.2C14.5 48.4 18 45.8 18.2 40.8C18.4 36.2 17.6 31.8 15.5 31.5Z"
              fill={`url(#${uid}-wingL)`}
            />
            <path
              d="M12.5 35C10.3 37.2 9.8 41.2 11.6 43.6"
              stroke={palette.bodyLight}
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.45"
            />
          </motion.g>

          {/* Right Wing (pivots cleanly from shoulder joint) */}
          <motion.g
            animate={
              hovered || isFire
                ? { rotate: [0, 28, -6, 20, 0] }
                : isHappy
                ? { rotate: [0, 9, 0] }
                : isSad
                ? { rotate: [-7, -11, -7] }
                : { rotate: [0, 3, 0] }
            }
            transition={{
              duration: hovered || isFire ? 0.52 : 2.3,
              repeat: hovered ? 0 : Infinity,
              ease: 'easeInOut',
            }}
            style={{ transformOrigin: '48.5px 34px', transformBox: 'view-box' }}
          >
            <path
              d="M48.5 31.5C55.5 33.2 57.2 42 52.2 46.2C49.5 48.4 46 45.8 45.8 40.8C45.6 36.2 46.4 31.8 48.5 31.5Z"
              fill={`url(#${uid}-wingR)`}
            />
            <path
              d="M51.5 35C53.7 37.2 54.2 41.2 52.4 43.6"
              stroke={palette.bodyLight}
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.35"
            />
          </motion.g>

          {/* 3D Sculpted Owl Feet */}
          <g>
            {/* Left foot */}
            <path
              d="M19.8 54.2C19.8 52.5 21.8 51.6 24.2 51.6C26.6 51.6 28.6 52.5 28.6 54.2C28.6 55.5 27.1 56.2 25.8 55.8C25.1 56.5 23.3 56.5 22.6 55.8C21.3 56.2 19.8 55.5 19.8 54.2Z"
              fill={`url(#${uid}-foot)`}
            />
            {/* Right foot */}
            <path
              d="M35.4 54.2C35.4 52.5 37.4 51.6 39.8 51.6C42.2 51.6 44.2 52.5 44.2 54.2C44.2 55.5 42.7 56.2 41.4 55.8C40.7 56.5 38.9 56.5 38.2 55.8C36.9 56.2 35.4 55.5 35.4 54.2Z"
              fill={`url(#${uid}-foot)`}
            />
          </g>

          {/* Authentic Plump Owl Silhouette with Soft Rounded Head Feather Tufts */}
          <path
            d="M32 13.5
               C29.5 11.2 26.8 11.5 25.5 13.6
               C22.4 11.6 18.8 12.6 17.8 15.8
               C15.1 19.2 13.5 24.5 13.5 31.2
               C13.5 43.8 19.5 53.8 32 53.8
               C44.5 53.8 50.5 43.8 50.5 31.2
               C50.5 24.5 48.9 19.2 46.2 15.8
               C45.2 12.6 41.6 11.6 38.5 13.6
               C37.2 11.5 34.5 11.2 32 13.5Z"
            fill={`url(#${uid}-body)`}
          />

          {/* Soft crown specular highlight for 3D roundness */}
          <ellipse cx="28" cy="17.5" rx="7.5" ry="2.6" fill="#FFFFFF" opacity="0.16" />

          {/* Plump Belly Patch with Soft Scalloped Chest Feathers */}
          <ellipse cx="32" cy="44.2" rx="12.5" ry="8.4" fill={`url(#${uid}-belly)`} />
          <path
            d="M23.5 42.2C25 44.1 27.2 44.1 28.7 42.2M35.3 42.2C36.8 44.1 39 44.1 40.5 42.2M29.2 46.2C30.8 48.1 33.2 48.1 34.8 46.2"
            stroke={palette.featherMark}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.45"
          />

          {/* Sculpted Figure-8 Orbital Eye Mask */}
          <path
            d="M23.5 19.4C18.5 19.4 15.1 23.2 15.1 28C15.1 32.8 18.8 36.4 23.8 36.4C27.2 36.4 30.2 34.5 32 32.2C33.8 34.5 36.8 36.4 40.2 36.4C45.2 36.4 48.9 32.8 48.9 28C48.9 23.2 45.5 19.4 40.5 19.4C36.8 19.4 33.8 21.5 32 24C30.2 21.5 27.2 19.4 23.5 19.4Z"
            fill={`url(#${uid}-mask)`}
          />
          {/* Subtle inner rim shadow under brow ridge */}
          <path
            d="M17 24.5C18.6 21.2 22.8 20 26.2 21.2M47 24.5C45.4 21.2 41.2 20 37.8 21.2"
            stroke={palette.bodyDark}
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.22"
          />

          {/* Eyes */}
          {isFire || (isHappy && hovered) ? (
            /* Ecstatic wide glossy eyes with golden starlight catchlights */
            <g>
              <circle cx="24" cy="27.8" r="6.6" fill={`url(#${uid}-sclera)`} stroke={palette.bodyDark} strokeOpacity="0.18" strokeWidth="0.7" />
              <circle cx="40" cy="27.8" r="6.6" fill={`url(#${uid}-sclera)`} stroke={palette.bodyDark} strokeOpacity="0.18" strokeWidth="0.7" />
              <circle cx="24.5" cy="27.6" r="3.9" fill={`url(#${uid}-iris)`} />
              <circle cx="40.5" cy="27.6" r="3.9" fill={`url(#${uid}-iris)`} />
              {/* Dual glossy catchlights + warm flame bounce */}
              <circle cx="26.1" cy="25.8" r="1.65" fill="#FFFFFF" />
              <circle cx="42.1" cy="25.8" r="1.65" fill="#FFFFFF" />
              <circle cx="22.8" cy="29.5" r="0.95" fill="#FFE066" />
              <circle cx="38.8" cy="29.5" r="0.95" fill="#FFE066" />
              {/* Excited raised brows */}
              <path d="M18.2 21C20.5 19.3 24 19.3 26.5 20.6" stroke={palette.brow} strokeWidth="1.6" strokeLinecap="round" opacity="0.6" />
              <path d="M45.8 21C43.5 19.3 40 19.3 37.5 20.6" stroke={palette.brow} strokeWidth="1.6" strokeLinecap="round" opacity="0.6" />
            </g>
          ) : isHappy ? (
            /* Warm smiling eyes: glossy eyes gently cradled by raised smiling lower cheeks + blink */
            <motion.g
              animate={{ scaleY: [1, 1, 0.12, 1, 1] }}
              transition={{ duration: 4.2, repeat: Infinity, times: [0, 0.89, 0.93, 0.97, 1] }}
              style={{ transformOrigin: '32px 28px', transformBox: 'view-box' }}
            >
              <circle cx="24" cy="27.8" r="6.3" fill={`url(#${uid}-sclera)`} stroke={palette.bodyDark} strokeOpacity="0.16" strokeWidth="0.65" />
              <circle cx="40" cy="27.8" r="6.3" fill={`url(#${uid}-sclera)`} stroke={palette.bodyDark} strokeOpacity="0.16" strokeWidth="0.65" />
              <circle cx="24.6" cy="27.4" r="3.45" fill={`url(#${uid}-iris)`} />
              <circle cx="40.6" cy="27.4" r="3.45" fill={`url(#${uid}-iris)`} />
              <circle cx="25.9" cy="25.9" r="1.35" fill="#FFFFFF" />
              <circle cx="41.9" cy="25.9" r="1.35" fill="#FFFFFF" />
              <circle cx="23.2" cy="28.9" r="0.6" fill="#FFFFFF" opacity="0.7" />
              <circle cx="39.2" cy="28.9" r="0.6" fill="#FFFFFF" opacity="0.7" />
              {/* Smiling lower cheek lids lifting upward */}
              <path
                d="M17.4 31.8C19.6 29.8 28.4 29.8 30.6 31.8C29.4 34.4 26.8 35.4 24 35.4C21.2 35.4 18.6 34.4 17.4 31.8Z"
                fill={`url(#${uid}-mask)`}
              />
              <path
                d="M33.4 31.8C35.6 29.8 44.4 29.8 46.6 31.8C45.4 34.4 42.8 35.4 40 35.4C37.2 35.4 34.6 34.4 33.4 31.8Z"
                fill={`url(#${uid}-mask)`}
              />
              <path d="M18.6 31.6C20.8 30 27.2 30 29.4 31.6" stroke={palette.bodyDark} strokeWidth="1.15" strokeLinecap="round" opacity="0.45" />
              <path d="M34.6 31.6C36.8 30 43.2 30 45.4 31.6" stroke={palette.bodyDark} strokeWidth="1.15" strokeLinecap="round" opacity="0.45" />
            </motion.g>
          ) : isSad ? (
            /* Pleading watery eyes + tilted worried brows */
            <g>
              <circle cx="24" cy="28.5" r="6.2" fill={`url(#${uid}-sclera)`} stroke={palette.bodyDark} strokeOpacity="0.2" strokeWidth="0.7" />
              <circle cx="40" cy="28.5" r="6.2" fill={`url(#${uid}-sclera)`} stroke={palette.bodyDark} strokeOpacity="0.2" strokeWidth="0.7" />
              <circle cx="24.4" cy="29.4" r="3.45" fill={`url(#${uid}-iris)`} />
              <circle cx="39.6" cy="29.4" r="3.45" fill={`url(#${uid}-iris)`} />
              {/* Watery glossy reflections */}
              <circle cx="25.6" cy="27.8" r="1.45" fill="#FFFFFF" />
              <circle cx="40.8" cy="27.8" r="1.45" fill="#FFFFFF" />
              <circle cx="23.1" cy="31" r="0.85" fill="#BAE6FD" opacity="0.9" />
              <circle cx="38.3" cy="31" r="0.85" fill="#BAE6FD" opacity="0.9" />
              {/* Moisture shimmer along lower eyelids */}
              <path d="M19.5 32.8C21.5 34.2 26.5 34.2 28.5 32.8" stroke="#7DD3FC" strokeWidth="1.2" strokeLinecap="round" opacity="0.75" />
              <path d="M35.5 32.8C37.5 34.2 42.5 34.2 44.5 32.8" stroke="#7DD3FC" strokeWidth="1.2" strokeLinecap="round" opacity="0.75" />
              {/* Worried angled eyebrows */}
              <path d="M17.5 23.2L26.5 20.2" stroke={palette.brow} strokeWidth="2.1" strokeLinecap="round" />
              <path d="M46.5 23.2L37.5 20.2" stroke={palette.brow} strokeWidth="2.1" strokeLinecap="round" />
            </g>
          ) : (
            /* Idle curious eyes with natural blink + subtle side glance */
            <motion.g
              animate={{ scaleY: [1, 1, 0.1, 1, 1] }}
              transition={{ duration: 3.8, repeat: Infinity, times: [0, 0.87, 0.92, 0.97, 1] }}
              style={{ transformOrigin: '32px 28px', transformBox: 'view-box' }}
            >
              <circle cx="24" cy="28" r="6.2" fill={`url(#${uid}-sclera)`} stroke={palette.bodyDark} strokeOpacity="0.16" strokeWidth="0.65" />
              <circle cx="40" cy="28" r="6.2" fill={`url(#${uid}-sclera)`} stroke={palette.bodyDark} strokeOpacity="0.16" strokeWidth="0.65" />
              <motion.g
                animate={{ x: [0, 1.1, 1.1, -0.8, -0.8, 0] }}
                transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
              >
                <circle cx="24.4" cy="28" r="3.2" fill={`url(#${uid}-iris)`} />
                <circle cx="40.4" cy="28" r="3.2" fill={`url(#${uid}-iris)`} />
                <circle cx="25.6" cy="26.6" r="1.25" fill="#FFFFFF" />
                <circle cx="41.6" cy="26.6" r="1.25" fill="#FFFFFF" />
                <circle cx="23.2" cy="29.3" r="0.55" fill="#FFFFFF" opacity="0.65" />
                <circle cx="39.2" cy="29.3" r="0.55" fill="#FFFFFF" opacity="0.65" />
              </motion.g>
            </motion.g>
          )}

          {/* Soft Volumetric Blush on Happy / Fire */}
          {(isFire || isHappy) && (
            <g>
              <ellipse cx="18" cy="34.4" rx="3.4" ry="2" fill={`url(#${uid}-blush)`} />
              <ellipse cx="46" cy="34.4" rx="3.4" ry="2" fill={`url(#${uid}-blush)`} />
            </g>
          )}

          {/* Sculpted 3D Beak */}
          {isFire || hovered ? (
            /* Open cheering beak with inner mouth depth + tongue */
            <g>
              {/* Open lower jaw cavity */}
              <path
                d="M28.2 33.8C29.4 38.6 34.6 38.6 35.8 33.8Z"
                fill="#991B1B"
              />
              {/* Little coral tongue */}
              <ellipse cx="32" cy="36.6" rx="2" ry="1.15" fill="#FB7185" />
              {/* Lower beak rim */}
              <path
                d="M28.2 34.2C29.6 39.2 34.4 39.2 35.8 34.2C34.4 37.4 29.6 37.4 28.2 34.2Z"
                fill={`url(#${uid}-beakBottom)`}
              />
              {/* Upper curved beak */}
              <path
                d="M27.6 33.2C30.2 30.8 33.8 30.8 36.4 33.2C34.6 35.6 33.1 36.2 32 36.2C30.9 36.2 29.4 35.6 27.6 33.2Z"
                fill={`url(#${uid}-beakTop)`}
              />
              {/* Specular highlight on upper beak */}
              <ellipse cx="31.3" cy="32.6" rx="1.7" ry="0.6" fill="#FFFFFF" opacity="0.55" />
            </g>
          ) : isSad ? (
            /* Softly downturned worried beak */
            <g>
              <path
                d="M28.8 35.8C30.8 34 33.2 34 35.2 35.8C34 37.9 33 38.5 32 38.5C31 38.5 30 37.9 28.8 35.8Z"
                fill={`url(#${uid}-beakTop)`}
              />
              {/* Slight downturned frown crease */}
              <path
                d="M29.4 36.6C31 35.7 33 35.7 34.6 36.6"
                stroke="#A16207"
                strokeWidth="0.95"
                strokeLinecap="round"
                opacity="0.7"
              />
            </g>
          ) : (
            /* Classic sculpted closed Duo beak */
            <g>
              {/* Subtle underside shadow */}
              <path
                d="M28.5 34C30.4 37.4 33.6 37.4 35.5 34L32 38.6L28.5 34Z"
                fill={`url(#${uid}-beakBottom)`}
              />
              {/* Upper beak */}
              <path
                d="M27.8 33.3C30.3 31.1 33.7 31.1 36.2 33.3C34.4 35.8 33 36.8 32 36.8C31 36.8 29.6 35.8 27.8 33.3Z"
                fill={`url(#${uid}-beakTop)`}
              />
              <ellipse cx="31.2" cy="32.7" rx="1.6" ry="0.55" fill="#FFFFFF" opacity="0.55" />
            </g>
          )}

          {/* Glossy rolling tear when streak is slipping */}
          {isSad && (
            <motion.g
              animate={{ y: [0, 5.5, 0], opacity: [0.95, 0.25, 0.95] }}
              transition={{ duration: 1.85, repeat: Infinity, ease: 'easeIn' }}
            >
              <path
                d="M45.8 30.2C45.8 30.2 48.2 33.2 48.2 34.8C48.2 36.1 47.1 37.1 45.8 37.1C44.5 37.1 43.4 36.1 43.4 34.8C43.4 33.2 45.8 30.2 45.8 30.2Z"
                fill={`url(#${uid}-tear)`}
              />
              <ellipse cx="45" cy="34.2" rx="0.65" ry="1.1" fill="#FFFFFF" opacity="0.8" />
            </motion.g>
          )}

          {/* Floating ember sparkles on hot streak */}
          {isFire && (
            <motion.g
              animate={{ y: [0, -3.5, 0], opacity: [0.55, 1, 0.55] }}
              transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
            >
              <path d="M10.5 13L11.7 15.8L14.5 17L11.7 18.2L10.5 21L9.3 18.2L6.5 17L9.3 15.8Z" fill="#FFD43B" />
              <path d="M54 11.5L54.9 13.6L57 14.5L54.9 15.4L54 17.5L53.1 15.4L51 14.5L53.1 13.6Z" fill="#FF9600" />
              <circle cx="52" cy="24" r="1.2" fill="#FFE066" opacity="0.85" />
            </motion.g>
          )}
        </motion.g>
      </svg>
    </div>
  );
}
