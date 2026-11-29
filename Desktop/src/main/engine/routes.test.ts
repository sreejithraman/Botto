import type { NetworkInterfaceInfo } from "node:os";
import { describe, expect, it } from "vitest";

import { discoverRoutes, isTailscaleIP, type NetworkInterfaces, tailscaleAddress } from "./routes.ts";

const mac = { isLANInterface: (name: string) => name.startsWith("en"), preferredLANInterface: "en0" };

function ipv4(address: string, internal = false): NetworkInterfaceInfo {
  return { address, family: "IPv4", internal, netmask: "255.255.255.0", mac: "00:00:00:00:00:00", cidr: null };
}

function ipv6(address: string): NetworkInterfaceInfo {
  return { address, family: "IPv6", internal: false, netmask: "ffff::", mac: "00:00:00:00:00:00", cidr: null, scopeid: 0 };
}

describe("isTailscaleIP", () => {
  it("matches 100.64.0.0/10 only", () => {
    for (const address of ["100.64.0.1", "100.101.102.103", "100.127.255.254"]) expect(isTailscaleIP(address), address).toBe(true);
    for (const address of ["100.63.255.255", "100.128.0.1", "10.0.0.1", "192.168.1.5", "100.64.0", "100.64.0.1.2", "::1", "100.64.0.256", ""]) {
      expect(isTailscaleIP(address), address).toBe(false);
    }
  });
});

describe("discoverRoutes", () => {
  it("prefers en0 for the LAN and finds Tailscale on any interface", () => {
    const interfaces: NetworkInterfaces = {
      lo0: [ipv4("127.0.0.1", true)],
      en5: [ipv4("10.0.0.9")],
      en0: [ipv6("fe80::1"), ipv4("192.168.1.5")],
      utun4: [ipv4("100.101.102.103")],
      bridge100: [ipv4("192.168.64.1")],
    };
    expect(discoverRoutes(interfaces, 3774, mac)).toEqual({
      lan: "http://192.168.1.5:3774",
      tailscale: "http://100.101.102.103:3774",
    });
  });

  it("takes the first LAN interface without en0, and never a Tailscale address for the LAN", () => {
    const interfaces: NetworkInterfaces = { en7: [ipv4("100.70.0.1")], en8: [ipv4("172.16.0.4")] };
    expect(discoverRoutes(interfaces, 4000, mac)).toEqual({
      lan: "http://172.16.0.4:4000",
      tailscale: "http://100.70.0.1:4000",
    });
  });

  it("finds nothing when only loopback and IPv6 are up", () => {
    expect(discoverRoutes({ lo0: [ipv4("127.0.0.1", true)], en0: [ipv6("fe80::1")] }, 3774, mac)).toEqual({});
  });

  it("follows the platform's LAN rule", () => {
    expect(discoverRoutes({ wlan0: [ipv4("192.168.1.8")] }, 3774, { isLANInterface: () => true })).toEqual({
      lan: "http://192.168.1.8:3774",
    });
  });
});

describe("tailscaleAddress", () => {
  it("reads the tailnet address from `tailscale ip -4`", () => {
    expect(tailscaleAddress(["", " 100.99.1.2 "])).toBe("100.99.1.2");
    expect(tailscaleAddress(["Tailscale is stopped."])).toBeUndefined();
  });
});
