import { useState, forwardRef } from 'react';

/**
 * A photo frame with the original page's graceful fallback: if the image fails
 * (or there is none yet), the frame shows a soft illustrated cookie and the label.
 *
 *   <Photo className="product-media" label="Red Velvet" src=... alt=... />
 * Extra children (tags, badges) render above the image.
 */
const Photo = forwardRef(function Photo(
  { as: Tag = 'div', className = '', label = '', src, srcSet, sizes, alt = '', width, height,
    loading, fetchPriority, imgRef, frameProps, children },
  ref
) {
  const [failedSrc, setFailedSrc] = useState(null);
  const failed = !src || failedSrc === src;
  return (
    <Tag ref={ref} className={`ph ${className} ${failed ? 'is-failed' : ''}`} data-label={label} {...frameProps}>
      {children}
      {src && (
        <img
          ref={imgRef}
          src={src}
          srcSet={srcSet}
          sizes={sizes}
          alt={alt}
          width={width}
          height={height}
          loading={loading}
          decoding="async"
          fetchPriority={fetchPriority}
          onError={() => setFailedSrc(src)}
          style={failed ? { visibility: 'hidden' } : undefined}
        />
      )}
    </Tag>
  );
});

export default Photo;
