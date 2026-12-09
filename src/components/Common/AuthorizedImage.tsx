import React, { useEffect, useState } from 'react';
import api from '../../services/api';

interface AuthorizedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
}

const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * Renders <img> assets behind authenticated /api/... routes by fetching with Bearer auth
 * and swapping cleanly to a managed blob: URL.
 */
export const AuthorizedImage = React.forwardRef<HTMLImageElement, AuthorizedImageProps>(
  ({ src, alt, ...rest }, ref) => {
    const needsAuth = Boolean(src && src.startsWith('/api/'));
    const [resolved, setResolved] = useState<{ key: string; url: string } | null>(null);

    useEffect(() => {
      if (!needsAuth || !src) return;

      const controller = new AbortController();
      let createdUrl: string | null = null;
      let active = true;

      api
        .fetchAuthorizedBlob(src, controller.signal)
        .then((blob) => {
          createdUrl = URL.createObjectURL(blob);
          if (!active) {
            URL.revokeObjectURL(createdUrl);
            createdUrl = null;
            return;
          }
          setResolved({ key: src, url: createdUrl });
        })
        .catch(() => {
          // Leave transparent placeholder cleanly if aborted or unauthenticated
        });

      return () => {
        active = false;
        controller.abort();
        if (createdUrl) {
          URL.revokeObjectURL(createdUrl);
        }
      };
    }, [needsAuth, src]);

    const displaySrc = !src
      ? TRANSPARENT_PIXEL
      : !needsAuth
      ? src
      : resolved?.key === src
      ? resolved.url
      : TRANSPARENT_PIXEL;

    return <img ref={ref} src={displaySrc} alt={alt || ''} {...rest} />;
  }
);

AuthorizedImage.displayName = 'AuthorizedImage';

export default AuthorizedImage;
