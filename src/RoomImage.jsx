import React, { useState } from 'react';
import { Building2, ImageOff } from 'lucide-react';
import { getRoomImage } from './roomImages';

function RoomImageView({ room, className, image }) {
  const [usingFallback, setUsingFallback] = useState(false);
  const [fallbackUnavailable, setFallbackUnavailable] = useState(false);
  const source = usingFallback ? image.fallbackSrc : image.src;

  return (
    <div className={`room-photo ${className}`} data-facility-id={room?.id ?? ''}>
      {!fallbackUnavailable ? (
        <img
          src={source}
          alt={`${room?.name || 'School facility'}${image.isPlaceholder || usingFallback ? ' — illustrative placeholder, not an actual room photograph' : ''}`}
          loading="lazy"
          decoding="async"
          onError={() => {
            if (!usingFallback && image.src !== image.fallbackSrc) {
              setUsingFallback(true);
            } else {
              setFallbackUnavailable(true);
            }
          }}
        />
      ) : (
        <div className="room-photo-fallback" role="img" aria-label="Temporary school facility image placeholder">
          <ImageOff aria-hidden="true" />
          <span>Room image unavailable</span>
        </div>
      )}

      {(image.isPlaceholder || usingFallback) && !fallbackUnavailable && (
        <span className="room-photo-label">Illustrative placeholder</span>
      )}
      {fallbackUnavailable && <span className="room-photo-label">Image unavailable</span>}
      <span className="room-photo-watermark" aria-hidden="true"><Building2 /></span>
    </div>
  );
}

export default function RoomImage({ room, className = '' }) {
  const image = getRoomImage(room);
  // Remount when a different facility or image URL is selected so a previous
  // image error can never leave the next facility showing the prior fallback.
  const identity = `${room?.id ?? 'unknown'}:${image.src}`;
  return <RoomImageView key={identity} room={room} className={className} image={image} />;
}
