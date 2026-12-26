/**
 * 將來源 IP 轉成登入限流與鎖定共用的 key。
 *
 * IPv6 使用者通常擁有整個 /64 網段，只比對完整位址可輕易換 IP 繞過，
 * 因此取前 64 位元作為同一個來源。
 */
export const getLoginSource = (ip: string | undefined): string => {
  if (!ip) return 'unknown-ip'
  if (!ip.includes(':')) return ip

  const [head, tail] = ip.toLowerCase().split('::')
  const headGroups = head ? head.split(':') : []
  const tailGroups = tail ? tail.split(':') : []
  const missing = tail === undefined ? 0 : Math.max(8 - headGroups.length - tailGroups.length, 0)
  const groups = [...headGroups, ...Array<string>(missing).fill('0'), ...tailGroups]

  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`
}
