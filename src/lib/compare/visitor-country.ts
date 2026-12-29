"use client";

import { useSyncExternalStore } from "react";

import { BTS_COUNTRIES, COUNTRY_COOKIE, GEO_COOKIE, countryName, normalizeCountry } from "@/lib/compare/bts";

const readCookie = (name: string) => document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))?.[1] ?? null;
const CHANGED = "vt-country-change";

const subscribeCountryChange = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
};
const getVisitorCountry = () => normalizeCountry(readCookie(COUNTRY_COOKIE) ?? readCookie(GEO_COOKIE));

/** The visitor's country: saved choice, else the IP guess middleware stored, else XX. Null during SSR. */
export function useVisitorCountry(): string | null {
  return useSyncExternalStore(subscribeCountryChange, getVisitorCountry, () => null);
}

/** Saves the choice in a cookie, where it wins over the IP guess. */
export function saveVisitorCountry(country: string) {
  document.cookie = `${COUNTRY_COOKIE}=${country}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event(CHANGED));
}

export const COUNTRY_OPTIONS = [...BTS_COUNTRIES].sort((a, b) => countryName(a).localeCompare(countryName(b)));
