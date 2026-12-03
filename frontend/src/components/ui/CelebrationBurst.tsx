import confetti from "canvas-confetti";

/**
 * Fires a tasteful celebratory confetti burst when a participant reaches 100% COMPLETAMENTE_PAGO.
 */
export function triggerPaymentCelebration(): void {
  try {
    confetti({
      particleCount: 65,
      spread: 68,
      origin: { y: 0.72 },
      colors: ["#1F5E4B", "#C85A32", "#F59E0B", "#10B981"],
      disableForReducedMotion: true,
    });
  } catch {
    // Gracefully skip if canvas is unavailable
  }
}
