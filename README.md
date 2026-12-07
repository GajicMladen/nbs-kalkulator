# Kalkulator valuta po srednjem kursu NBS

Sabira iznose u više valuta (npr. dolari + dinari + australijski dolari) i prikazuje ukupan iznos u izabranoj valuti, uz pojedinačnu konverziju za svaki iznos. Koristi zvanični srednji kurs dinara Narodne banke Srbije.

**Aplikacija:** https://gajicmladen.github.io/nbs-kalkulator/

## Kako radi

Aplikacija je statična stranica bez servera. Kursnu listu preuzima direktno sa [sajta NBS](https://webappcenter.nbs.rs/ExchangeRateWebApp/ExchangeRate/CurrentMiddleRate), jer NBS dozvoljava čitanje iz browsera (CORS).

1. Otvori se NBS stranica "Pretraga po datumu" za izabrani datum i iz nje se uzme ID kursne liste.
2. Ta lista se preuzme u CSV formatu i pročita.

Preuzete liste čuvaju se u browseru (`localStorage`):

- lista za prošli dan čuva se trajno,
- lista za današnji dan osvežava se najviše jednom na sat,
- dugme **Sinhronizuj** uvek preuzima listu ponovo.

Za vikend i praznike NBS vraća poslednju objavljenu listu, i aplikacija to naznačava. Ako sajt NBS nije dostupan, prikazuje se poslednja sačuvana lista uz upozorenje.

Valute koje je zamenio evro (DEM, FRF, ITL i slične) NBS i dalje objavljuje, ali ih kalkulator ne nudi.

## Kako se računa

NBS objavljuje koliko dinara vredi `važi za` jedinica valute (npr. 100 HUF = 31,8058 RSD). Svaki iznos se preračuna u dinare, pa iz dinara u izlaznu valutu:

```
iznos × (srednji kurs / važi za) ÷ kurs izlazne valute
```

## Lokalno pokretanje

Potreban je Node.js 18 ili noviji. Nema zavisnosti, pa `npm install` nije potreban.

```bash
npm start            # http://localhost:3000
PORT=3001 npm start  # ako je port 3000 zauzet
```

Lokalni server samo servira `docs/`. Stranica se ne može otvoriti direktno iz fajla jer koristi ES module.

## Objavljivanje

GitHub Pages servira folder `docs/` sa grane `main`. Svaki push na `main` objavljuje novu verziju za minut-dva.

## Struktura

```
docs/index.html   interfejs
docs/app.js       unos iznosa, konverzija i prikaz
docs/nbs.js       preuzimanje i čitanje kursne liste sa NBS, keš u localStorage
docs/style.css    izgled (svetla i tamna tema)
server.js         lokalni statički server
```
