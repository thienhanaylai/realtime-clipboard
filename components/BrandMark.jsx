export default function BrandMark({ className = 'h-8 w-8' }) {
  return (
    <img
      src="/brand-icon.svg"
      alt=""
      aria-hidden="true"
      width="64"
      height="64"
      className={`brand-mark ${className} rounded-xl object-contain`}
    />
  );
}
