import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os'
import type { H3Event } from 'h3'

const LOCAL_HOSTS = /^(localhost|127(?:\.\d+){3}|\[?::1\]?|0\.0\.0\.0)$/i
/** Adapters that are not the network the phones are on. */
const VIRTUAL =
  /(vethernet|wsl|hyper-v|virtualbox|vbox|vmware|docker|loopback|tailscale|zerotier|hamachi|utun|bridge|br-|veth)/i

/**
 * The best IPv4 address for phones on the same network: private ranges first (192.168 → 10 → 172.16–31),
 * physical adapters before virtual ones; loopback and link-local (169.254) never.
 */
export function pickLanAddress(
  interfaces: Record<string, NetworkInterfaceInfo[] | undefined>,
): string | null {
  const candidates: { address: string; score: number }[] = []
  for (const [name, list] of Object.entries(interfaces)) {
    for (const info of list ?? []) {
      if (info.family !== 'IPv4' || info.internal || info.address.startsWith('169.254.')) continue
      const [a, b] = info.address.split('.').map(Number) as [number, number]
      let score = a === 192 && b === 168 ? 30 : a === 10 ? 20 : a === 172 && b >= 16 && b <= 31 ? 10 : 0
      if (!VIRTUAL.test(name)) score += 100
      candidates.push({ address: info.address, score })
    }
  }
  candidates.sort((x, y) => y.score - x.score)
  return candidates[0]?.address ?? null
}

/**
 * The origin phones should open, shown as text and QR on the projector:
 * 1. `NUXT_SITE_URL` when configured (a deployment with its own domain);
 * 2. otherwise the address the host screen was opened with, if it is a real host name or IP;
 * 3. if that is `localhost`, the machine's LAN IP with the same port, so phones on the same Wi-Fi can reach it.
 */
export function joinOrigin(event: H3Event, interfaces = networkInterfaces()): string {
  const configured = String(useRuntimeConfig(event).siteUrl || '').replace(/\/$/, '')
  if (configured) return configured
  const url = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true })
  if (!LOCAL_HOSTS.test(url.hostname)) return url.origin
  const lan = pickLanAddress(interfaces)
  if (!lan) return url.origin
  return `${url.protocol}//${lan}${url.port ? `:${url.port}` : ''}`
}
