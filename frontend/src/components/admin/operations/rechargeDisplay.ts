// Keep the server's decimal precision, including amounts smaller than one cent.
export function rechargeAmount(value: string): string {
  const [integer, fraction = ''] = value.split('.')
  return `${integer}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`
}

// Both recharge forms accept local times down to the second.
export function localRechargeTime(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19)
}
