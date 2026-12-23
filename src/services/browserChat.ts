import { replyLanguage } from './replyLanguage.js';
import type { Village } from '../types';
import { storageService } from './storageService';
import { MOCK_SCHEMES, MOCK_USERS } from '../data/mockData';

export function browserAnswer(village: Village, query: string, history: string[]) {
  const language = replyLanguage(query);
  const hi = language === 'hi';
  const roman = language === 'hinglish';
  let q = query.trim().toLowerCase();
  const local = (answer: string) => ({engine: 'Offline', citations: [], answer});
  if (/^(hi+|hey+|hello+|namaste|नमस्ते|हेलो|हैलो)[!?.\s]*$/.test(q)) {
    if (roman) return local('Namaste! Main GramBot hoon. Aap gaon ke record ke baare mein pooch sakte hain.');
    return local(hi
      ? 'नमस्ते! मैं ग्रामबॉट हूँ। आप मुझसे गाँव की सड़कों, पानी या योजनाओं के बारे में पूछ सकते हैं।'
      : "Hello! I’m GramBot. How can I help? I can check village roads, water supply and schemes while offline.");
  }
  if (/^(thanks|thank you|धन्यवाद)[!?.\s]*$/.test(q)) return local(hi ? 'आपका स्वागत है!' : "You’re welcome!");
  if (/^(and |what about|how about)|\b(it|those|them)\b/.test(q)) q += ' ' + (history[history.length-1] || '').toLowerCase();
  if (/बिजली|bijli/.test(q)) q += ' electricity';
  if (/नल|पानी|pa?ani/.test(q)) q += ' tap water';
  if (/शौचालय/.test(q)) q += ' toilet';
  if (/जनसंख्या|आबादी|abadi/.test(q)) q += ' population';
  if (/शिकायत|shikayat/.test(q)) q += ' complaint';
  if (/विकास|रैंक|score|rank/.test(q)) q += ' development score rank';

  const session = storageService.getAuthSession();
  const official = ['admin', 'panchayat'].includes(session?.role || '');
  const houses = storageService.getHouseholds().filter(h => h.villageId === village.id);
  const assets = storageService.getInfrastructure().filter(a => a.villageId === village.id);
  const complaints = storageService.getComplaints().filter(c => c.villageId === village.id &&
    (official || c.citizenId === session?.user.id));
  const allVillages = storageService.getVillages();
  const ranked = [...allVillages].sort((a, b) => b.developmentIndex - a.developmentIndex);
  const rankPos = ranked.findIndex(v => v.id === village.id) + 1;

  const citations: {id:string; docTitle:string; excerpt:string; sourceDoc:string}[] = [];
  function add(id: string, docTitle: string, excerpt: string) {
    citations.push({id, docTitle, excerpt, sourceDoc: village.name + ' · Official & Survey Records'});
  }
  const scheme = MOCK_SCHEMES.find(s => q.includes(s.shortCode.toLowerCase()) ||
    q.includes(s.name.split(' ')[0].toLowerCase()));

  if (/sarpanch|सरपंच|ग्राम प्रधान|gram pradhan|village (head|chief)/.test(q)) {
    const leader = MOCK_USERS.panchayat;
    if (roman) add(village.id, 'Panchayat', village.id === leader.villageId
      ? 'Demo record ke hisaab se ' + village.name + ' ke sarpanch ' + leader.name + ' hain.'
      : 'Demo record mein is gaon ke sarpanch ka naam nahi hai.');
    else if (hi) add(village.id, 'पंचायत', village.id === leader.villageId
      ? 'डेमो रिकॉर्ड के अनुसार ' + village.name + ' के सरपंच ' + leader.name + ' हैं।'
      : 'डेमो रिकॉर्ड में इस गाँव के सरपंच का नाम उपलब्ध नहीं है।');
    else add(village.id, 'Panchayat profile', village.id === leader.villageId
      ? 'The GramVerse demo lists ' + leader.name + ' as sarpanch of ' + village.name + '.'
      : 'No sarpanch is listed for ' + village.name + ' in the demo.');
  } else if (scheme) {
    add(scheme.id, scheme.name, scheme.description + ' Documents: ' + scheme.documentsRequired.join(', '));
  } else if (/development|score|rank|ranking/.test(q)) {
    if (hi) {
      add(village.id, 'विकास सूचकांक', `${village.name} का विकास स्कोर ${village.developmentIndex}/100 है (रैंक #${rankPos}/${ranked.length})। ` +
        `नल जल ${village.waterCoveragePct}%, बिजली ${village.electricityCoveragePct}%, स्वच्छता ${village.sanitationCoveragePct}%, सड़क गुणवत्ता ${village.roadQualityIndex}/100।`);
    } else if (roman) {
      add(village.id, 'Development Score', `${village.name} ka Development Score ${village.developmentIndex}/100 hai (Rank #${rankPos}/${ranked.length}). ` +
        `Paani ${village.waterCoveragePct}%, Bijli ${village.electricityCoveragePct}%, Shauchalay ${village.sanitationCoveragePct}%, Sadak ${village.roadQualityIndex}/100.`);
    } else {
      add(village.id, 'Development Score & Ranking', `${village.name} ranks #${rankPos} of ${ranked.length} with a calculated Development Score of ${village.developmentIndex}/100 ` +
        `(Tap Water: ${village.waterCoveragePct}%, Electricity: ${village.electricityCoveragePct}%, Sanitation: ${village.sanitationCoveragePct}%, Road Quality: ${village.roadQualityIndex}/100).`);
    }
  } else if (/complaint|grievance|#\d+/.test(q)) {
    const rows = complaints.filter(c => /pending|open|unresolved/.test(q) ? c.status !== 'Resolved'
      : /resolved/.test(q) ? c.status === 'Resolved' : true);
    add(village.id, 'Complaint register', hi ? rows.length + ' शिकायतें मिलीं।' : rows.length + ' matching complaints.');
    rows.slice(0,5).forEach(c => add(c.id, c.title, `${c.title} · ${c.status} · Priority ${c.priorityScore} (${c.affectedPopulation} affected)`));
  } else if (/tap|water|toilet|sanitation|electricity/.test(q)) {
    const missing = houses.filter(h => /toilet|sanitation/.test(q) ? !h.hasSanitationToilet :
      /electricity/.test(q) ? !h.hasElectricity : h.drinkingWaterSource !== 'Tap Connection');
    const overallPct = /toilet|sanitation/.test(q) ? village.sanitationCoveragePct :
      /electricity/.test(q) ? village.electricityCoveragePct : village.waterCoveragePct;
    const svcEn = /toilet|sanitation/.test(q) ? 'sanitation' : /electricity/.test(q) ? 'electricity' : 'tap water';
    if (official && /which|list/.test(q)) missing.forEach(h => add(h.id, 'Household', h.headName));
    else if (roman) add(village.id, 'Coverage & Survey', `${village.name} mein ${svcEn} coverage ${overallPct}% hai. Survey ke ${houses.length} gharon mein se ${houses.length - missing.length} mein yeh suvidha hai, ${missing.length} mein nahi.`);
    else if (hi) add(village.id, 'कवरेज व सर्वेक्षण', `${village.name} में कुल कवरेज ${overallPct}% है। सर्वे किए गए ${houses.length} परिवारों में से ${houses.length - missing.length} को यह सुविधा मिली है और ${missing.length} को नहीं।`);
    else add(village.id, 'Coverage & Survey Register', `${village.name} ${svcEn} coverage is ${overallPct}% (Census 2026 baseline + surveys). Local sample: ${houses.length - missing.length} served, ${missing.length} missing out of ${houses.length} surveyed households.`);
  } else if (/road|worst|repair|school/.test(q)) {
    const roadAssets = assets.filter(a => !q.includes('road') || a.type === 'Road Stretches')
      .sort((a,b) => ['Critical Repair','Needs Maintenance','Good'].indexOf(a.condition) -
        ['Critical Repair','Needs Maintenance','Good'].indexOf(b.condition));
    if (roadAssets.length) {
      roadAssets.slice(0,4).forEach(a => add(a.id, a.name, a.name + ' · ' + a.condition));
    } else if (q.includes('road')) {
      add(village.id, 'Road condition', `${village.name} Road Quality Index is ${village.roadQualityIndex}/100 (estimated from open road complaints).`);
    }
  } else if (/population|households|literacy|census/.test(q)) {
    const c2011 = village.population2011 ? ` (Census 2011: ${village.population2011.toLocaleString()} pop, ${village.totalHouseholds2011?.toLocaleString()} HH)` : '';
    if (hi) add(village.id, 'गाँव सांख्यिकी', `${village.name} · 2026 अनुमानित जनसंख्या ${village.population.toLocaleString()}, कुल परिवार ${village.totalHouseholds.toLocaleString()}, साक्षरता ${village.literacyRate ?? 75}%।` + (village.population2011 ? ` (जनगणना 2011: ${village.population2011.toLocaleString()})` : ''));
    else if (roman) add(village.id, 'Village Profile', `${village.name} ki 2026 anumanit abadi ${village.population.toLocaleString()} aur ${village.totalHouseholds.toLocaleString()} parivar hain${c2011}.`);
    else add(village.id, 'Village Profile', `${village.name} · 2026 Est. Population: ${village.population.toLocaleString()}, Households: ${village.totalHouseholds.toLocaleString()}, Literacy: ${village.literacyRate ?? 75}%${c2011}.`);
  } else if (/budget|grant/.test(q)) {
    add(village.id, 'Demo budget', `Synthetic · ₹${village.budgetUtilizedLakhs} lakh used out of ₹${village.budgetAllocatedLakhs} lakh.`);
  }
  if (!citations.length && roman) return local('Mujhe is device ke record mein yeh jaankari nahi mili.');
  if (!citations.length) return local(hi ? "उपलब्ध रिकॉर्ड में यह जानकारी नहीं मिली।" : "I can’t answer that from the records on this device. Try asking about water supply, roads, development score or village schemes.");
  return {engine: 'Browser records', citations, answer: citations.map(c => c.excerpt).join('\n')};
}
