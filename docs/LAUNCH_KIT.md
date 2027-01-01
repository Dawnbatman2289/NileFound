# NileFound — Campus Launch Kit (Nile University of Nigeria, Abuja)

Ready-to-use copy for launching **NileFound** in student WhatsApp groups, pitching Campus Security / Student Affairs, verifying unconfirmed campus details, and sharing reunion wins.

> **Live URL:** `https://nilefound.ai.studio` *(replace with your custom domain if you add one later)*
> **Printable A4 QR Poster:** Open [`docs/campus-qr-poster.html`](./campus-qr-poster.html) in any browser and click **Print / Save as PDF (A4)** (or press **Ctrl+P / Cmd+P**). Works completely offline.

---

## 1. Student & Faculty WhatsApp Launch Copy

### Short Version (Department / Level WhatsApp Groups)
> **Lost or found something on campus?**
>
> Instead of lost items getting buried in 200 WhatsApp messages, we built **NileFound** — a private, `@nileuniversity.edu.ng`-only Lost & Found notice board for Nile University.
>
> - Post lost or found items in 30 seconds (up to 3 photos, zero Student ID photos for privacy)
> - Secret verification question so only the real owner can claim it
> - Private handover chat — no need to drop your phone number publicly
> - Share any item straight back to WhatsApp with 1 tap
>
> Check it out / bookmark it here:
> https://nilefound.ai.studio
>
> *(Sign in with your `@nileuniversity.edu.ng` email — built by a Nile student, free for everyone.)*

### Reply Template (When Someone Posts a Lost/Found Item in a Group Chat)
> I just logged this on **NileFound** so it doesn't get buried in chat — anyone with a `@nileuniversity.edu.ng` email can view or claim it here:
> `https://nilefound.ai.studio/item/<ITEM_ID>`

---

## 2. Campus Security / Student Affairs Desk Pitch

Use this when meeting the **Main Gate Security Post**, **Prof. Yusuf M. Karodia Library Desk**, or **Student Affairs Office** to seed initial unclaimed items and onboard 1–2 officers:

> **Subject:** Pilot Proposal — NileFound (Private Campus Lost & Found Desk for Nile University)
>
> Good day,
>
> I'm a student at Nile University and I built **NileFound** (`https://nilefound.ai.studio`), a free, privacy-first Lost & Found web app restricted strictly to verified `@nileuniversity.edu.ng` accounts.
>
> **How it helps Campus Security & Student Affairs:**
> - **Faster reunions, fewer walk-ins:** Students can check online if a calculator, charger, keys, or Student ID has been turned in before queuing at the desk.
> - **Built-in Student ID protection:** Photos of Student ID cards are strictly blocked by the app and database rules; found IDs default directly to Main Gate Security Post custody.
> - **Officer Rapid Intake Desk:** Desk officers get 1-tap **`+ Log Found Item`** and **`+ Log Lost Report`** intake with quick presets, auto-generated reference codes (`NF-YYYY-XXXX`), staff-only shelf/bin & walk-in contact records, **Direct Desk Handover**, and **printable bag tags / handover receipts** with offline QR codes (zero PII printed on bag tags by default).
> - **Accountability & Shift Handover:** Includes drop-off custody confirmation, claim verification, an **immutable Audit Log** (exportable to CSV), and a PII-free **Shift Handover Summary** ready to copy or share on WhatsApp.
> - **Zero cost:** Runs on Firebase's free Spark tier ($0) with no installation required (works on any phone browser, with dark mode and offline fallbacks).
>
> **Simple 2-week pilot ask:**
> 1. Let us log 5–10 currently unclaimed items from the desk using `+ Log Found Item` (and print bag tags) so students see real items immediately.
> 2. Assign 1–2 desk officers a `Security` staff role to test logging found/lost walk-ins and confirming handovers.
>
> Happy to do a 5-minute live demo at the desk anytime this week.

---

## 3. 10-Minute On-Campus Verification Checklist

Before running a wider campus announcement, confirm these public-web-unverified items directly on campus and update `src/config/locations.ts` / desk copy if needed:

- [ ] **Hostel hall names (`nests.nileuniversity.edu.ng`)**: Confirm the exact active names of the 4 halls in Moat Haven Estate and Victoria Falls Estate — especially **`Red Volta Hostel`**, **`Blue Nile Hostel`**, **`Orange Hostel`** (currently kept as `legacy_unverified`), and **`Block C Girls' Hostel`** (distinct from Block C / Nile House).
- [ ] **`Block F = Ubangi House` signage**: Confirm on-campus building signage explicitly labels Ubangi House as Block F.
- [ ] **Student Affairs exact building & room**: Confirm whether Student Affairs / Dean of Students sits in **Nile House** or **Student Centre** (public docs place Student Services in Student Centre and VC/Registrar/ICT in Nile House).
- [ ] **Official desk email & operating hours**: Confirm the official Lost & Found / Student Affairs email (check against `studentaffairs@nileuniversity.edu.ng` vs `info@nileuniversity.edu.ng`) and verified Mon–Fri + weekend pickup hours for Main Gate Security, **Prof. Yusuf M. Karodia Library Desk**, and Student Affairs.
- [ ] **Secondary Gate Security drop-off policy**: Confirm whether the Secondary Gate Security Post accepts Lost & Found drop-offs before adding it as a 6th `HoldingLocation` (requires updating `firestore.rules`).
- [ ] **New/worship building labels**: Confirm the physical building hosting **Nile University Business School** and the exact campus **Mosque** name/location.

---

## 4. Reunion Win Post Template (Phase 2 Social Proof)

Share these (anonymized — no student names or matric numbers!) whenever an item is reunited:

> **NileFound Reunion Win**
> A **[item category, e.g. Casio scientific calculator / HP charger]** lost near **[building, e.g. Ubangi House (Block F) or Prof. Yusuf M. Karodia Library]** was just reunited with its owner in **[X hours]** through NileFound!
>
> Missing something on campus or found an item? Post or check the live board (verified `@nileuniversity.edu.ng` only):
> https://nilefound.ai.studio
