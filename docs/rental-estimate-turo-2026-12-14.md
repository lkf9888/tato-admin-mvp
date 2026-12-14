# Rent estimate: TATO history vs Turo Carculator (2026-12-14)

Source: https://turo.com/ca/en/car-rental/canada/carculator (data file fetched 2026-12-14; earnings 2025-08-01..2026-08-31, days booked 2025-01-01..2025-12-31).

Rows are every catalogue model-year the page offers in Vancouver that both sides can price; where Turo has no row for the model, its average for the body type and year is used (`turo_basis`). Turo's annual figure is its per-booked-day earnings × the days a car of that body type was actually booked per month in Vancouver × 12 — not the 21 days Turo's page starts its slider at. Per-booked-day is the median of the model's Turo rows within two model years either side, so one thin row cannot decide a car.

`difference_pct` compares our model with Turo's raw figure. The page multiplies every Turo figure by 1.17 (TATO management uplift: the median TATO/Turo ratio on models we have run for 10+ vehicle-months); `page_annual` is what the page shows.

Rule: in Vancouver, a model we have run for at least 10 vehicle-months keeps our own estimate; everything else, and every other city, uses Turo's figure; where Turo has nothing for the car, Vancouver falls back on our own model. Full list: `rental-estimate-turo-2026-12-14.csv`.

- Vancouver model-years both sides price: 3322
- Kept on TATO history: 416
- Now on Turo's figure: 2906
- Differ by more than 20%: 2170

## Largest differences

| Car | TATO model | Turo raw | TATO vs Turo | Used | Page (Turo ×1.17) |
| --- | ---: | ---: | ---: | --- | ---: |
| Toyota Highlander 2026 | $14,784 | $3,048 | +385% | Turo | $3,566 |
| Acura ILX 2019 | $8,214 | $1,887 | +335% | Turo | $2,207 |
| Acura ILX 2018 | $7,826 | $1,887 | +315% | Turo | $2,207 |
| Acura ILX 2017 | $7,459 | $1,887 | +295% | Turo | $2,207 |
| Mercedes-Benz G-Class 2027 | $28,180 | $7,249 | +289% | Turo | $8,482 |
| Acura ILX 2016 | $7,111 | $1,887 | +277% | Turo | $2,207 |
| Ram ProMaster City Cargo 2021 | $11,241 | $3,085 | +264% | Turo | $3,610 |
| Land Rover Range Rover Sport 2027 | $26,099 | $7,249 | +260% | TATO | $26,099 |
| Acura ILX 2015 | $6,782 | $1,887 | +259% | Turo | $2,207 |
| Dodge Charger 2022 | $11,433 | $3,277 | +249% | Turo | $3,834 |
| Ram ProMaster City Cargo 2020 | $10,705 | $3,085 | +247% | Turo | $3,610 |
| Ram ProMaster City Cargo 2019 | $10,197 | $3,085 | +230% | Turo | $3,610 |
| Lexus LX 2027 | $23,941 | $7,249 | +230% | Turo | $8,482 |
| Ram ProMaster City Cargo 2018 | $9,716 | $3,085 | +215% | Turo | $3,610 |
| Porsche 911 2018 | $15,446 | $4,919 | +214% | Turo | $5,755 |
| Porsche Panamera 2027 | $20,132 | $6,565 | +207% | Turo | $7,681 |
| Porsche Panamera 2026 | $19,860 | $6,565 | +203% | Turo | $7,681 |
| Ram ProMaster City Cargo 2017 | $9,260 | $3,085 | +200% | Turo | $3,610 |
| Porsche 911 2019 | $16,211 | $5,425 | +199% | Turo | $6,347 |
| Audi Q8 2027 | $21,143 | $7,249 | +192% | Turo | $8,482 |
| Porsche Cayenne 2027 | $21,143 | $7,249 | +192% | Turo | $8,482 |
| BMW X6 2027 | $20,938 | $7,249 | +189% | Turo | $8,482 |
| INFINITI QX80 2027 | $20,627 | $7,249 | +185% | Turo | $8,482 |
| Lexus GX 2027 | $20,627 | $7,249 | +185% | Turo | $8,482 |
| Audi A7 2027 | $18,282 | $6,565 | +178% | Turo | $7,681 |
| Audi S5 2027 | $18,234 | $6,565 | +178% | Turo | $7,681 |
| Mercedes-Benz GLE-Class 2027 | $20,093 | $7,249 | +177% | Turo | $8,482 |
| Tesla Model X 2027 | $19,985 | $7,249 | +176% | Turo | $8,482 |
| Audi A7 2026 | $18,034 | $6,565 | +175% | Turo | $7,681 |
| Audi Q7 2027 | $19,875 | $7,249 | +174% | Turo | $8,482 |
| BMW X5 2027 | $19,875 | $7,249 | +174% | Turo | $8,482 |
| Genesis GV80 2027 | $19,875 | $7,249 | +174% | Turo | $8,482 |
| Audi S5 2026 | $17,987 | $6,565 | +174% | Turo | $7,681 |
| Land Rover Discovery 2027 | $19,541 | $7,249 | +170% | Turo | $8,482 |
| BMW 4 Series 2018 | $8,691 | $3,249 | +167% | Turo | $3,801 |
| Mercedes-Benz S-Class 2027 | $21,994 | $8,272 | +166% | Turo | $9,678 |
| Alfa Romeo Stelvio 2027 | $19,238 | $7,249 | +165% | Turo | $8,482 |
| Lincoln Aviator 2027 | $19,199 | $7,249 | +165% | Turo | $8,482 |
| Volvo XC90 2027 | $19,199 | $7,249 | +165% | Turo | $8,482 |
| BMW M2 2023 | $14,574 | $5,515 | +164% | Turo | $6,452 |
