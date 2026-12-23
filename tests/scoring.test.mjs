import test from 'node:test';
import assert from 'node:assert/strict';
import {baseline, priority, villageMetrics, estimateImpact} from '../src/services/scoring.js';

const place = {id:'k', name:'Kothri Kalan'};
test('Census 2011 joins and 2026 projections are area-specific across all 5 villages', () => {
  const areas = [
    ['Kothri Kalan', '802316', 10526, 1952, 13960, 2685, 76.5],
    ['Amlaha', '483161', 3715, 758, 4820, 1015, 74.0],
    ['Metwada', '483095', 7800, 1547, 9680, 1975, 68.5],
    ['Bhaunra', '483011', 5038, 1060, 6205, 1340, 64.0],
    ['Lasudiya Khas', '482989', 1642, 387, 2008, 485, 61.5]
  ];
  for (const [name, code, pop2011, hh2011, pop2026, hh2026, tap2026] of areas) {
    const v = baseline({name});
    assert.deepEqual(
      [v.censusCode, v.population2011, v.totalHouseholds2011, v.population, v.totalHouseholds, v.waterCoveragePct],
      [code, pop2011, hh2011, pop2026, hh2026, tap2026]
    );
    assert.ok(v.literacyRate > 0 && v.literacyRate < 100);
  }
});

test('sample surveys blend with baseline, and road/complaint changes are scoped and reversible', () => {
  const original = villageMetrics(place,[],[],[]);
  const sample = [{villageId:'k', drinkingWaterSource:'Tap Connection', hasElectricity:true, hasSanitationToilet:true},
                  {villageId:'other',drinkingWaterSource:'Well'}];
  const roads = [{villageId:'k',type:'Road Stretches',condition:'Needs Maintenance'}];
  const issues = [{villageId:'k',category:'Road',status:'Submitted',severity:4}];
  const next = villageMetrics(place,sample,roads,issues);
  assert.equal(next.sampleSize,1);
  assert.equal(next.totalHouseholds,2685);
  assert.equal(next.roadQualityIndex,50);
  // Blended water (76.5*10+100)/11 = 78.6, elec (98.5*10+100)/11 = 98.6, sanit (86*10+100)/11 = 87.3 -> avg with 50 = 78.6
  assert.equal(next.waterCoveragePct, 78.6);
  assert.equal(next.developmentIndex, 78.6);
  assert.equal(next.activeComplaints,1);
  assert.equal(villageMetrics(place,[],[],issues).roadQualityIndex,55);
  issues[0].status='Resolved';
  assert.equal(villageMetrics(place,[],[],issues).roadQualityIndex,original.roadQualityIndex);
  assert.equal(villageMetrics(place,[],[],issues).resolvedComplaints,1);
  assert.deepEqual(villageMetrics(place,sample.slice(1),[],[]),original);
});

test('priority and estimates reflect 2026 population and incident scale', () => {
  const v=baseline(place);
  const small=estimateImpact(v,'Water','Minor leak affecting 12 people');
  const large=estimateImpact(v,'Water','Contaminated water in the entire village');
  assert.equal(small.affectedPopulation,12);
  assert.equal(large.affectedPopulation,v.population);
  assert.equal(v.population, 13960);
  assert.ok(large.severity > small.severity);
  assert.equal(priority(4,180,0.33),2181.8);
  assert.ok(priority(4,180,0.33) > priority(4,180,1));
  assert.ok(Number.isFinite(priority(1,1,0)));
});
