import type { NetworkInterfaceInfo } from "node:os";

import type { EngineRoutes } from "../../contract/model.ts";
import type { EnginePlatform } from "../../platform/index.ts";

export type NetworkInterfaces = NodeJS.Dict<readonly NetworkInterfaceInfo[]>;

/** Whether an IPv4 address is in Tailscale's 100.64.0.0/10 range. */
export function isTailscaleIP(address: string): boolean {
  const octets = parseIPv4(address);
  return octets !== undefined && octets[0] === 100 && (octets[1]! & 0xc0) === 0x40;
}

/**
 * Finds the LAN and Tailscale routes in this computer's interfaces (as
 * `os.networkInterfaces()` lists them, which skips interfaces that are down).
 */
export function discoverRoutes(
  interfaces: NetworkInterfaces,
  port: number,
  platform: Pick<EnginePlatform, "isLANInterface" | "preferredLANInterface">,
): EngineRoutes {
  const addresses = Object.entries(interfaces).flatMap(([name, infos]) =>
    (infos ?? [])
      .filter((info) => !info.internal && (info.family === "IPv4" || (info.family as unknown) === 4))
      .map((info) => ({ name, address: info.address })),
  );
  const lan = addresses.filter(({ name, address }) => platform.isLANInterface(name) && !isTailscaleIP(address));
  const lanAddress = (lan.find(({ name }) => name === platform.preferredLANInterface) ?? lan[0])?.address;
  const tailscaleAddress = addresses.find(({ address }) => isTailscaleIP(address))?.address;
  return {
    ...(lanAddress !== undefined ? { lan: engineOrigin(lanAddress, port) } : {}),
    ...(tailscaleAddress !== undefined ? { tailscale: engineOrigin(tailscaleAddress, port) } : {}),
  };
}

/** The Tailscale address `tailscale ip -4` printed, if any. */
export function tailscaleAddress(lines: readonly string[]): string | undefined {
  return lines.map((line) => line.trim()).find(isTailscaleIP);
}

export function engineOrigin(address: string, port: number): string {
  return `http://${address}:${port}`;
}

function parseIPv4(address: string): number[] | undefined {
  const parts = address.split(".");
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return undefined;
  const octets = parts.map(Number);
  return octets.every((octet) => octet <= 255) ? octets : undefined;
}
