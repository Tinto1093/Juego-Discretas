import type { CharacterMoodId, CharacterMoodState } from '../simulation/characterMood';

const GRID_W = 32;
const GRID_H = 36;

interface BackdropPalette {
  bg: string;
  band: string;
  border: string;
}

const BACKDROP_PALETTES: Record<CharacterMoodId, BackdropPalette> = {
  normal: { bg: '#1E293B', band: '#283548', border: '#475569' },
  tired: { bg: '#171923', band: '#232736', border: '#3F4459' },
  rich: { bg: '#062E24', band: '#0B4637', border: '#F59E0B' },
  poor: { bg: '#231F1E', band: '#322C2A', border: '#57534E' },
  sad: { bg: '#162235', band: '#1F314D', border: '#3B587E' },
  happy: { bg: '#3B2608', band: '#54370D', border: '#FACC15' },
};

export function renderCharacterPortrait(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mood: CharacterMoodState,
): void {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const palette = BACKDROP_PALETTES[mood.primaryMood] ?? BACKDROP_PALETTES.normal;

  ctx.save();
  try {
    ctx.imageSmoothingEnabled = false;

    // Fill outer canvas with backdrop
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, safeW, safeH);

    const scale = Math.min(safeW / GRID_W, safeH / GRID_H);
    const offsetX = (safeW - GRID_W * scale) / 2;
    const offsetY = (safeH - GRID_H * scale) / 2;

    const px = (gx: number, gy: number, gw: number, gh: number, color: string): void => {
      const x0 = Math.floor(offsetX + gx * scale);
      const y0 = Math.floor(offsetY + gy * scale);
      const x1 = Math.ceil(offsetX + (gx + gw) * scale);
      const y1 = Math.ceil(offsetY + (gy + gh) * scale);
      ctx.fillStyle = color;
      ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    };

    // 1. Backdrop bands & crisp pixel frame
    px(1, 1, 30, 34, palette.bg);
    px(2, 4, 28, 4, palette.band);
    px(2, 13, 28, 3, palette.band);
    px(2, 24, 28, 10, palette.band);

    // Subtle rain streaks when sad
    if (mood.isSad) {
      px(5, 3, 1, 4, '#2E4A6F');
      px(26, 5, 1, 5, '#2E4A6F');
      px(3, 16, 1, 4, '#2E4A6F');
      px(28, 18, 1, 4, '#2E4A6F');
    }

    // Sparkles for rich / happy
    if (mood.isRich) {
      // Gold & emerald pixel sparkles
      px(4, 5, 1, 3, '#FACC15');
      px(3, 6, 3, 1, '#FACC15');
      px(27, 7, 1, 3, '#10B981');
      px(26, 8, 3, 1, '#10B981');
      px(26, 20, 1, 3, '#FACC15');
      px(25, 21, 3, 1, '#FACC15');
    } else if (mood.isHappy) {
      px(4, 6, 1, 3, '#FDE047');
      px(3, 7, 3, 1, '#FDE047');
      px(27, 6, 1, 3, '#FDE047');
      px(26, 7, 3, 1, '#FDE047');
    }

    // 2. Shoulders & Teal Jacket (matching char_player: #0F766E, #14B8A6, #F59E0B)
    const shoulderY = mood.isSad ? 26 : mood.isHappy ? 23 : 24;
    const jacketBody = '#0F766E';
    const jacketDark = '#115E59';
    const jacketTrim = '#14B8A6';
    const armShade = '#0D9488';

    // Outer shoulders
    px(6, shoulderY + 1, 20, 36 - (shoulderY + 1), jacketBody);
    px(4, shoulderY + 3, 2, 36 - (shoulderY + 3), armShade);
    px(26, shoulderY + 3, 2, 36 - (shoulderY + 3), armShade);
    // Raised inner collar shoulders
    px(8, shoulderY, 16, 2, jacketBody);

    // Center zipper & placket
    px(14, shoulderY + 1, 4, 36 - (shoulderY + 1), jacketTrim);
    px(15, shoulderY + 2, 2, 36 - (shoulderY + 2), '#0D9488');
    px(15, shoulderY + 3, 2, 1, '#E2E8F0');

    // Collar shading
    px(11, shoulderY, 10, 2, jacketDark);

    // Amber backpack strap (left chest, matching char_player)
    px(9, shoulderY, 2, 36 - shoulderY, '#F59E0B');
    px(10, shoulderY + 2, 1, 36 - (shoulderY + 2), '#D97706');

    // Poor: torn collar & stitched brown patch
    if (mood.isPoor) {
      px(10, shoulderY, 3, 2, '#57534E');
      px(19, shoulderY + 1, 3, 2, '#57534E');
      px(20, shoulderY + 5, 4, 4, '#92400E');
      px(21, shoulderY + 6, 2, 2, '#B45309');
      px(19, shoulderY + 6, 1, 1, '#E7E5E4');
      px(24, shoulderY + 7, 1, 1, '#E7E5E4');
    }

    // Rich: gold trim on jacket & gold chain necklace
    if (mood.isRich) {
      px(8, shoulderY, 3, 1, '#FACC15');
      px(21, shoulderY, 3, 1, '#FACC15');
      px(14, shoulderY + 1, 1, 36 - (shoulderY + 1), '#EAB308');
      px(17, shoulderY + 1, 1, 36 - (shoulderY + 1), '#EAB308');
    }

    // 3. Neck
    px(13, 21, 6, 4, '#E8BA8B');
    px(13, 21, 6, 1, '#C99564');

    // Gold chain necklace on neck/upper chest when rich
    if (mood.isRich) {
      px(12, 23, 2, 2, '#FACC15');
      px(18, 23, 2, 2, '#FACC15');
      px(13, 24, 6, 2, '#EAB308');
      px(14, 25, 4, 1, '#FEF08A');
      px(15, 26, 2, 1, '#FACC15');
    }

    // 4. Head & Ears (warm skin #E8BA8B)
    px(8, 14, 1, 3, '#D49B6A');
    px(23, 14, 1, 3, '#D49B6A');
    px(9, 10, 14, 10, '#E8BA8B');
    px(10, 20, 12, 2, '#E8BA8B');
    px(11, 21, 10, 1, '#D49B6A');

    // Cheek shadows / rosy cheeks
    if (mood.isHappy) {
      px(10, 16, 2, 1, '#FB7185');
      px(20, 16, 2, 1, '#FB7185');
    }

    // Poor: cheek bandaid
    if (mood.isPoor) {
      px(19, 16, 3, 2, '#FEF3C7');
      px(20, 16, 1, 2, '#D6C7B2');
    }

    // Nose
    px(15, 16, 2, 1, '#D49B6A');

    // 5. Red Cap & Visor (matching char_player: #DC2626 & #991B1B)
    px(10, 4, 12, 2, '#DC2626');
    px(9, 6, 14, 3, '#DC2626');
    px(11, 5, 5, 2, '#EF4444');
    // Cap emblem / seam
    px(15, 5, 2, 3, '#B91C1C');
    // Visor
    px(7, 9, 18, 2, '#991B1B');
    px(8, 9, 16, 1, '#B91C1C');

    // 6. Eyebrows
    if (mood.isSad) {
      // Upturned inner brows
      px(11, 12, 2, 1, '#451A03');
      px(10, 13, 1, 1, '#451A03');
      px(19, 12, 2, 1, '#451A03');
      px(21, 13, 1, 1, '#451A03');
    } else if (mood.isPoor) {
      // Worried slanted brows
      px(10, 13, 2, 1, '#451A03');
      px(12, 12, 2, 1, '#451A03');
      px(18, 12, 2, 1, '#451A03');
      px(20, 13, 2, 1, '#451A03');
    } else if (mood.isHappy) {
      px(11, 12, 3, 1, '#451A03');
      px(18, 12, 3, 1, '#451A03');
    } else if (mood.isTired) {
      px(11, 13, 3, 1, '#451A03');
      px(18, 13, 3, 1, '#451A03');
    } else {
      px(11, 12, 3, 1, '#451A03');
      px(18, 12, 3, 1, '#451A03');
    }

    // 7. Eyes (or cool shades when rich)
    if (mood.isRich && !mood.isSad && !mood.isPoor) {
      // Dark cool shades with crisp glint
      px(10, 14, 5, 2, '#0F172A');
      px(17, 14, 5, 2, '#0F172A');
      px(15, 14, 2, 1, '#334155');
      px(11, 14, 1, 1, '#E0F2FE');
      px(18, 14, 1, 1, '#E0F2FE');
    } else if (mood.isTired) {
      // Half-closed droopy eyes
      px(11, 14, 3, 1, '#D49B6A');
      px(18, 14, 3, 1, '#D49B6A');
      px(11, 15, 2, 1, '#1E293B');
      px(13, 15, 1, 1, '#F8FAFC');
      px(19, 15, 2, 1, '#1E293B');
      px(18, 15, 1, 1, '#F8FAFC');
    } else if (mood.isHappy) {
      // Sparkling bright eyes
      px(11, 14, 2, 2, '#1E293B');
      px(13, 14, 1, 2, '#F8FAFC');
      px(11, 14, 1, 1, '#FFFFFF');
      px(19, 14, 2, 2, '#1E293B');
      px(18, 14, 1, 2, '#F8FAFC');
      px(19, 14, 1, 1, '#FFFFFF');
    } else {
      // Calm / normal / sad / poor eyes
      px(11, 14, 2, 2, '#1E293B');
      px(13, 14, 1, 2, '#F8FAFC');
      px(19, 14, 2, 2, '#1E293B');
      px(18, 14, 1, 2, '#F8FAFC');
    }

    // Secondary overlay: dark under-eye bags + sweat drop when tired (even if rich!)
    if (mood.isTired) {
      px(11, 16, 3, 1, '#6B442E');
      px(18, 16, 3, 1, '#6B442E');
      // Sweat drop on right temple
      px(21, 11, 1, 2, '#38BDF8');
      px(21, 13, 1, 1, '#E0F2FE');
    }

    // Secondary overlay: teardrop when sad
    if (mood.isSad) {
      px(11, 16, 1, 2, '#38BDF8');
      px(11, 17, 1, 1, '#BAE6FD');
    }

    // 8. Mouth
    if (mood.isSad) {
      px(14, 18, 4, 1, '#7C4A2D');
      px(13, 19, 1, 1, '#7C4A2D');
      px(18, 19, 1, 1, '#7C4A2D');
    } else if (mood.isPoor) {
      // Flat tense mouth
      px(13, 18, 6, 1, '#7C4A2D');
    } else if (mood.isHappy) {
      // Bright open smile
      px(13, 18, 6, 1, '#FFFFFF');
      px(13, 19, 6, 1, '#7C2D12');
      px(15, 19, 2, 1, '#FB7185');
    } else if (mood.isRich) {
      // Smug grin
      px(14, 18, 4, 1, '#7C4A2D');
      px(18, 17, 1, 1, '#7C4A2D');
      px(17, 18, 1, 1, '#F8FAFC');
    } else if (mood.isTired) {
      // Slight weary frown
      px(14, 18, 4, 1, '#7C4A2D');
      px(13, 19, 1, 1, '#9A6343');
    } else {
      // Normal slight neutral smile
      px(14, 18, 4, 1, '#7C4A2D');
      px(13, 17, 1, 1, '#C99564');
      px(18, 17, 1, 1, '#C99564');
    }

    // 9. Crisp 1px inner border
    px(0, 0, 32, 1, palette.border);
    px(0, 35, 32, 1, palette.border);
    px(0, 0, 1, 36, palette.border);
    px(31, 0, 1, 36, palette.border);
  } finally {
    ctx.restore();
  }
}
