// Parse colours (grey, green, blue, purple, orange, pink, gold) - safe to
// use in the browser, unlike foreverLogs.ts which holds the API calls.
export function parseColor(percent: number): string {
  if (percent >= 100) return "#e5cc80";
  if (percent >= 99) return "#e268a8";
  if (percent >= 95) return "#ff8000";
  if (percent >= 75) return "#a335ee";
  if (percent >= 50) return "#0070ff";
  if (percent >= 25) return "#1eff00";
  return "#9d9d9d";
}
