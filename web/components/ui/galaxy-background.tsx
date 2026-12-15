// Nền Deep Galaxy: gradient tối + 3 quầng tinh vân + starfield CSS trôi rất chậm + 3 hành tinh (15/12/2026).
// Một lớp position: fixed duy nhất, không JavaScript, không WebGL. Hành tinh chỉ dùng transform (máy vẽ bằng GPU),
// mức hiệu ứng đặt ở <html data-fx="full|lite|off"> (Cài đặt cá nhân → Hiệu ứng), xem globals.css.
const STARS = (size: number, color: string, tile: number) =>
  `radial-gradient(${size}px ${size}px at 20px 30px, ${color}, transparent), ` +
  `radial-gradient(${size}px ${size}px at ${tile * 0.4}px ${tile * 0.7}px, ${color}, transparent), ` +
  `radial-gradient(${size}px ${size}px at ${tile * 0.75}px ${tile * 0.2}px, ${color}, transparent), ` +
  `radial-gradient(${size}px ${size}px at ${tile * 0.9}px ${tile * 0.85}px, ${color}, transparent)`;

export function GalaxyBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[linear-gradient(160deg,#060818_0%,#0B0F29_55%,#080B20_100%)]">
      <div className="absolute -left-40 -top-40 h-[42rem] w-[42rem] rounded-full bg-nebula-violet opacity-20 blur-[140px]" />
      <div className="absolute -right-48 top-1/4 h-[38rem] w-[38rem] rounded-full bg-nebula-cyan opacity-[0.16] blur-[150px]" />
      <div className="absolute -bottom-56 left-1/3 h-[36rem] w-[36rem] rounded-full bg-nebula-magenta opacity-[0.15] blur-[150px]" />
      <div
        className="absolute -inset-[512px] animate-star-drift opacity-70"
        style={{ backgroundImage: STARS(1, "rgba(255,255,255,0.8)", 256), backgroundSize: "256px 256px" }}
      />
      <div
        className="absolute -inset-[512px] animate-star-drift opacity-50 [animation-duration:240s]"
        style={{ backgroundImage: STARS(1.5, "rgba(186,230,253,0.9)", 384), backgroundSize: "384px 384px" }}
      />
      {/* Hành tinh có vành (góc trên phải), hành tinh xanh (trái), vệ tinh nhỏ (dưới) và sao băng thỉnh thoảng lướt qua */}
      <div className="planet planet-ringed" />
      <div className="planet planet-blue" />
      <div className="planet planet-moon" />
      <div className="meteor" />
    </div>
  );
}
