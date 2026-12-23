/**
 * The shop name with the small line under it. Longer names get smaller and may
 * wrap onto two lines, so any name fits a phone screen.
 * `small` is the tag used for the line under the name (span in headers, small in the footer).
 */
export default function Wordmark({ name, tagline, as: Tag = 'span', small: Small = 'span', className = 'wordmark', ...rest }) {
  const len = name.length;
  const fit = len <= 14 ? null : len <= 20 ? 'wm-m' : 'wm-l';
  return (
    <Tag className={className} {...rest}>
      <b><i className={`wm-name ${fit || ''}`}>{name}</i></b>
      {tagline ? <Small>{tagline}</Small> : null}
    </Tag>
  );
}
