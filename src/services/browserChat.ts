import type { Village } from '../types';
import { storageService } from './storageService';
import { MOCK_SCHEMES, MOCK_USERS } from '../data/mockData';

export function browserAnswer(village: Village, query: string, history: string[]) {
  let q = query.trim().toLowerCase();
  const local = (answer: string) => ({engine: 'Offline', citations: [], answer});
  if (/^(hi+|hey+|hello+|namaste|नमस्ते|हेलो|हैलो)[!?.\s]*$/.test(q)) {
    return local(/[\u0900-\u097f]/.test(q)
      ? 'नमस्ते! मैं ग्रामबॉट हूँ। आप मुझसे गाँव की सड़कों, पानी या योजनाओं के बारे में पूछ सकते हैं।'
      : "Hello! I’m GramBot. How can I help? I can check village roads, water supply and schemes while offline.");
  }
  if (/^(thanks|thank you|धन्यवाद)[!?.\s]*$/.test(q)) return local("You’re welcome!");
  if (/^(and |what about|how about)|\b(it|those|them)\b/.test(q)) q += ' ' + (history[history.length-1] || '').toLowerCase();
  const session = storageService.getAuthSession();
  const official = ['admin', 'panchayat'].includes(session?.role || '');
  const houses = storageService.getHouseholds().filter(h => h.villageId === village.id);
  const assets = storageService.getInfrastructure().filter(a => a.villageId === village.id);
  const complaints = storageService.getComplaints().filter(c => c.villageId === village.id &&
    (official || c.citizenId === session?.user.id));
  const citations: {id:string; docTitle:string; excerpt:string; sourceDoc:string}[] = [];
  function add(id: string, docTitle: string, excerpt: string) {
    citations.push({id, docTitle, excerpt, sourceDoc: village.name + ' · Browser demo'});
  }
  const scheme = MOCK_SCHEMES.find(s => q.includes(s.shortCode.toLowerCase()) ||
    q.includes(s.name.split(' ')[0].toLowerCase()));
  if (/sarpanch|सरपंच|ग्राम प्रधान|gram pradhan|village (head|chief)/.test(q)) {
    const leader = MOCK_USERS.panchayat;
    add(village.id, 'Panchayat profile', village.id === leader.villageId
      ? 'The GramVerse demo lists ' + leader.name + ' as sarpanch of ' + village.name + '.'
      : 'No sarpanch is listed for ' + village.name + ' in the demo.');
  } else if (scheme) add(scheme.id, scheme.name, scheme.description + ' Documents: ' + scheme.documentsRequired.join(', '));
  else if (/complaint|grievance|#\d+/.test(q)) {
    const rows = complaints.filter(c => /pending|open|unresolved/.test(q) ? c.status !== 'Resolved'
      : /resolved/.test(q) ? c.status === 'Resolved' : true);
    add(village.id, 'Complaint register', rows.length + ' matching complaints.');
    rows.slice(0,5).forEach(c => add(c.id, c.title, c.title + ' · ' + c.status));
  } else if (/tap|water|toilet|sanitation|electricity/.test(q)) {
    const missing = houses.filter(h => /toilet|sanitation/.test(q) ? !h.hasSanitationToilet :
      /electricity/.test(q) ? !h.hasElectricity : h.drinkingWaterSource !== 'Tap Connection');
    if (official && /which|list/.test(q)) missing.forEach(h => add(h.id, 'Household', h.headName));
    else add(village.id, 'Survey register', `${houses.length - missing.length} served, ${missing.length} missing out of ${houses.length} surveyed households.`);
  } else if (/road|worst|repair|school/.test(q)) {
    assets.filter(a => !q.includes('road') || a.type === 'Road Stretches')
      .sort((a,b) => ['Critical Repair','Needs Maintenance','Good'].indexOf(a.condition) -
        ['Critical Repair','Needs Maintenance','Good'].indexOf(b.condition))
      .slice(0,4).forEach(a => add(a.id, a.name, a.name + ' · ' + a.condition));
  } else if (/population|households/.test(q)) {
    add(village.id, 'Village profile', village.name + ' · Population ' + village.population + ', households ' + village.totalHouseholds);
  } else if (/budget|grant/.test(q)) {
    add(village.id, 'Budget', `₹${village.budgetUtilizedLakhs} lakh used out of ₹${village.budgetAllocatedLakhs} lakh.`);
  }
  if (!citations.length) return local("I can’t answer that from the records on this device. Try asking about water supply, roads or village schemes.");
  return {engine: 'Browser records', citations, answer: citations.map(c => c.excerpt).join('\n')};
}
