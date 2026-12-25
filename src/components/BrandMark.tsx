/** Brand mark: a tiny steel thali whose needle leans toward "Bahana". Decorative. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="15" fill="#E6E8EB" stroke="#9AA0A8" strokeWidth="1" />
      <circle cx="16" cy="16" r="11" fill="#F4F5F6" stroke="#B9BEC5" strokeWidth="1" />
      <path d="M 13.9 18.2 L 22.6 9.4 L 18.1 20.3 Z" fill="#111214" />
      <circle cx="16" cy="19" r="3" fill="#F5B400" stroke="#111214" strokeWidth="1" />
    </svg>
  );
}
