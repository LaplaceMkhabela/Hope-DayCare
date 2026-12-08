/**
 * Monthly fees: the first child pays the base fee and each additional child
 * gets the configured discount.
 */

export function monthlyFee(count, baseFee, discountPct) {
  let total = 0;
  let fee = Number(baseFee);

  for (let i = 0; i < count; i += 1) {
    total += fee;
    fee *= 1 - Number(discountPct) / 100;
  }

  return Math.round(total * 100) / 100;
}

export function feeBreakdown(count, baseFee, discountPct) {
  const items = [];
  let fee = Number(baseFee);

  for (let i = 1; i <= count; i += 1) {
    items.push({
      label: i === 1 ? 'First child' : `Child ${i} (${discountPct}% off)`,
      amount: Math.round(fee * 100) / 100,
    });
    fee *= 1 - Number(discountPct) / 100;
  }

  return items;
}
