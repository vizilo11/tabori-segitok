// Kitalált adatok a próbaüzemhez.
const PROBAADATOK = {
  segitok: [
    { nev: 'Minta Anna', email: 'anna@example.com', masNevek: 'Panni' },
    { nev: 'Próba Bence', email: 'bence@example.com', masNevek: '' },
    { nev: 'Példa Csilla', email: '', masNevek: 'Csilla néni' },
    { nev: 'Teszt Dániel', email: '', masNevek: 'Dani' },
    { nev: 'Kitalált Őrs', email: 'ors@example.com', masNevek: '' }
  ],
  taborok: [
    { nev: 'Mintatábor 9', ev: 2024, felnapok: 0, allapot: 'megvolt', segitok: ['Minta Anna', 'Példa Csilla'] },
    { nev: 'Mintatábor 10', ev: 2025, felnapok: 4, allapot: 'megvolt', segitok: [
      { nev: 'Minta Anna', felnapok: [1, 2, 3, 4] }, { nev: 'Teszt Dániel', felnapok: [3, 4] }
    ] },
    { nev: 'Mintatábor 11', ev: 2026, felnapok: 5, allapot: 'tervezett', segitok: [
      { nev: 'Próba Bence', felnapok: [1, 2, 3] }, { nev: 'Minta Anna', felnapok: [2, 3, 5] }, { nev: 'Kitalált Őrs', felnapok: [] }
    ] }
  ]
};
