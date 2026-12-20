import { useEffect } from "react";
import { useMusicStore } from "@/store/music-store";
import { logger } from "@/lib/logger";
import { IS_NATIVE } from "@/lib/api/config";

export function useAudioPlaybackControl(
  audioRef: React.RefObject<HTMLAudioElement | null>,
  isSwitchingTrackRef: React.MutableRefObject<boolean>
) {
  const isPlaying = useMusicStore(s => s.isPlaying);
  const setIsPlaying = useMusicStore(s => s.setIsPlaying);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!isPlaying) {
      if (!audio.paused) audio.pause();
      return;
    }

    if (isSwitchingTrackRef.current) return;
    if (!audio.src) {
      const state = useMusicStore.getState();
      if (!IS_NATIVE && state.queue[state.currentIndex]) {
        state.incrementUrlRecoveryKey();
      }
      return;
    }
    if (audio.paused) {
      audio.play().catch((e) => {
        logger.error("useAudioPlaybackControl", "Resume play failed", e);
        if (audio.paused) {
          setIsPlaying(false);
        }
      });
    }
  }, [isPlaying, setIsPlaying]); // eslint-disable-line react-hooks/exhaustive-deps
}
