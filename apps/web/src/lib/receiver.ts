import type { DomainDossier, EgressArc } from "@/lib/types";

/**
 * Who receives a connection's data, kept apart from who runs the server.
 *
 * A connection to one of the site's own hosts sends data to the site itself: the company in
 * GLEIF is only its hosting or network provider. Any other connection goes to the company
 * that owns the host.
 */
export interface Receiver {
  /** The site itself for its own hosts, otherwise the legal owner or, failing that, the host. */
  name: string;
  /** The host belongs to the site. */
  own: boolean;
  /** One of the site's own hosts whose name says it collects data. */
  tracking: boolean;
  /** For the site's own hosts: the company running the server, when known. */
  host: string | null;
}

export function isOwnHost(arc: EgressArc): boolean {
  if (arc.serviceRole) return arc.serviceRole === "first_party";
  const host = arc.targetDomain.toLowerCase();
  const site = arc.sourceDomain.toLowerCase();
  return host === site || host.endsWith(`.${site}`);
}

export function receiverOf(arc: EgressArc): Receiver {
  if (isOwnHost(arc)) {
    return {
      name: arc.sourceDomain,
      own: true,
      tracking: Boolean(arc.firstPartyTracking),
      host: arc.legalParent ?? arc.asnHolder ?? null,
    };
  }
  return {
    name: arc.legalParent ?? arc.targetDomain,
    own: false,
    tracking: false,
    host: null,
  };
}

/** "own tracking" or "own server", for a connection to the site's own host. */
export function ownLabel(receiver: Receiver): string {
  return receiver.tracking ? "own tracking" : "own server";
}

/** One sentence about the site's own tracking hosts contacted before consent, if any. */
export function ownTrackingNote(dossier: DomainDossier): string | null {
  const hosts = dossier.summary.firstPartyTracking ?? [];
  if (hosts.length === 0) return null;
  const shown = hosts.slice(0, 3).join(", ");
  const more = hosts.length > 3 ? ` and ${hosts.length - 3} more` : "";
  const count =
    hosts.length === 1 ? "one of its own subdomains" : `${hosts.length} of its own subdomains`;
  return `Before consent it also sent data to ${count} named for tracking (${shown}${more}). The consent score counts them as trackers.`;
}
