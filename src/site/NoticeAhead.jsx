/** "Order at least N days ahead": shown wherever a customer decides when to order. */
export default function NoticeAhead({ days, className = '' }) {
  if (!(days > 0)) return null;
  return (
    <p className={`notice-ahead ${className}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect x="3.5" y="5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M3.5 10h17M8 3v4M16 3v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span>
        <b>Please order at least {days === 1 ? '1 day' : `${days} days`} before your pickup or delivery date.</b>{' '}
        Everything is baked fresh, just for you.
      </span>
    </p>
  );
}
