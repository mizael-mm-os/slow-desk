export function Shading() {
  return (
    <>
      <linearGradient id="g-cyl">
        <stop offset="0" stopColor="#1b1430" stopOpacity=".12" />
        <stop offset=".1" stopColor="#fff" stopOpacity=".05" />
        <stop offset=".24" stopColor="#fff" stopOpacity=".42" />
        <stop offset=".36" stopColor="#fff" stopOpacity=".06" />
        <stop offset=".6" stopColor="#1b1430" stopOpacity=".06" />
        <stop offset="1" stopColor="#1b1430" stopOpacity=".46" />
      </linearGradient>
      <linearGradient id="g-in">
        <stop offset="0" stopColor="#1b1430" stopOpacity=".55" />
        <stop offset=".6" stopColor="#1b1430" stopOpacity=".22" />
        <stop offset="1" stopColor="#fff" stopOpacity=".18" />
      </linearGradient>
      <linearGradient id="g-beam" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff6c9" stopOpacity=".95" />
        <stop offset="1" stopColor="#fff6c9" stopOpacity=".12" />
      </linearGradient>
      <radialGradient id="g-dome" cx=".32" cy=".3" r=".85">
        <stop offset="0" stopColor="#fff" stopOpacity=".6" />
        <stop offset=".28" stopColor="#fff" stopOpacity=".12" />
        <stop offset=".6" stopColor="#1b1430" stopOpacity=".08" />
        <stop offset="1" stopColor="#1b1430" stopOpacity=".5" />
      </radialGradient>
      <clipPath id="c-mug">
        <ellipse cx="172" cy="137" rx="93" ry="26" />
      </clipPath>
    </>
  );
}
