"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { countryName } from "@/lib/compare/bts";
import { COUNTRY_OPTIONS } from "@/lib/compare/visitor-country";

const CODES = ["XX", ...COUNTRY_OPTIONS];

/** Opens the long list at the current choice. Moves the list only, never the page. */
function showSelected(item: HTMLElement | null) {
  const list = item?.closest<HTMLElement>("[role=menu]");
  if (!item || !list) return;
  // The menu gets its final height a frame after it mounts; before that there is nothing to scroll.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      list.scrollTop = item.offsetTop - list.clientHeight / 2;
    }),
  );
}

/** Country list in the Markets dropdown style. `children` is the button that opens it; typing jumps to a country. */
export function CountryMenu({ country, onChange, side = "bottom", children }: {
  country: string;
  onChange: (code: string) => void;
  side?: "top" | "bottom";
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{children}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          side={side}
          sideOffset={6}
          collisionPadding={12}
          className="ask-scrollbar z-50 max-h-[min(18rem,var(--radix-dropdown-menu-content-available-height))] w-60 overflow-y-auto overscroll-contain rounded-xl border border-white/[0.08] bg-[#11143f] p-1 shadow-2xl shadow-black/40"
        >
          <DropdownMenu.RadioGroup value={country} onValueChange={onChange}>
            {CODES.map((code) => (
              <DropdownMenu.RadioItem
                key={code}
                value={code}
                ref={code === country ? showSelected : undefined}
                className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-[var(--vt-muted)] outline-none transition-colors data-[highlighted]:bg-white/[0.06] data-[highlighted]:text-white data-[state=checked]:bg-[var(--vt-coral)]/15 data-[state=checked]:text-white"
              >
                {countryName(code)}
                <DropdownMenu.ItemIndicator>
                  <Check className="size-4 text-[var(--vt-coral)]" aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
