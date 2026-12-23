import test from 'node:test';
import assert from 'node:assert/strict';
import {baseline, priority, villageMetrics, estimateImpact} from '../src/services/scoring.js';

const place = {id:'k', name:'Kothri Kalan'};
test('Census joins are area-specific, including zero tap reporting and the Ashta namesake', () => {
  const areas = [
    ['Kothri Kalan', '802316', 10526, 1952, 10.8],
    ['Amlaha', '483161', 3715, 758, 5.6],
    ['Metwada', '483095', 7800, 1547, 1.2],
    ['Bhaunra', '483011', 5038, 1060, 16.3],
    ['Lasudiya Khas', '482989', 1642, 387, 0]
  ];
  for (const [name, code, population, hh, tap] of areas) {
    const v = baseline({name});
    assert.deepEqual([v.censusCode,v.population,v.totalHouseholds,v.waterCoveragePct],[code,population,hh,tap]);
    assert.ok(v.literacyRate > 0 && v.literacyRate < 100);
  }
});

test('sample, road and complaint changes are scoped and reversible', () => {
  const original = villageMetrics(place,[],[],[]);
  const sample = [{villageId:'k', drinkingWaterSource:'Tap Connection', hasElectricity:true, hasSanitationToilet:true},
                  {villageId:'other',drinkingWaterSource:'Well'}];
  const roads = [{villageId:'k',type:'Road Stretches',condition:'Needs Maintenance'}];
  const issues = [{villageId:'k',category:'Road',status:'Submitted',severity:4}];
  const next = villageMetrics(place,sample,roads,issues);
  assert.equal(next.sampleSize,1);
  assert.equal(next.totalHouseholds,1952);
  assert.equal(next.roadQualityIndex,50);
  assert.equal(next.developmentIndex,87.5);
  assert.equal(next.activeComplaints,1);
  assert.equal(villageMetrics(place,[],[],issues).roadQualityIndex,55);
  issues[0].status='Resolved';
  assert.equal(villageMetrics(place,[],[],issues).roadQualityIndex,original.roadQualityIndex);
  assert.equal(villageMetrics(place,[],[],issues).resolvedComplaints,1);
  assert.deepEqual(villageMetrics(place,sample.slice(1),[],[]),original);
});

test('priority and estimates reflect the incident instead of a fixed category score', () => {
  const v=baseline(place);
  const small=estimateImpact(v,'Water','Minor leak affecting 12 people');
  const large=estimateImpact(v,'Water','Contaminated water in the entire village');
  assert.equal(small.affectedPopulation,12);
  assert.equal(large.affectedPopulation,v.population);
  assert.ok(large.severity > small.severity);
  assert.equal(priority(4,180,0.33),2181.8);
  assert.ok(priority(4,180,0.33) > priority(4,180,1));
  assert.ok(Number.isFinite(priority(1,1,0)));
});
