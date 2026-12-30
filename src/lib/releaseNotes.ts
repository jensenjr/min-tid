/**
 * "Nytt i versionen" in Mer → Om appen: 1–3 short lines per release, newest
 * first, from 1.0.0 on. The full history is CHANGELOG.md (CHANGELOG_URL).
 *
 * Every bump adds an entry here next to its CHANGELOG section; a test checks
 * that package.json's version is the first entry and that every stable
 * CHANGELOG version from 1.0.0 has one, with the same date.
 */
export type ReleaseNote = { version: string; date: string; notes: string[] };

/** The default branch, which is deployed (see CLAUDE.md → Deployment). */
export const CHANGELOG_URL = "https://github.com/jensenjr/min-tid/blob/main/CHANGELOG.md";

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "1.14.1",
    date: "2026-12-30",
    notes: ["Ange tid går att använda när du är instämplad: starttiden är ifylld, ange sluttid."],
  },
  {
    version: "1.14.0",
    date: "2026-12-30",
    notes: [
      "Knappen Enligt schema på Idag heter nu Ange tid: schemats tider är ifyllda, tryck Spara så är dagen klar.",
      "Start och stopp ligger bredvid varandra och har varsitt kryss för att rensa.",
    ],
  },
  {
    version: "1.13.0",
    date: "2026-12-30",
    notes: ["Spara resor du gör ofta som resmål och utgifter som återkommer, under Mer."],
  },
  {
    version: "1.12.0",
    date: "2026-12-30",
    notes: [
      "Från 2027 är röda dagar lediga av sig själva, liksom midsommarafton, julafton och nyårsafton.",
    ],
  },
  {
    version: "1.11.0",
    date: "2026-12-22",
    notes: [
      "Synken skriver inte längre över nyare tider från en annan enhet.",
      "Överlappande pass räknas bara en gång, och du varnas så att du kan rätta dem.",
      "Ställ in friskvård per vecka: den täcker tid som saknas men ger aldrig plusflex.",
    ],
  },
  {
    version: "1.10.2",
    date: "2026-12-08",
    notes: [
      "Rapportens text har nu Resor och Utlägg under egna rubriker, bra som underlag för reseräkning.",
    ],
  },
  {
    version: "1.10.1",
    date: "2026-12-08",
    notes: [
      "Pillen uppe till höger (LIVE / SYNKA) synkar nu direkt när du trycker på den, som Hämta nu. Smidigt i appen på hemskärmen.",
    ],
  },
  {
    version: "1.10.0",
    date: "2026-12-07",
    notes: [
      "Idag har nu tre knappar bredvid varandra: Stämpla in, Enligt schema och Stämpla ut. Du behöver inte längre välja Stämplare eller Justerare.",
      "Stämpla ut utan att ha stämplat in frågar När började du? (schemats start är förvald).",
      "Flexibel starttid är fast en timme och inställningen är borttagen.",
    ],
  },
  {
    version: "1.9.1",
    date: "2026-12-04",
    notes: [
      "Justera dag utgår nu från dina stämplade tider. Lägg bara till lunchen under Rast, så behåller du start och slut.",
    ],
  },
  {
    version: "1.9.0",
    date: "2026-12-02",
    notes: ["Det finns nu en användarmanual med bilder som uppdateras när appen ändras."],
  },
  {
    version: "1.8.0",
    date: "2026-12-02",
    notes: [
      "Varannan vecka (och längre rotationer) kan nu väljas direkt när du sätter upp schemat i onboarding.",
      "Lägg till utlägg direkt från Idag, och restid om den är aktiverad.",
      "Restid är valfri: slå på Aktivera restid under Mer → Restid. Läs på om reglerna först.",
    ],
  },
  {
    version: "1.7.1",
    date: "2026-12-02",
    notes: [
      "Valen Stämplare och Justerare visar nu riktiga ikoner i stället för ikonnamn som text.",
    ],
  },
  {
    version: "1.7.0",
    date: "2026-12-01",
    notes: [
      "Glömde checka in? Tryck på Glömde checka in – checka ut nu på Idag. Passet räknas från schemats start till nu.",
      "Justerare har en liten Stämpla ut nu under Enligt schema, så du slipper skriva tider när du går tidigare eller jobbar över.",
    ],
  },
  {
    version: "1.6.1",
    date: "2026-12-01",
    notes: ["Uppstädning under huven av Flexibel starttid. Inget ändras för dig."],
  },
  {
    version: "1.6.0",
    date: "2026-12-01",
    notes: [
      "Flexibel starttid: välj hur långt från schemats start du kan checka in utan fråga. Utanför det frågar appen om du vill sätta starttid.",
      "Finns i onboarding och under Mer → Flexibel starttid. Nya användare får ±1 timme, befintliga Fråga aldrig.",
    ],
  },
  {
    version: "1.5.10",
    date: "2026-12-01",
    notes: [
      "Välj dagar eller period sitter nu i kalendern; Shift + klick väljer en period och perioder går att skriva in.",
      "Den som driftar appen kan sätta ett lösenord framför den. Tre felaktiga försök ger en spärr som blir längre för varje gång.",
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-01",
    notes: [
      "Nytt utseende: riktiga ikoner i stället för emoji, typsnittet Familjen Grotesk och lugnare lådor.",
      "Kalendern visar röda dagar och veckonummer.",
      "På dator och stora telefoner ligger kalendern under Idag.",
    ],
  },
  {
    version: "1.4.0",
    date: "2026-11-19",
    notes: [
      "Rastregel under Mer → Frånvaroregler: minst 30 min rast per 5 h arbete i följd, räknas efter 3 h. Av som standard.",
      "Är rasten för kort dras det som fattas; korta pauser räknas inte ihop.",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-11-04",
    notes: [
      "Välj om du är Stämplare eller Justerare, i onboardingen och under Mer → Hur du rapporterar.",
      "Startsidan anpassar sig: en stor in/ut-knapp eller en stor Enligt schema-knapp, med den andra som mindre knapp.",
    ],
  },
  {
    version: "1.2.1",
    date: "2026-11-02",
    notes: [
      "Säkrare: typsnittet hämtas inte längre från Google och inloggningen spärras efter upprepade felförsök.",
      "Servern skickar säkerhetsheaders och körs inte som administratör.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-02",
    notes: [
      "Välj flera dagar i kalendern och sätt OK, sjuk, VAB, semester eller flex på alla på en gång.",
      "Månaden låses först när alla dagar är genomgångna. Flexsaldot kan justeras manuellt.",
      "Ljust/mörkt-knapp i sidhuvudet och en kalender som fyller skärmen på datorn.",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-11-02",
    notes: [
      "Mörkt läge som följer enheten, och fem färgteman under Mer → Utseende.",
      "Bättre på datorn: sidomeny, bredare innehåll och dialogrutor i stället för blad.",
      "Om appen visar nu vad som är nytt i varje version.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-10-14",
    notes: [
      "Omarbetad app: flikarna Idag, Kalender, Rapport och Mer, och rapportering Enligt schema eller med stämpling.",
      "Rättad flexberäkning, roterande scheman, semestersaldo och restid.",
      "Krypterad synk mellan enheter, Excel-import och -export, och ett demoläge.",
    ],
  },
];

/** "2 nov. 2026" */
export function fmtReleaseDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("sv-SE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
