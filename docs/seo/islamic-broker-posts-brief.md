# Islamic broker blog posts: brief for review

Requested by Khalifah, 2 Jan 2027. **Draft for review only; nothing here is live.** Once titles, metas and outlines are approved, the full posts will be written into `src/lib/blog/posts-more.ts` in this PR, and this brief will then be deleted.

## The core message (in all three posts)

> Just because a broker advertises an Islamic trading account doesn't automatically mean it is Sharia-compliant, regulated or trustworthy.

Each post treats these as **three separate checks**:

| Question | Who answers it | How a reader checks it |
|---|---|---|
| Is it Sharia-compliant? | Scholars and standard setters (AAOIFI, IIFA), not the broker and not verify.trading | Read what the scholars say, and ask the broker who certified the account |
| Is it regulated? | The regulator | The regulator's own register and warning list |
| Is it trustworthy? | The evidence on record | The verify.trading verdict and score |

## House rules for these posts

- Scholars only: we quote AAOIFI, the International Islamic Fiqh Academy, the General Iftaa' Department of Jordan and SeekersGuidance. verify.trading never rules halal or haram. Each post says it is not a fatwa.
- No signals and no broker recommendations. We don't publish a "best Islamic brokers" list; we link to the register so readers can check any broker themselves.
- Answer-first: a short answer box at the top, and FAQ + FAQPage schema that matches the on-page text word for word. Article schema is fine here because these are /blog posts.
- Every fact gets a clickable source in a Sources section at the end, the same as the halal and India posts.

## Keyword ownership (no cannibalisation)

| Page | Owns | Must not target |
|---|---|---|
| /blog/is-forex-trading-halal (live) | is forex trading halal / haram | broker checks, account mechanics |
| Post 1 (new) | swap-free account, islamic account meaning, islamic vs standard account, swap-free fees | the halal ruling itself |
| Post 2 (new) | are islamic forex brokers sharia compliant, sharia compliant forex broker, halal forex broker | is forex halal, how-to steps |
| Post 3 (new) | how to verify an islamic forex broker, islamic broker scam, is my islamic broker legit | the general scam-check (owned by /blog/how-to-tell-a-scam-broker-from-a-real-one) |

Post 3 links to the general scam-broker post for the basics and only covers steps that are specific to Islamic accounts.

---

## Post 1: How Islamic and swap-free accounts work

- **URL:** /blog/how-islamic-swap-free-accounts-work
- **SEO title (54):** How Islamic Swap-Free Accounts Work and What They Cost
- **H1:** How Islamic and swap-free trading accounts work
- **Meta (153):** How a swap-free Islamic account works: what replaces the swap, the admin fees and spreads it can add, and the account terms to check before you open one.
- **Length:** ~1,000 words + FAQ

**Outline**

1. **Quick answer.** A swap-free account removes the overnight interest (swap) on positions held past rollover. The broker usually recovers that cost another way: a fixed admin or holding fee, a wider spread, or a commission. Leverage, regulation and the broker itself don't change.
2. **What a swap is and why Muslim traders want it removed.** Rollover interest and riba, in one paragraph, with a link to /glossary/swap. For the scholars' wider view, link to the halal post instead of repeating it.
3. **The five mechanics to look for in the terms.**
   - No swap charged or paid
   - The replacement charge: an admin fee per lot per night, often starting after a grace period of a few days
   - Spread or commission differences against the standard account
   - Instrument limits (some pairs, indices or crypto CFDs are excluded or charged differently)
   - The broker's right to remove Islamic status or convert the account if it suspects abuse, such as carry trading
4. **Table: standard vs Islamic account.** Swap, overnight cost, spreads, eligibility and proof, leverage (same), regulator (same), client money protection (same entity = same protection).
5. **What swap-free really costs: a worked example.** A clearly labelled illustration (made-up round numbers, not any real broker) showing a 1-lot trade held 10 nights: swap vs a grace period plus a per-night admin fee. The point: "no swap" does not mean "no overnight cost".
6. **Where the real terms are.** The client agreement and the fee schedule, not the marketing page. What to screenshot before opening the account.
7. **What swap-free doesn't change.** It does not change regulation, leverage or counterparty risk, and several scholars say it doesn't settle the halal question either. Two sentences, then a link to the halal post and to Post 2.
8. **Check the broker, not just the account.** CTA to /verify and /compare/brokers.
9. **FAQ (5).** What is a swap-free account? / Is an Islamic account the same as a swap-free account? / Do Islamic accounts have hidden fees? / Can non-Muslims open a swap-free account? / Does a swap-free account make trading halal? (The answer repeats the scholar view and links out, without a ruling.)

**Sources to cite:** the Islamic account terms pages of 2 or 3 brokers that are already on the register (used as examples of real terms, checked on the day of writing), plus the IIFA and SeekersGuidance links already used in the halal post.

**Internal links:** /glossary/swap, /glossary/spread, /blog/is-forex-trading-halal, Post 2, Post 3, /verify, /compare/brokers.

---

## Post 2: Are all Islamic forex brokers Sharia-compliant?

- **URL:** /blog/are-islamic-forex-brokers-sharia-compliant
- **SEO title (50):** Are Islamic Forex Brokers Really Sharia-Compliant?
- **H1:** Are all Islamic forex brokers genuinely Sharia-compliant?
- **Meta (147):** An Islamic account is a label, not a certificate. What Sharia compliance would require, who certifies it, and why it says nothing about regulation.
- **Length:** ~1,100 words + FAQ

**Outline**

1. **Quick answer.** No, not automatically. "Islamic account" is a product name chosen by the broker. Forex regulators such as the FCA, CySEC or ASIC license the firm, not its Sharia claims, and many scholars say that removing the swap alone is not enough.
2. **What Sharia compliance would need, according to the standard setters.** AAOIFI Shari'ah Standard No. 1 (Trading in Currencies): spot exchange, taking possession before the parties separate, no deferral clause, no forwards or futures, and no trading beyond your own money on the institution's credit. IIFA Resolution 102 (5/11). All quoted and attributed.
3. **What a typical Islamic account actually changes.** A short table: each concern (swap, leverage, possession, deferred settlement, admin fee) against what the account changes. It links to the halal post for the full discussion instead of repeating it.
4. **Who certifies an "Islamic" account?** Some brokers publish a Sharia board opinion or certificate and many don't. What to ask for: the scholars' names, the date, which legal entity and which account it covers, and whether it is public.
5. **The verification gap: a Sharia label is not a licence.** Forex regulators license conduct, not religious compliance. (Some Muslim-majority markets, such as Malaysia's Securities Commission, do run Shariah advisory councils for capital-market products. We note this so the claim stays accurate.) Two sourced cases:
   - **SEC v. Jebara Igbara (Halal Capital LLC), Nov 2022:** more than $8m taken from members of New York's Muslim community with promises of "Quran-compliant investments", allegedly used for Ponzi-like payments and personal spending.
   - **FCA warning, HALAL-TRADES / HALALETHICS (13 Oct 2025):** an unauthorised firm using halal branding.
   - Optional third example from our own register: a broker with an Avoid or High Risk verdict that markets an Islamic account. **Needs Khalifah to confirm which records are safe to name.**
6. **Three questions, three different sources.** The table from the top of this brief.
7. **What to do next.** Link to Post 3 for the step-by-step check.
8. **FAQ (5).** Are Islamic forex accounts Sharia-compliant? / Do regulators check Islamic accounts? / What is a Sharia certificate for a broker? / Is a Sharia-certified broker automatically safe? / Does verify.trading certify brokers as halal? (No: we verify regulation and trust, and scholars decide compliance.)

**Sources:** AAOIFI SS No. 1 ([islamicfinance.com summary](https://www.islamicfinance.com/?p=4866), plus AAOIFI's own page where it can be reached), [IIFA Res. 102](https://iifa-aifi.org/en/32566.html), [SeekersGuidance on swap-free forex](https://seekersguidance.org/answers/shafii-fiqh/is-swap-free-online-forex-trading-permissible/), [SEC press release 2022-200](https://www.sec.gov/newsroom/press-releases/2022-200), [FCA warning HALAL-TRADES / HALALETHICS](https://www.fca.org.uk/news/warnings/halal-trades-halalethics).

**Internal links:** /blog/is-forex-trading-halal, Post 1, Post 3, /regulators, /methodology, /verify.

---

## Post 3: How to verify an Islamic forex broker before depositing

- **URL:** /blog/how-to-verify-an-islamic-forex-broker
- **SEO title (56):** How to Verify an Islamic Forex Broker Before You Deposit
- **H1:** How to verify an Islamic forex broker before depositing money
- **Meta (151):** A step-by-step check for Islamic forex brokers: the licensed entity, the regulator register, the swap-free terms, Sharia claims and red flags to watch.
- **Length:** ~1,100 words + FAQ, built as a numbered checklist (the format most likely to win a featured snippet)

**Outline**

1. **Quick answer.** Six checks in a numbered list, each one line.
2. **Step 1: find the exact legal entity that will hold your money.** A brand often has several entities under different regulators, and the Islamic account may be offered through a different one from the entity named on the homepage. Check the entity in the client agreement.
3. **Step 2: check that entity on the regulator's own register.** FCA, CySEC, ASIC, and for Gulf readers the DFSA and SCA, plus the IOSCO I-SCAN warnings list. Check the website domain too: the DFSA has warned about fake firms claiming DFSA permits. Links to /regulators hubs and the FCA-check post.
4. **Step 3: read the Islamic account terms.** The admin fee schedule, grace period, instrument list, eligibility proof and revocation clause (this links to Post 1).
5. **Step 4: ask who certified it.** The scholars' names, date and scope, then compare with what the standard setters say (links to Post 2 and the halal post).
6. **Step 5: look up the verify.trading verdict.** The score, regulator standing and warnings, with a CTA to /verify and /compare/brokers.
7. **Step 6: test small.** Make a small deposit, then a withdrawal, before funding the account fully.
8. **Red flags specific to halal marketing.** Guaranteed or "halal profit" returns; profit-sharing pools run by an individual; recruitment through WhatsApp, Telegram or community groups; "Quran-compliant" promises (see the Halal Capital case); no published fee schedule for the Islamic account; an offshore entity behind a big-name brand.
9. **FAQ (5).** How do I know if an Islamic broker is legit? / Which regulators should an Islamic broker have? / Can a scam broker offer an Islamic account? / What should an Islamic account agreement include? / Where can I check an Islamic broker for free?

**Sources:** [DFSA scam alert via Khaleej Times](https://www.khaleejtimes.com/uae/dubai-regulator-warns-fresh-online-scams-fake-firms-dfsa-permit), [IOSCO I-SCAN](https://www.iosco.org/i-scan/?id=41794), [SEC 2022-200](https://www.sec.gov/newsroom/press-releases/2022-200), [FCA warning list](https://www.fca.org.uk/news/warnings/halal-trades-halalethics).

**Internal links:** /verify, /compare/brokers, /regulators/fca, /regulators/cysec, /regulators/dfsa, /blog/how-to-check-if-a-broker-is-fca-regulated, /blog/how-to-tell-a-scam-broker-from-a-real-one, /blog/is-forex-trading-halal, Post 1, Post 2.

---

## Build notes

- `tests/lib/marketing/content.test.ts` caps the number of blog posts at 20, and there are 19 now. The cap goes to 25 when the posts are added.
- /regulators/dfsa and /regulators/sca-uae are currently noindex (minor regional hubs). Post 3 can still link to them. Indexing them is a separate decision, because Gulf traders are a core audience for these posts.
- Each post gets `relatedPosts` linking to the other two and the halal post, so the four pages form a cluster.
- After merge: request indexing in GSC for the three URLs.
