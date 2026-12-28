// Public interface of the growth evaluation (US-WAC-03, US-QS-32).
export {
  GROWTH_DEFAULTS,
  GROWTH_SIGNAL_CONSPICUOUS,
  GROWTH_SIGNAL_ETIOLATED,
  growthTrend,
} from "./growth";
export type { GrowthSignal, GrowthTrend, Trend } from "./growth";
export { MIN_GROWTH_SPAN_DAYS, growthRate } from "./growth-rate";
export type { RatePoint } from "./growth-rate";
