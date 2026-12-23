import type { Complaint, Village, AiPredictionMetadata } from '../types';
import type { ComplaintDraft } from './complaintGuide';
import { AiService } from './aiService';
import { storageService } from './storageService';

interface Evidence {
  gpsLocation: {lat: number; lng: number};
  imageUrl?: string;
  voiceUrl?: string;
  cvDetections?: AiPredictionMetadata['cvDetections'];
  cvSummary?: string;
  prediction?: Pick<AiPredictionMetadata, 'predictedCategory' | 'confidence' | 'reasoning'> & {modelVersion?: string};
}

export function buildComplaint(village: Village, draft: Required<ComplaintDraft>, evidence?: Evidence): Complaint {
    const {description, title, landmark, category:finalCategory} = draft;
    const gpsLocation = evidence?.gpsLocation ?? {lat:village.center[0], lng:village.center[1]};
    const {voiceUrl, imageUrl, cvDetections:cvFinal = [], cvSummary} = evidence ?? {};
    const nlpFinal = evidence?.prediction ?? AiService.classifyComplaintNLP(description);
    // Severity & Population estimation for priority calculation
    const severity = finalCategory === 'Water' ? 5 : finalCategory === 'Road' ? 4 : 3;
    const pop = finalCategory === 'Water' ? 420 : finalCategory === 'Road' ? 850 : 310;
    const cost = finalCategory === 'Water' ? 0.35 : finalCategory === 'Road' ? 2.4 : 0.45;
    const { score } = AiService.calculatePriorityScore(severity, pop, cost);

    return {
      id: 'cmp_' + Date.now().toString(),
      voiceUrl,
      citizenId: storageService.getAuthSession()?.user.id || 'usr_citizen_01',
      citizenName: storageService.getAuthSession()?.user.name || 'Rameshwar Lal Gurjar',
      citizenPhone: storageService.getAuthSession()?.user.phone,
      villageId: village.id,
      villageName: village.name,
      title,
      description,
      category: finalCategory,
      status: 'Submitted',
      priorityScore: score,
      severity,
      affectedPopulation: pop,
      estimatedCostLakhs: cost,
      location: {
        lat: gpsLocation.lat,
        lng: gpsLocation.lng,
        landmark: landmark || `Ward 3, ${village.name}`
      },
      imageUrl: imageUrl || undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      aiOutput: {
        predictedCategory: nlpFinal.predictedCategory,
        confidence: nlpFinal.confidence,
        reasoning: nlpFinal.reasoning,
        modelVersion: nlpFinal.modelVersion || 'Browser keywords',
        timestamp: new Date().toISOString(),
        isOverridden: false,
        cvDetections: cvFinal,
        cvAnalysisSummary: cvSummary || 'No model result.'
      }
    };
}
