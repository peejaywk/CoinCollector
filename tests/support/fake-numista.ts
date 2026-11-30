// An in-memory stand-in for the Numista gateway, loaded by each test with made-up Types.
import {
  NumistaTypeNotFound,
  NumistaUnknownCatalogue,
  SEARCH_PAGE_SIZE,
  type NumistaGateway,
  type NumistaIssue,
  type NumistaSearch,
  type NumistaType,
} from "@/numista/gateway";

type Reference = { catalogue: string; number: string };
type Entry = { type: NumistaType; issues: NumistaIssue[]; references: Reference[] };

export class FakeNumista implements NumistaGateway {
  private entries = new Map<number, Entry>();
  private failure: Error | null = null;
  /** Every call made, e.g. "getType 1001", to check what an action cost in quota. */
  readonly calls: string[] = [];

  /** Adds a made-up Type. Only `numistaId` and `title` are needed; the rest has dull defaults. */
  add(type: Partial<NumistaType> & Pick<NumistaType, "numistaId" | "title">, issues: NumistaIssue[] = [], references: Reference[] = []) {
    this.entries.set(type.numistaId, {
      type: {
        issuer: "Republic of Testland",
        denomination: null,
        yearFrom: null,
        yearTo: null,
        composition: null,
        weightGrams: null,
        diameterMm: null,
        thicknessMm: null,
        shape: null,
        obverse: null,
        reverse: null,
        ...type,
      },
      issues,
      references,
    });
    return this;
  }

  /** Every call fails with this error until `recover()`. */
  failWith(error: Error) {
    this.failure = error;
  }

  recover() {
    this.failure = null;
  }

  async searchTypes(search: NumistaSearch) {
    this.record("searchTypes", JSON.stringify(search));
    const all = [...this.entries.values()];
    let found: Entry[];
    if ("text" in search) {
      const words = search.text.toLowerCase().split(/\s+/).filter(Boolean);
      found = all.filter(({ type }) => {
        const haystack = `${type.title} ${type.issuer ?? ""}`.toLowerCase();
        return words.every((word) => haystack.includes(word));
      });
    } else {
      const code = search.catalogue.toUpperCase();
      if (!all.some((e) => e.references.some((r) => r.catalogue.toUpperCase() === code))) {
        throw new NumistaUnknownCatalogue(search.catalogue);
      }
      found = all.filter((e) => e.references.some((r) => r.catalogue.toUpperCase() === code && r.number === search.number));
    }
    const page = search.page ?? 1;
    return {
      total: found.length,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      types: found.slice((page - 1) * SEARCH_PAGE_SIZE, page * SEARCH_PAGE_SIZE).map(({ type }) => ({
        numistaId: type.numistaId,
        title: type.title,
        issuer: type.issuer,
        yearFrom: type.yearFrom,
        yearTo: type.yearTo,
        thumbnailUrl: type.obverse?.thumbnailUrl ?? null,
      })),
    };
  }

  async getType(numistaId: number) {
    this.record("getType", String(numistaId));
    return structuredClone(this.entry(numistaId).type);
  }

  async getIssues(numistaId: number) {
    this.record("getIssues", String(numistaId));
    return structuredClone(this.entry(numistaId).issues);
  }

  private record(method: string, argument: string) {
    this.calls.push(`${method} ${argument}`);
    if (this.failure) throw this.failure;
  }

  private entry(numistaId: number) {
    const entry = this.entries.get(numistaId);
    if (!entry) throw new NumistaTypeNotFound(numistaId);
    return entry;
  }
}
