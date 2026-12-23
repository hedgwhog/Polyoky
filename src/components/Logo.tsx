export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo" style={{ fontSize: size }}>
      <span className="logo__word">Polyoky</span>
      <span className="logo__tag">KARAOKE SYSTEM</span>
    </span>
  );
}
