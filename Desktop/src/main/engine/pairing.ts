/** Reads the pairing lines that `t3 serve` and `t3 pair` print. */
export class PairingOutput {
  pairingURL: string | undefined;
  appLink: string | undefined;

  /** Takes one output line. True when it was a pairing line, which never belongs in the log. */
  consume(line: string): boolean {
    const text = line.trim();
    const value = (prefix: string) => (text.startsWith(prefix) ? text.slice(prefix.length).trim() : undefined);
    const pairingURL = value("Pairing URL:");
    if (pairingURL !== undefined) {
      this.pairingURL = pairingURL;
      return true;
    }
    const appLink = value("App link:");
    if (appLink !== undefined) {
      this.appLink = appLink;
      return true;
    }
    return false;
  }
}
