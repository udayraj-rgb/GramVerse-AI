import census from '../../backend/app/services/sehore2011.json' with {type:'json'};

const round = n => Math.round(n * 10) / 10;
export const priority = (severity, people, cost) =>
  round(severity * people / Math.max(0.1, cost));

export function baseline(place) {
  const row = census[place.name];
  return {...place, censusCode:row.code, censusName:row.censusName, block:row.subdistrict,
    population:row.population, totalHouseholds:row.households,
    literacyRate:round(100 * row.literate / (row.population - row.underSeven)),
    waterCoveragePct:round(row.tapTreated + row.tapUntreated),
    sanitationCoveragePct:row.sanitation, electricityCoveragePct:row.electricity};
}

// Never add survey rows to census totals. A local sample has its own denominator.
export function villageMetrics(place, surveys, assets, complaints) {
  const v = baseline(place);
  const here = row => row.villageId === v.id;
  const sample = surveys.filter(here);
  const issues = complaints.filter(here);
  const open = issues.filter(c => c.status !== 'Resolved');
  const roads = assets.filter(a => here(a) && a.type === 'Road Stretches');
  const conditions = {'Good':100, 'Needs Maintenance':50, 'Critical Repair':0};
  const grades = roads.map(r => conditions[r.condition]).filter(Number.isFinite);
  // Synthetic condition proxy only where no road inspection is available.
  const roadIssues = open.filter(c => c.category === 'Road' && !c.citizenId?.startsWith('panch_'));
  const roadQualityIndex = grades.length
    ? round(grades.reduce((a,b) => a+b, 0) / grades.length)
    : Math.max(0, 75 - roadIssues.reduce((loss,c) => loss + c.severity * 5, 0));
  if (sample.length) {
    const percent = test => round(100 * sample.filter(test).length / sample.length);
    v.waterCoveragePct = percent(h => h.drinkingWaterSource === 'Tap Connection');
    v.electricityCoveragePct = percent(h => h.hasElectricity);
    v.sanitationCoveragePct = percent(h => h.hasSanitationToilet);
  }
  const developmentIndex = round((v.waterCoveragePct + v.electricityCoveragePct +
    v.sanitationCoveragePct + roadQualityIndex) / 4);
  return {...v, sampleSize:sample.length, roadCount:grades.length, developmentIndex, roadQualityIndex,
    activeComplaints:open.length, resolvedComplaints:issues.length - open.length};
}

// Scenario assumptions, not measurements. Explicit counts take precedence.
export function estimateImpact(village, category, text) {
  const severe = /sparking|live wire|electrocut|collapse|contaminat|accident|emergency|fire\b|खतरा|करंट|दूषित/i.test(text);
  const outage = /burst|flood|shutdown|blocked|no water|no power|outage|broken|बंद|खराब|nahi aa/i.test(text);
  const widespread = /entire village|whole village|village.wide|पूरे गाँव|poore gaon/i.test(text);
  const minor = /minor|small|drip|छोटा|हल्का/i.test(text);
  const severity = severe || widespread ? 5 : outage ? 4 : minor ? 2 : 3;
  const match = text.replace(/(\d),(\d{3})\b/g, '$1$2').match(/\b(\d{1,6})\s*(people|residents|persons|households|families|homes|लोग|परिवार|घर)/i);
  const population = Math.max(1, village.population);
  const persons = match && /households|families|homes|परिवार|घर/i.test(match[2])
    ? population / Math.max(1, village.totalHouseholds) : 1;
  const fraction = widespread ? 1 : /ward|वार्ड/i.test(text) ? 0.1 : minor ? 0.005 : 0.025;
  const affectedPopulation = Math.min(population, Math.max(1, Math.round(
    match ? Number(match[1]) * persons : population * fraction)));
  const unitCost = {Water:0.35, Road:2.4, Electricity:0.45, Sanitation:0.3, School:1.2, Health:0.8};
  const estimatedCostLakhs = Math.max(0.1, Math.round((unitCost[category] ?? 1) *
    (0.7 + 0.1 * severity) * (1 + affectedPopulation / population) * 100) / 100);
  return {severity, affectedPopulation, estimatedCostLakhs};
}
