/**
 * A QR code drawn as one SVG path: dark modules on white with a four-module
 * quiet zone, crisp at any size, so a phone reads it in light and dark.
 */
import qrcode from "qrcode-generator";
import { type ReactNode, useMemo } from "react";

const quietZone = 4;

export function QRCode(props: { readonly value: string; readonly size: number; readonly label: string }): ReactNode {
  const { value, size, label } = props;
  const { count, path } = useMemo(() => {
    // Medium error correction, as BottoMac drew its code.
    const code = qrcode(0, "M");
    code.addData(value, "Byte");
    code.make();
    const modules = code.getModuleCount();
    let d = "";
    for (let row = 0; row < modules; row += 1) {
      for (let column = 0; column < modules; column += 1) {
        if (code.isDark(row, column)) d += `M${column + quietZone} ${row + quietZone}h1v1h-1z`;
      }
    }
    return { count: modules + quietZone * 2, path: d };
  }, [value]);
  return (
    <svg
      className="pairing-qr"
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${count} ${count}`}
      shapeRendering="crispEdges"
    >
      <rect width={count} height={count} fill="#FFFFFF" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
