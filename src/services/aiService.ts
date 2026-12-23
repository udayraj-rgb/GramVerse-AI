import { classifyComplaintNLP } from './categoryMatch';
import { ComplaintCategory, Household, Scheme } from '../types';
import { priority } from './scoring.js';
import { MOCK_SCHEMES } from '../data/mockData';

export class AiService {
  /**
   * Browser keyword classifier. Match strength is not a probability.
   */
  static classifyComplaintNLP = classifyComplaintNLP;

  /**
   * Rule-based Development Prioritization Scoring
   * Score = (Severity [1-5] * Population Affected) / Estimated Cost in Lakhs
   */
  static calculatePriorityScore(
    severity: number,
    affectedPopulation: number,
    estimatedCostLakhs: number
  ): {
    score: number;
    tier: 'Critical' | 'High' | 'Medium' | 'Routine';
    formulaBreakdown: string;
  } {
    const cost = Math.max(0.1, estimatedCostLakhs);
    const rounded = priority(severity, affectedPopulation, cost);

    let tier: 'Critical' | 'High' | 'Medium' | 'Routine' = 'Routine';
    if (rounded >= 3000) tier = 'Critical';
    else if (rounded >= 1500) tier = 'High';
    else if (rounded >= 700) tier = 'Medium';

    return {
      score: rounded,
      tier,
      formulaBreakdown: `(${severity} Severity × ${affectedPopulation} People) ÷ ₹${cost.toFixed(2)} Lakhs = ${rounded}`
    };
  }

  /**
   * Rule-based Scheme Eligibility Engine
   */
  static matchSchemes(household: Partial<Household>): {
    eligible: { scheme: Scheme; reasons: string[] }[];
    ineligible: { scheme: Scheme; missingCriteria: string[] }[];
  } {
    const eligible: { scheme: Scheme; reasons: string[] }[] = [];
    const ineligible: { scheme: Scheme; missingCriteria: string[] }[] = [];

    MOCK_SCHEMES.forEach(scheme => {
      const reasons: string[] = [];
      const missing: string[] = [];

      const crit = scheme.eligibility;

      // Farming check
      if (crit.requiresFarming) {
        if (household.isKisanRegistered || (household.landHoldingAcres && household.landHoldingAcres > 0)) {
          reasons.push(`Registered farmer with ${household.landHoldingAcres || 0} acres land`);
        } else {
          missing.push('Requires agricultural land ownership in Jamabandi records');
        }
      }

      // Max land check
      if (crit.maxLandAcres !== undefined && household.landHoldingAcres !== undefined) {
        if (household.landHoldingAcres <= crit.maxLandAcres) {
          reasons.push(`Landholding (${household.landHoldingAcres} ac) is within limit (≤ ${crit.maxLandAcres} ac)`);
        } else {
          missing.push(`Landholding exceeds max limit of ${crit.maxLandAcres} acres`);
        }
      }

      // Max income check
      if (crit.maxIncome !== undefined && household.annualIncome !== undefined) {
        if (household.annualIncome <= crit.maxIncome) {
          reasons.push(`Annual income ₹${household.annualIncome.toLocaleString('en-IN')} is within ceiling (≤ ₹${crit.maxIncome.toLocaleString('en-IN')})`);
        } else {
          missing.push(`Annual income ₹${household.annualIncome.toLocaleString('en-IN')} exceeds threshold of ₹${crit.maxIncome.toLocaleString('en-IN')}`);
        }
      }

      // Ration card check
      if (crit.requiredRationCard && household.rationCardType) {
        if (household.rationCardType !== 'None' && crit.requiredRationCard.includes(household.rationCardType)) {
          reasons.push(`Holds ${household.rationCardType} ration card under NFSA`);
        } else {
          missing.push(`Requires ${crit.requiredRationCard.join(' or ')} card (Current: ${household.rationCardType})`);
        }
      }

      // Sanitation check
      if (crit.requiresNoToilet) {
        if (!household.hasSanitationToilet) {
          reasons.push('Household does not currently have an Individual Sanitary Latrine (IHHL)');
        } else {
          missing.push('Household already has a constructed toilet facility');
        }
      }

      // JJM / MGNREGA universal checks
      if (scheme.id === 'sch_jjm') {
        if (household.drinkingWaterSource !== 'Tap Connection') {
          reasons.push('Household lacks functional piped tap water connection');
        } else {
          reasons.push('Eligible for community water quality testing & O&M scheme');
        }
      }

      if (scheme.id === 'sch_mgnrega') {
        reasons.push('Statutory 100 days wage guarantee open to all rural adult job seekers');
      }

      if (missing.length === 0) {
        eligible.push({ scheme, reasons });
      } else {
        ineligible.push({ scheme, missingCriteria: missing });
      }
    });

    return { eligible, ineligible };
  }
}
