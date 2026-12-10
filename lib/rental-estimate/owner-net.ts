/**
 * What the owner is left with out of the estimate's Turo gross, under
 * the terms set on the estimate page: TATO's management share as a
 * percentage, then a flat monthly parking fee charged to the owner.
 *
 * The page and the PDF report both read their "owner keeps" figures
 * from here, so the two cannot drift apart. It deliberately does not
 * floor at zero: in a slow month a parking fee larger than the owner's
 * share is money the owner pays, and hiding that would flatter the car.
 * Charts clamp their own bars.
 *
 * Nothing here feeds the rental site's prices — those come from
 * daily-rate / rate-seasonality, which this file does not touch.
 */
export type OwnerTerms = {
  /** TATO management share, 0–100. */
  commission: number;
  /** Parking fee charged to the owner, per month, in dollars. */
  parkingMonthly: number;
};

export function ownerNet(gross: number, terms: OwnerTerms, months = 1) {
  return gross * (1 - terms.commission / 100) - terms.parkingMonthly * months;
}

/** Highest monthly parking fee the field accepts. */
export const MAX_PARKING_FEE = 5000;

/**
 * Parse the parking-fee field: blank, negative or junk reads as 0.
 * Whole dollars, because the page and the PDF print it in whole
 * dollars — $25.50 deducted but shown as "$26/mo" would not add up.
 * Capped so a stray keystroke cannot push the PDF's figure off the page.
 */
export function parseParkingFee(raw: string) {
  const value = Math.round(Number(raw));
  return Number.isFinite(value) && value > 0 ? Math.min(value, MAX_PARKING_FEE) : 0;
}
