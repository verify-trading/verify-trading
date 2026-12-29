import { countryName, normalizeCountry } from "@/lib/compare/bts";

/**
 * Which countries each prop firm says it does not accept, copied from the firm's own page.
 * Used for "Can traders in Germany join FTMO?" and given to Ask so the answer matches.
 * Lists change: an entry stops being used MAX_AGE_DAYS after it was read, until someone re-reads it.
 */
type Access = {
  source: string;
  checkedAt: string;
  /** Codes from our country list that the firm refuses. */
  restricted: string[];
  /** The firm's own list, for countries we don't have in the picker. */
  fullList: string;
  /** Accepted, but not in the normal way. */
  conditions?: Record<string, string>;
};
const MAX_AGE_DAYS = 90;

const ACCESS: Record<string, Access> = {
  FTMO: {
    source: "https://ftmo.com/en/faq/who-can-join-ftmo/",
    checkedAt: "2026-12-29",
    restricted: ["ID"],
    fullList:
      "FTMO CFDs, by residence: Afghanistan, Anguilla, Antarctica, Antigua and Barbuda, Belarus, Belize, Bhutan, Bouvet Island, Burundi, Cape Verde, Central African Republic, Chad, Comoros, Congo (Republic), Cook Islands, Cuba, Djibouti, Dominica, Equatorial Guinea, Eritrea, Eswatini, Fiji, Gabon, Gambia, Grenada, Guinea, Guinea-Bissau, Holy See, Indonesia, Iraq, Kazakhstan, Kiribati, Kosovo, Kyrgyzstan, Lesotho, Liberia, Malawi, Mali, Marshall Islands, Mauritania, Micronesia, Nauru, Niger, Niue, Papua New Guinea, Russian Federation, Saint Barthélemy, Saint Kitts and Nevis, Saint Lucia, Saint Vincent and the Grenadines, Samoa, San Marino, Sao Tome and Principe, Seychelles, Sierra Leone, Solomon Islands, Somalia, South Sudan, Sudan, Suriname, Tajikistan, Timor-Leste, Tokelau, Tonga, Turkmenistan, Tuvalu, Uzbekistan, Vanuatu, Venezuela, Western Sahara, and the Crimea, Sevastopol, Donetsk, Kherson, Luhansk and Zaporizhzhia regions of Ukraine. Also nationals and residents of Iran, Syria, Myanmar and North Korea.",
    conditions: {
      AU: "Served through FTMO's Australian affiliate at ftmo.com/au.",
      US: "Served through FTMO's US affiliate at ftmo.oanda.com.",
    },
  },
  FundedNext: {
    source: "https://help.fundednext.com/en/articles/8020080-are-any-countries-restricted-on-fundednext-cfds",
    checkedAt: "2026-12-29",
    restricted: ["MY", "VN"],
    fullList:
      "CFD accounts, residents and citizens: Bangladesh, Myanmar, Belarus, North Korea, Syria, Grenada, Chad, Malaysia, Belize, Antigua and Barbuda, Cape Verde, Tuvalu, Vietnam, Bouvet Island, Burundi, Cook Islands, Eritrea, Comoros, Sri Lanka, Fiji.",
    conditions: { US: "MetaTrader 4 and 5 are not available to US clients, so accounts that only run on MT5 are not offered." },
  },
  "Alpha Capital Group": {
    source: "https://help.alphacapitalgroup.uk/en/articles/8775575-countries-with-limitations",
    checkedAt: "2026-12-29",
    restricted: ["VN"],
    fullList:
      "Nationals and residents: Afghanistan, Belarus, Burundi, Central African Republic, Chad, Democratic Republic of the Congo, Republic of Congo, Cuba, Eritrea, Iran, Iraq, Libya, Myanmar, North Korea, Russia, Somalia, South Sudan, Sudan, Syria, Venezuela, Vietnam, Yemen, and the Crimea, Donetsk, Kherson, Luhansk and Zaporizhzhia regions of Ukraine.",
    conditions: { US: "MetaTrader 5 is not available to US residents and cTrader takes no new US customers; DXtrade and TradeLocker are available." },
  },
  The5ers: {
    source: "https://the5ers.com/terms-and-conditions/",
    checkedAt: "2026-12-29",
    restricted: ["IL"],
    fullList:
      "Afghanistan, Belarus, Bosnia and Herzegovina, Burundi, Central African Republic, Cuba, Congo Republic, Crimea, Democratic Republic of Congo, Eritrea, Guinea, Guinea-Bissau, Iraq, Iran, Israel, Laos, Lebanon, Liberia, Libya, Myanmar, North Korea, Palestinian Territory, Papua New Guinea, Russia, South Sudan, Sudan, Somalia, Syria, Vanuatu, Venezuela, Yemen. The firm says the list is not exhaustive.",
    conditions: { US: "MetaQuotes platforms (MetaTrader) may not be used by US residents." },
  },
  "Blue Guardian": {
    source: "https://blueguardian.com/faq/articles/18426607-who-can-sign-up-age-and-restricted-countries",
    checkedAt: "2026-12-29",
    restricted: ["VN"],
    fullList:
      "CFD accounts, by residence: Afghanistan, Albania, Algeria, Cuba, Iran, Jordan, Libya, Myanmar, North Korea, Philippines, Senegal, Syria, Vietnam. Futures accounts, by residence: Afghanistan, Albania, Algeria, Andorra, Angola, Bahamas, Barbados, Belarus, Bosnia and Herzegovina, Botswana, Bulgaria, Myanmar, Burundi, Cambodia, Central African Republic, Côte d'Ivoire, Crimea, Cuba, Democratic Republic of Congo, Ecuador, Ethiopia, Ghana, Iceland, Indonesia, Iran, Iraq, Israel, Jamaica, Kosovo, Laos, Lebanon, Liberia, Libya, Malaysia, Mauritius, Mongolia, Montenegro, Morocco, Nicaragua, North Korea, Pakistan, Panama, Papua New Guinea, Russia, Somalia, South Sudan, Sri Lanka, Sudan, Syria, Trinidad and Tobago, Tunisia, Turkey, Uganda, Ukraine, Venezuela, Vietnam, Yemen, Zimbabwe. Also any country on OFAC's sanctions list.",
    conditions: {
      ...Object.fromEntries(["BG", "GH", "ID", "IL", "IS", "MY", "TR"].map((code) => [code, "CFD accounts only: futures accounts are not offered to residents."])),
      PH: "Futures accounts only: CFD accounts are not offered to residents.",
    },
  },
  "City Traders Imperium": {
    source: "https://citytradersimperium.com/terms-conditions-of-service/",
    checkedAt: "2026-12-29",
    restricted: [],
    fullList: "Nationals and residents: North Korea, Iran, Syria, Cuba, Russia, and anyone under international sanctions.",
  },
};

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const BY_KEY = new Map(Object.entries(ACCESS).map(([name, access]) => [key(name), access]));

/** What the firm's own page says about one country, or null when we have no recent copy. */
export function propFirmAccess(name: string, country: string | null | undefined, now = Date.now()) {
  const access = BY_KEY.get(key(name));
  if (!access || now - Date.parse(access.checkedAt) > MAX_AGE_DAYS * 86_400_000) return null;
  const code = normalizeCountry(country);
  return {
    country: code === "XX" ? "unknown" : `${countryName(code)} (${code})`,
    status: code === "XX" ? "COUNTRY_UNKNOWN" : access.restricted.includes(code) ? "NOT_ACCEPTED" : access.conditions?.[code] ? "ACCEPTED_WITH_CONDITIONS" : "NOT_ON_RESTRICTED_LIST",
    conditions: access.conditions?.[code] ?? null,
    firmsRestrictedList: access.fullList,
    source: access.source,
    checkedAt: access.checkedAt,
  } as const;
}
