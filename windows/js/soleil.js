// Position du soleil : hauteur et azimut en degrés, pour une date et un lieu.
export function soleil(date, lat, lon) {
  const rad = Math.PI / 180, j = date / 864e5 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * j) * rad, q = 280.459 + 0.98564736 * j, l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.44 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const ts = ((18.697374558 + 24.06570982441908 * j) % 24) * 15 + lon, H = ts * rad - ra, f = lat * rad;
  const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H));
  return { alt: alt / rad, az: (az / rad + 360) % 360 };
}
