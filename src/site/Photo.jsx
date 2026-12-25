import { useState, forwardRef } from 'react';

/**
 * A photo frame with the original page's graceful fallback: if the image fails
 * (or there is none yet), the frame shows a soft illustrated cookie and the label.
 *
 *   <Photo className="product-media" label="Red Velvet" src=... alt=... />
 * "Failed" is an attribute, not a class: changing className would drop the classes effects.js adds.
 * Extra children (tags, badges) render above the image.
 */
const Photo = forwardRef(function Photo(
  { as: Tag = 'div', className = '', label = '', src, srcSet, sizes, alt = '', width, height,
    loading, fetchPriority, imgRef, frameProps, children },
  ref
) {
  const [failedSrc, setFailedSrc] = useState(null);
  const [loadedSrc, setLoadedSrc] = useState(null);
  const failed = !src || failedSrc === src;
  // Photos further down fade in once loaded. The first ones show at once, so the page doesn't feel slower.
  const waiting = loading === 'lazy' && !failed && loadedSrc !== src;
  return (
    <Tag ref={ref} className={`ph ${className}`} data-failed={failed || undefined} data-label={label} {...frameProps}>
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
          className={waiting ? 'is-waiting' : undefined}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
          style={failed ? { visibility: 'hidden' } : undefined}
        />
      )}
    </Tag>
  );
});

export default Photo;
