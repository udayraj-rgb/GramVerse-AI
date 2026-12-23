# Sehore data and scoring

The public demo covers five places in Sehore district, Madhya Pradesh. Its government baseline is historical. The 2011 population is separate from the local household registry. No current official budget or road-condition series was verified for all five places.

## Sources and identity

The Office of the Registrar General & Census Commissioner, India published the [Sehore Primary Census Abstract](https://censusindia.gov.in/nada/index.php/catalog/6636) and [Sehore HL-14 household amenities table](https://censusindia.gov.in/nada/index.php/catalog/9743). Download both XLSX files and run `python scripts/import_sehore.py PATH_TO_PCA.xlsx PATH_TO_HL14.xlsx`. The importer verifies file hashes, district, subdistrict, exact Census name and code, using village or town totals and excluding individual wards. It writes [the five matched records](../backend/app/services/sehore2011.json).

| App label | Census 2011 location | Code | Subdistrict | Residents | Households |
|---|---|---|---|---:|---:|
| Kothri Kalan | Kothri (NP) | 802316 | Ashta | 10,526 | 1,952 |
| Amlaha | Amlaha | 483161 | Ichhawar | 3,715 | 758 |
| Metwada | Metwara | 483095 | Jawar | 7,800 | 1,547 |
| Bhaunra | Bhonra | 483011 | Ashta | 5,038 | 1,060 |
| Lasudiya Khas | Lasudiya Khas | 482989 | Ashta | 1,642 | 387 |

Kothri is an urban Nagar Panchayat in this dataset. Metwada and Bhaunra are spelling matches inferred from the district and Census names. Confirm the intended localities before using the app outside a demo. The [MP Gazette, pages 59–60](https://govtpress.mp.gov.in/uploads/gazette/2026-04-17-16-part-1.pdf#page=59) lists Kothri, Lasudiya Khas and Mahatwada. Census codes are historical identifiers. The other Lasudiya Khas (482572) is excluded. Subdistrict names replace the previous shared Ashta placeholder in the demo selector. Existing map coordinates are illustrative.

## Indicators

- Literacy is the percentage of residents aged seven and over recorded as literate. HL-14 water is treated plus untreated tap water as the main source (BT + BU). Electricity is the main lighting source (CG). Sanitation means a latrine on the premises (CM). These definitions do not measure today's service quality or JJM delivery.
- Untouched demo households are separate from the Census. The demo dashboard switches the three service indicators to a local sample when new surveys or edited service records are present. The sample size appears beside the tap indicator. Population and household totals stay at their historical values. A small sample can change the ranking sharply. Different samples are not representative district comparisons.
- Road inspections contribute 100 for good, 50 for maintenance and 0 for critical, averaged across road segments. Where there are no inspections, a **synthetic** proxy starts at 75 and deducts five points per severity unit of open road complaints, with a floor of zero. The development index averages the three service percentages and the road score. These weights are project assumptions. District scores average the five places equally.
- Priority equals severity times affected residents divided by cost in lakh rupees (minimum denominator 0.1). Planner entries use entered figures. Existing complaints use their stored inputs. New complaints use synthetic scenarios based on reported hazard, scope and category. An explicit number of affected people or households takes precedence, capped at the baseline population. Household counts are converted using average Census household size. Otherwise the assumed share is 100% for the whole village, 10% for a ward, 0.5% for a minor issue and 2.5% otherwise. Cost assumptions and severity rules are in [scoring.js](../src/services/scoring.js). Verify impact and estimates before any real decision.
- Browser category match is the number of matched keywords in the leading category divided by all matched keywords plus one. It is a heuristic score. There is no measured accuracy claim. The full backend can separately run ML inference on submissions.
- Budgets, sample complaints, officials, assets and example household entries remain synthetic. The linked Neon database starts with the five village profiles only. Production uses server-only DATABASE_URL. Guest roles have no verified identity. A secure HTTP-only cookie identifies the originating browser. Sharing a browser profile shares control over its entries. Clearing cookies loses control. Other browsers see complaint summaries and survey indicators with village centers and placeholders for private fields. Hidden household size and income values appear as zero and must be excluded from statistics. Notices are public. Use test data until verified staff access is available. Existing local records remain on their device. Dashboards refresh on focus and every 15 seconds while visible. GramBot queries the current scoped snapshot for each question.

Run `node --test tests/scoring.test.mjs` to check the joins, priority formula, baseline fallback and sensitivity of scores.
