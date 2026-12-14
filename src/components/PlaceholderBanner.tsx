import './PlaceholderBanner.css';

interface PlaceholderBannerProps {
  children: string;
}

export function PlaceholderBanner({ children }: PlaceholderBannerProps) {
  return (
    <div className="placeholder-banner" role="note">
      {children}
    </div>
  );
}
