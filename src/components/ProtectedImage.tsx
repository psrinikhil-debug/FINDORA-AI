import React, { useEffect, useState } from 'react';
import { CameraOff, ShieldCheck } from 'lucide-react';
import { fetchProtectedImageBlobUrl } from '../services/apiClient.ts';

interface ProtectedImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const ProtectedImage: React.FC<ProtectedImageProps> = ({
  src,
  alt,
  className = 'w-full h-44 object-cover',
  fallbackLabel = 'No photograph attached',
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setFailed(false);

    if (!src) {
      setResolvedUrl(null);
      return;
    }

    if (src.startsWith('/api/uploads/')) {
      setResolvedUrl(null);
      fetchProtectedImageBlobUrl(src)
        .then((blobUrl) => {
          if (!active) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          objectUrl = blobUrl;
          setResolvedUrl(blobUrl);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    } else if (src.startsWith('/src/assets/') || src.startsWith('blob:') || src.startsWith('data:image/')) {
      setResolvedUrl(src);
    } else {
      setFailed(true);
    }

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-gradient-to-br from-[#0c142c] via-[#091024] to-[#070b18] border border-slate-800/80 text-slate-400 px-4 text-center`}
        role="img"
        aria-label={alt}
      >
        <CameraOff className="w-6 h-6 text-slate-500 mb-2" />
        <span className="text-xs font-medium text-slate-400">{fallbackLabel}</span>
      </div>
    );
  }

  if (!resolvedUrl) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-[#0a1126] border border-slate-800/80 text-slate-400`}
        aria-label="Loading protected evidence photograph"
      >
        <ShieldCheck className="w-5 h-5 text-cyan-400 mb-1.5" />
        <span className="text-xs text-slate-400">Decrypting protected photo...</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
