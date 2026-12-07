import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { readArtworkDataUrl } from '../lib/storage';

interface ArtworkBoxProps {
  artworkId?: string;
  directSrc?: string;
  alt: string;
  className?: string;
  iconSize?: number;
}

export function ArtworkBox({
  artworkId,
  directSrc,
  alt,
  className = 'w-12 h-12 rounded-lg',
  iconSize = 20,
}: ArtworkBoxProps) {
  const [src, setSrc] = useState<string | null>(directSrc ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    if (directSrc) {
      setSrc(directSrc);
      return;
    }
    if (!artworkId) {
      setSrc(null);
      return;
    }
    readArtworkDataUrl(artworkId)
      .then((url) => {
        if (!cancelled) {
          setSrc(url);
        }
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [artworkId, directSrc]);

  if (src && !failed) {
    return (
      <div
        className={`relative overflow-hidden bg-[#E5E7EB] dark:bg-[#1E222A] shrink-0 border border-black/8 dark:border-white/8 ${className}`}
      >
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover block"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center shrink-0 bg-[#EAEDF2] dark:bg-[#1A1D24] text-[#6B7280] dark:text-[#9CA3AF] border border-black/8 dark:border-white/8 ${className}`}
      aria-label={alt}
    >
      <Disc3 size={iconSize} strokeWidth={1.6} aria-hidden="true" />
    </div>
  );
}
