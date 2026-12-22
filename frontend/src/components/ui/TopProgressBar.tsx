import { useEffect, useRef, useState } from "react";
import { subscribeNetworkActivity } from "@/lib/networkActivity";

export function TopProgressBar() {
  const [activeCount, setActiveCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const trickleRef = useRef<number | null>(null);
  const hideRef = useRef<number | null>(null);

  useEffect(() => {
    return subscribeNetworkActivity((count) => setActiveCount(count));
  }, []);

  useEffect(() => {
    if (activeCount > 0) {
      if (hideRef.current) {
        window.clearTimeout(hideRef.current);
        hideRef.current = null;
      }
      setVisible(true);
      setProgress((prev) => (prev > 12 && prev < 85 ? prev : 18));
      if (!trickleRef.current) {
        trickleRef.current = window.setInterval(() => {
          setProgress((prev) => {
            if (prev >= 88) return prev;
            const step = prev < 50 ? 10 : prev < 75 ? 4 : 1.5;
            return Math.min(88, prev + step);
          });
        }, 220);
      }
    } else if (visible) {
      if (trickleRef.current) {
        window.clearInterval(trickleRef.current);
        trickleRef.current = null;
      }
      setProgress(100);
      hideRef.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 260);
    }

    return () => {
      if (trickleRef.current) {
        window.clearInterval(trickleRef.current);
        trickleRef.current = null;
      }
    };
  }, [activeCount, visible]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2.5px] bg-transparent"
    >
      <div
        className="h-full transition-all duration-200 ease-out"
        style={{
          width: `${progress}%`,
          backgroundColor: "var(--primary, #1f5e4b)",
        }}
      />
    </div>
  );
}
