const categories = [
  {
    name: "Forkortelser",
    isAudio: false,
    questions: [
      { points: 100, q: "Hva står NAY for?", a: "Nav Arbeid og ytelser" },
      { points: 200, q: "Hva står Aa-registeret for?", a: "Arbeidsgiver- og arbeidstakerregisteret" },
      { points: 300, q: "Hva står ASYS for?", a: "Avviksrapporteringssystem" },
      { points: 400, q: "Hva står FREG for?", a: "Folkeregisteret" },
      { points: 500, q: "Hva står MKR-ØS for?", a: "Minimum kontroll rammeverk økonomisystem" }
    ]
  },
  {
    name: "Høytider",
    isAudio: false,
    questions: [
      { points: 100, q: "Hva er god jul på spansk?", a: "Feliz Navidad" },
      { points: 200, q: "Hva symboliserer de 4 adventslysene?", a: "Glede, håp, lengsel, fred" },
      { points: 300, q: "Hanukkah er en jødisk høytid på 8 dager. Hvilken dag av Hanukkah er vi på i dag?", a: "6/8" },
      { points: 400, q: "Hvor mange milliarder avspillinger har Mariah Careys store julehit «All I Want for Christmas»? Godkjent avvik: 0,3 milliarder.", a: "Ca. 2,6 milliarder avspillinger (2,3 til 2,9 milliarder godtas)." },
      { points: 500, q: "Hvor mange språk har serien Jul i Svingen blitt dubbet til?", a: "5: nederlandsk, dansk, svensk, finsk og færøysk" }
    ]
  },
  {
    name: "TV, film og musikaler",
    isAudio: false,
    questions: [
      { points: 100, q: "", a: "" },
      { points: 200, q: "Hvilken figur skjulte Lars Vaular seg bak i årets Maskorama?", a: "Pinnsvinet" },
      { points: 300, q: "I hvilken sesong av SKAM ble Delaras versjon av «Gunerius» brukt?", a: "Sesong 4" },
      { points: 400, q: "", a: "" },
      { points: 500, q: "Hvilken skurk er det som synger her? (Ond trollmann)", a: "Saruman (Ringenes Herre)" }
    ]
  },
  {
    name: "Mat (musikk)",
    isAudio: true,
    questions: [
      { points: 100, q: "Hvilken sang er dette?", a: "Tequila", spotify: "020XZ8mDVjzbnmvjL6GKls" },
      { points: 200, q: "Hvilken sang er dette?", a: "Apple av Charli xcx", spotify: "19RybK6XDbAVpcdxSbZL1o" },
      { points: 300, q: "Hvem synger her?", a: "Bakergutten til Baker Harepus fra Hakkebakkeskogen", spotify: "4TgThKXEWRGm4gz0r93y1n" },
      { points: 400, q: "Hvilket band er dette?", a: "Pikekyss", spotify: "4nBxBHVeZ6TRLnjZTGl0On" },
      { points: 500, q: "Hvilken sang er dette?", a: "Chop Suey av System of a Down", spotify: "2DlHlPMa4M17kufBvI2lEN" }
    ]
  },
  {
    name: "Farger (musikk)",
    isAudio: true,
    questions: [
      { points: 100, q: "Hvilket band er dette?", a: "Pink Floyd", spotify: "2ctvdKmETyOzPb2GiJJT53" },
      { points: 200, q: "Hvilket band er dette?", a: "Green Day", spotify: "3IVRacQwKGORqcxNEPMXlA" },
      { points: 300, q: "Hvilken gruppe er dette?", a: "Black Eyed Peas", spotify: "4kLLWz7srcuLKA7Et40PQR" },
      { points: 400, q: "Hvilket band er dette?", a: "Yellowroots", spotify: "12PBy2dCAPCd3hQ9aksHwJ" },
      { points: 500, q: "Hvilket band er dette?", a: "Deep Purple", spotify: "5MMnwYs0hIxkENRsbkWJ2G" }
    ]
  },
  {
    name: "Geoguessr",
    isAudio: false,
    questions: [
      { points: 100, q: "Hvilket sted viser bildet på arket?", a: "Helsfyr, Oslo" },
      { points: 200, q: "Hvilket sted viser bildet på arket?", a: "Madrid, Spania" },
      { points: 300, q: "Hvilket sted viser bildet på arket?", a: "Praha, Tsjekkia" },
      { points: 400, q: "Hvilket sted viser bildet på arket?", a: "Kraków, Polen" },
      { points: 500, q: "Hvilket sted viser bildet på arket?", a: "Budapest, Ungarn" }
    ]
  },
  {
    name: "Norske oppfinnelser",
    isAudio: false,
    questions: [
      { points: 100, q: "Thor Bjørklund patenterte dette kjøkkenredskapet i 1925.", a: "Ostehøvelen" },
      { points: 200, q: "Johan Vaaler fikk patent på denne kontorklassikeren.", a: "Binders" },
      { points: 300, q: "Erik Rotheim fant opp denne boksen på 1920-tallet.", a: "Sprayboksen (aerosolboksen)" },
      { points: 400, q: "Norsk quiz-app fra 2013 som brukes i klasserom over hele verden.", a: "Kahoot!" },
      { points: 500, q: "Birkeland og Eyde fant opp en metode for å lage dette, og det ble starten på Norsk Hydro.", a: "Kunstgjødsel (nitrogengjødsel)" }
    ]
  }
];
