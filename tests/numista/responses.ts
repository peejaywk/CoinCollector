// Hand-written, made-up Numista API responses for the adapter tests. None of this is real Numista
// data: the issuer, coins, ids, people and photo owners are invented. Each one is checked against
// Numista's published schema (./openapi-contract.ts) by the adapter tests.

export const searchByText = {
  count: 2,
  types: [
    {
      id: 900001,
      title: "1 Florin - Queen Testa I",
      object_type: { id: 1, name: "Standard circulation coins" },
      issuer: { code: "testland", name: "Republic of Testland" },
      min_year: 1950,
      max_year: 1955,
      obverse_thumbnail: "https://en.numista.com/catalogue/photos/testland/made-up-1-180.jpg",
      reverse_thumbnail: "https://en.numista.com/catalogue/photos/testland/made-up-2-180.jpg",
      category: "coin",
    },
    // A result with only the properties the schema requires.
    { id: 900002, title: "2 Florins - Queen Testa I" },
  ],
};

export const searchByReference = {
  count: 1,
  types: [
    {
      id: 900002,
      title: "2 Florins - Queen Testa I",
      issuer: { code: "testland", name: "Republic of Testland" },
      min_year: 1950,
      max_year: 1950,
    },
  ],
};

export const catalogues = {
  count: 2,
  catalogues: [
    { id: 501, code: "KM", title: "A Made-up World Coin Catalogue", author: "A. Writer", publisher: "Example Press" },
    {
      id: 502,
      code: "Tst",
      title: "Coins of Testland",
      author: "B. Author",
      publisher: "Example Press",
      isbn13: "9780000000000",
    },
  ],
};

export const florinType = {
  id: 900001,
  url: "https://en.numista.com/900001",
  title: "1 Florin - Queen Testa I",
  object_type: { id: 1, name: "Standard circulation coins" },
  issuer: { code: "testland", name: "Republic of Testland" },
  min_year: 1950,
  max_year: 1955,
  value: {
    text: "1 Florin",
    numeric_value: 1,
    currency: { id: 9001, name: "Florin", full_name: "Testland florin (1900-date)" },
  },
  ruler: [{ id: 9101, name: "Queen Testa I" }],
  demonetization: { is_demonetized: true, demonetization_date: "1971-02-15" },
  shape: "Round",
  composition: { text: "Cupronickel" },
  technique: { text: "Milled" },
  weight: 11.3,
  size: 28.5,
  thickness: 2.1,
  orientation: "coin",
  obverse: {
    engravers: ["C. Engraver"],
    description: "A made-up portrait of Queen Testa I.",
    lettering: "TESTA I REGINA",
    picture: "https://en.numista.com/catalogue/photos/testland/made-up-1-original.jpg",
    thumbnail: "https://en.numista.com/catalogue/photos/testland/made-up-1-180.jpg",
    picture_copyright: "Example Coin Photos",
    picture_copyright_url: "https://photos.example.com",
    picture_license_name: "CC BY-NC-SA",
    picture_license_url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
  },
  reverse: {
    description: "A made-up shield.",
    picture: "https://en.numista.com/catalogue/photos/testland/made-up-2-original.jpg",
    thumbnail: "https://en.numista.com/catalogue/photos/testland/made-up-2-180.jpg",
    picture_copyright: "Example Coin Photos",
  },
  edge: { description: "Reeded" },
  mints: [{ id: 9201, name: "Testland State Mint" }],
  comments: "<p>Made-up comments.</p>",
  tags: ["Shield"],
  references: [{ catalogue: { id: 501, code: "KM" }, number: "12" }],
  category: "coin",
  type: "Standard circulation coin",
};

/** A Type with only the properties the schema requires, plus a zero weight Numista sometimes gives. */
export const bareType = { id: 900003, title: "1 Shilling - King Mock II", weight: 0 };

export const florinIssues = [
  {
    id: 7001,
    is_dated: true,
    year: 1950,
    gregorian_year: 1950,
    mintage: 1200000,
    references: [{ catalogue: { id: 501, code: "KM" }, number: "12" }],
  },
  // Dated in another calendar: the Gregorian year is the one kept.
  { id: 7002, is_dated: true, year: 1369, gregorian_year: 1950, mint_letter: "T", comment: "Proof only" },
  { id: 7003, is_dated: false, min_year: 1952, max_year: 1955, comment: "Undated" },
  // Only the required id.
  { id: 7004 },
];

export const errorBody = { error_message: "A made-up error message." };
