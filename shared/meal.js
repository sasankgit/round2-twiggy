const indiaHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: 'numeric', hourCycle: 'h23',
})

export function mealPeriod(now = new Date()) {
  const hour = Number(indiaHour.format(now))
  if (hour >= 5 && hour < 11) return 'breakfast'
  if (hour >= 11 && hour < 15) return 'lunch'
  if (hour >= 15 && hour < 18) return 'snacks'
  if (hour >= 18 && hour < 23) return 'dinner'
  return 'late-night food'
}
