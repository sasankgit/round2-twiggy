export const cityCenters = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
}

export function distanceKm(from, to) {
  const rad = Math.PI / 180
  const a = Math.sin((to.lat - from.lat) * rad / 2) ** 2
    + Math.cos(from.lat * rad) * Math.cos(to.lat * rad)
    * Math.sin((to.lng - from.lng) * rad / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, a)))
}
