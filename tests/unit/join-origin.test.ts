import type { NetworkInterfaceInfo } from 'node:os'
import { describe, expect, it } from 'vitest'
import { pickLanAddress } from '../../server/utils/join-origin'

const v4 = (address: string, internal = false) =>
  ({
    address,
    family: 'IPv4',
    internal,
    netmask: '255.255.255.0',
    mac: '',
    cidr: null,
  }) as NetworkInterfaceInfo

describe('LAN address for the projector', () => {
  it('prefers the physical adapter on a private network over virtual ones', () => {
    expect(
      pickLanAddress({
        'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
        'vEthernet (WSL)': [v4('172.24.112.1')],
        'VirtualBox Host-Only Network': [v4('192.168.56.1')],
        'Wi-Fi': [v4('192.168.0.100')],
      }),
    ).toBe('192.168.0.100')
  })

  it('ranks private ranges 192.168 > 10 > 172.16–31 and skips link-local', () => {
    expect(pickLanAddress({ a: [v4('10.0.0.5')], b: [v4('192.168.1.2')] })).toBe('192.168.1.2')
    expect(pickLanAddress({ a: [v4('172.20.0.3')], b: [v4('10.1.2.3')] })).toBe('10.1.2.3')
    expect(pickLanAddress({ eth0: [v4('169.254.10.10')] })).toBeNull()
    expect(pickLanAddress({ lo: [v4('127.0.0.1', true)] })).toBeNull()
  })
})
