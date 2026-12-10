import React, { useEffect, useState } from 'react';
import { CameraOff } from 'lucide-react';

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
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const isAllowedSrc = Boolean(
    src &&
      (src.startsWith('/api/uploads/') ||
        src.startsWith('/src/assets/') ||
        src.startsWith('blob:') ||
        src.startsWith('data:image/')),
  );

  if (!src || !isAllowedSrc || failed) {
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

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
